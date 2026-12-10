/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AuthService } from '../src/modules/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createFakePrisma } from './support/in-memory-prisma';

const ENV = {
  DATABASE_URL: 'postgresql://x',
  REDIS_URL: 'redis://x',
  JWT_SECRET: 'e2e-secret',
  JWT_EXPIRES_IN: '15m',
  CORS_ORIGIN: 'http://localhost:5173',
  PAYMENT_MOCK_SECRET: 'p',
  LLM_PROVIDER: 'mock',
};

async function bootstrap() {
  Object.assign(process.env, ENV);
  const fake = createFakePrisma();
  const mod = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(fake)
    .compile();
  const app = mod.createNestApplication({ rawBody: true });
  configureApp(app, ENV.CORS_ORIGIN);
  await app.init();
  return { app, fake, auth: app.get(AuthService) };
}

const ADDR = {
  receiverName: 'Khôi',
  phone: '0901234567',
  line1: '12 Đường Số 1',
  ward: 'Dịch Vọng',
  district: 'Cầu Giấy',
  city: 'Hà Nội',
};

describe('Auth + users + addresses (e2e, in-memory DB)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  let auth: AuthService;
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });

  beforeAll(async () => ({ app, fake, auth } = await bootstrap()));
  afterAll(() => app.close());

  // Tokens for the address tests are minted directly so they do not eat the 5/min login throttle.
  const tokenFor = async (email: string) => {
    const u = fake.tables.user.find((x: any) => x.email === email);
    return (await auth.issueTokens(u.id, u.role)).accessToken;
  };

  describe('register -> login -> me', () => {
    const creds = {
      email: 'new.user@shop.test',
      password: 'MatKhau123',
      fullName: 'New User',
      phone: '0901234567',
    };
    let tokens: { accessToken: string; refreshToken: string };

    it('registers a customer, creates a cart, and never returns hashes', async () => {
      const res = await http()
        .post('/api/v1/auth/register')
        .send(creds)
        .expect(201);
      expect(res.body).toMatchObject({
        email: creds.email,
        fullName: 'New User',
        role: 'customer',
        status: 'active',
      });
      expect(res.body.passwordHash).toBeUndefined();
      expect(res.body.refreshTokenHash).toBeUndefined();
      expect(fake.tables.cart).toHaveLength(1);
    });

    it('stores the password hashed, not raw', () => {
      const row = fake.tables.user.find((u: any) => u.email === creds.email);
      expect(row.passwordHash).toMatch(/^\$2[aby]\$10\$/);
    });

    it('cannot self-assign a role (400) and email is case-insensitive unique (409)', async () => {
      const bad = await http()
        .post('/api/v1/auth/register')
        .send({ ...creds, email: 'x@shop.test', role: 'admin' })
        .expect(400);
      expect(bad.body.code).toBe('VALIDATION_ERROR');
      const dup = await http()
        .post('/api/v1/auth/register')
        .send({ ...creds, email: 'NEW.User@Shop.test' })
        .expect(409);
      expect(dup.body.code).toBe('EMAIL_TAKEN');
      await http()
        .post('/api/v1/auth/register')
        .send({ ...creds, email: 'y@shop.test', password: 'short' })
        .expect(400);
    });

    it('login: wrong password 401, then correct 200 with both tokens', async () => {
      const wrong = await http()
        .post('/api/v1/auth/login')
        .send({ email: creds.email, password: 'nope-nope-1' })
        .expect(401);
      expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
      const ok = await http()
        .post('/api/v1/auth/login')
        .send({ email: creds.email, password: creds.password })
        .expect(200);
      expect(ok.body.accessToken).toBeDefined();
      expect(ok.body.refreshToken).toBeDefined();
      tokens = ok.body;
    });

    it('GET /auth/me works with the access token only', async () => {
      const me = await http()
        .get('/api/v1/auth/me')
        .set(bearer(tokens.accessToken))
        .expect(200);
      expect(me.body.email).toBe(creds.email);
      expect(JSON.stringify(me.body)).not.toMatch(/hash/i);
      await http().get('/api/v1/auth/me').expect(401);
      await http()
        .get('/api/v1/auth/me')
        .set(bearer(tokens.refreshToken))
        .expect(401); // refresh token is not an access token
      await http().get('/api/v1/auth/me').set(bearer('garbage')).expect(401);
    });

    it('PATCH /users/me updates name/phone only', async () => {
      const res = await http()
        .patch('/api/v1/users/me')
        .set(bearer(tokens.accessToken))
        .send({ fullName: 'Renamed' })
        .expect(200);
      expect(res.body.fullName).toBe('Renamed');
      await http()
        .patch('/api/v1/users/me')
        .set(bearer(tokens.accessToken))
        .send({ role: 'admin' })
        .expect(400);
      await http()
        .patch('/api/v1/users/me')
        .set(bearer(tokens.accessToken))
        .send({ email: 'z@z.test' })
        .expect(400);
    });

    it('refresh rotates; the old refresh token dies; logout kills the latest', async () => {
      const r1 = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: tokens.refreshToken })
        .expect(200);
      expect(r1.body.refreshToken).not.toBe(tokens.refreshToken);
      const reuse = await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: tokens.refreshToken })
        .expect(401);
      expect(reuse.body.code).toBe('INVALID_REFRESH_TOKEN');
      await http()
        .post('/api/v1/auth/logout')
        .set(bearer(r1.body.accessToken))
        .expect(204);
      await http()
        .post('/api/v1/auth/refresh')
        .send({ refreshToken: r1.body.refreshToken })
        .expect(401);
    });

    it('a locked user gets 403 ACCOUNT_LOCKED on login', async () => {
      fake.tables.user.find((u: any) => u.email === creds.email).status =
        'locked';
      const res = await http()
        .post('/api/v1/auth/login')
        .send({ email: creds.email, password: creds.password })
        .expect(403);
      expect(res.body.code).toBe('ACCOUNT_LOCKED');
    });
  });

  describe('addresses', () => {
    let a: string; // customer A token
    let b: string; // customer B token
    let seller: string;

    beforeAll(async () => {
      for (const [email, role] of [
        ['a@shop.test', 'customer'],
        ['b@shop.test', 'customer'],
        ['s@shop.test', 'seller'],
      ]) {
        await http()
          .post('/api/v1/auth/register')
          .send({ email, password: 'MatKhau123', fullName: email })
          .expect(201);
        fake.tables.user.find((u: any) => u.email === email).role = role;
      }
      [a, b, seller] = await Promise.all([
        tokenFor('a@shop.test'),
        tokenFor('b@shop.test'),
        tokenFor('s@shop.test'),
      ]);
    });

    it('requires login, and only customers may use it (seller -> 403)', async () => {
      await http().get('/api/v1/addresses').expect(401);
      const res = await http()
        .get('/api/v1/addresses')
        .set(bearer(seller))
        .expect(403);
      expect(res.body.code).toBe('FORBIDDEN');
    });

    it('first address is default; a new default unsets the previous one', async () => {
      const first = await http()
        .post('/api/v1/addresses')
        .set(bearer(a))
        .send(ADDR)
        .expect(201);
      expect(first.body.isDefault).toBe(true);
      const second = await http()
        .post('/api/v1/addresses')
        .set(bearer(a))
        .send({ ...ADDR, line1: '99 Phố Huế', isDefault: true })
        .expect(201);
      expect(second.body.isDefault).toBe(true);
      const list = await http()
        .get('/api/v1/addresses')
        .set(bearer(a))
        .expect(200);
      expect(list.body.filter((x: any) => x.isDefault)).toHaveLength(1);
      expect(list.body[0].id).toBe(second.body.id); // default first
    });

    it('IDOR: another customer gets 404 on read, update and delete', async () => {
      const mine = (await http().get('/api/v1/addresses').set(bearer(a)))
        .body[0];
      await http()
        .get(`/api/v1/addresses/${mine.id}`)
        .set(bearer(b))
        .expect(404);
      await http()
        .patch(`/api/v1/addresses/${mine.id}`)
        .set(bearer(b))
        .send({ city: 'Hack' })
        .expect(404);
      await http()
        .delete(`/api/v1/addresses/${mine.id}`)
        .set(bearer(b))
        .expect(404);
      const still = await http()
        .get(`/api/v1/addresses/${mine.id}`)
        .set(bearer(a))
        .expect(200);
      expect(still.body.city).toBe('Hà Nội');
      expect(
        (await http().get('/api/v1/addresses').set(bearer(b))).body,
      ).toEqual([]);
    });

    it('validates input: bad uuid 400, missing fields 400, userId in body rejected', async () => {
      await http()
        .get('/api/v1/addresses/not-a-uuid')
        .set(bearer(a))
        .expect(400);
      await http()
        .post('/api/v1/addresses')
        .set(bearer(a))
        .send({ receiverName: 'x' })
        .expect(400);
      await http()
        .post('/api/v1/addresses')
        .set(bearer(a))
        .send({ ...ADDR, userId: 'someone-else' })
        .expect(400);
    });

    it('cannot unset the only default; deleting the default promotes another', async () => {
      const list = (await http().get('/api/v1/addresses').set(bearer(a))).body;
      const [def, other] = list;
      const res = await http()
        .patch(`/api/v1/addresses/${def.id}`)
        .set(bearer(a))
        .send({ isDefault: false })
        .expect(400);
      expect(res.body.code).toBe('CANNOT_UNSET_DEFAULT');
      await http()
        .delete(`/api/v1/addresses/${def.id}`)
        .set(bearer(a))
        .expect(204);
      const after = (await http().get('/api/v1/addresses').set(bearer(a))).body;
      expect(after).toHaveLength(1);
      expect(after[0]).toMatchObject({ id: other.id, isDefault: true });
    });
  });
});

describe('login throttle (own app instance)', () => {
  it('allows 5 attempts per minute per IP, then 429', async () => {
    const { app } = await bootstrap();
    const attempt = () =>
      request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'no@shop.test', password: 'whatever12' });
    for (let i = 0; i < 5; i++) await attempt().expect(401);
    const res = await attempt().expect(429);
    expect(res.body.code).toBe('TOO_MANY_REQUESTS');
    await app.close();
  });
});
