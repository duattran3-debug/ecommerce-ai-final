/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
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
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

async function boot() {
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

describe('Security pass (e2e, in-memory DB)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  let auth: AuthService;
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const T: Record<string, { token: string; id: string }> = {};
  const own: Record<string, any> = {}; // rows owned by alice / shop A

  beforeAll(async () => {
    ({ app, fake, auth } = await boot());
    const mk = async (name: string, role: string) => {
      const email = `${name}@x.test`.toLowerCase();
      await http()
        .post('/api/v1/auth/register')
        .send({ email, password: 'MatKhau123', fullName: name })
        .expect(201);
      const u = fake.tables.user.find((x: any) => x.email === email);
      u.role = role;
      T[name] = {
        id: u.id,
        token: (await auth.issueTokens(u.id, role as never)).accessToken,
      };
    };
    for (const [n, r] of [
      ['alice', 'customer'],
      ['bob', 'customer'],
      ['sellerA', 'seller'],
      ['sellerB', 'seller'],
      ['admin', 'admin'],
    ] as const)
      await mk(n, r);

    const shopA = await fake.sellerProfile.create({
      data: {
        userId: T.sellerA.id,
        shopName: 'A',
        province: 'HN',
        status: 'active',
      },
    });
    const shopB = await fake.sellerProfile.create({
      data: {
        userId: T.sellerB.id,
        shopName: 'B',
        province: 'HN',
        status: 'active',
      },
    });
    own.shopA = shopA;
    own.shopB = shopB;
    own.product = await fake.product.create({
      data: {
        sellerId: shopA.id,
        categoryId: UNKNOWN,
        name: 'P',
        slug: 'p',
        price: 100000,
        stockQty: 10,
        status: 'active',
      },
    });
    own.address = await fake.address.create({
      data: {
        userId: T.alice.id,
        receiverName: 'A',
        phone: '0900000000',
        line1: 'x',
        ward: 'w',
        district: 'd',
        city: 'c',
        isDefault: true,
      },
    });
    const cart = fake.tables.cart.find((c: any) => c.userId === T.alice.id); // created by register
    own.cartItem = await fake.cartItem.create({
      data: { cartId: cart.id, productId: own.product.id, quantity: 2 },
    });
    own.order = await fake.order.create({
      data: {
        userId: T.alice.id,
        addressSnapshot: {},
        subtotal: 100000,
        grandTotal: 130000,
      },
    });
    own.sellerOrder = await fake.sellerOrder.create({
      data: {
        orderId: own.order.id,
        sellerId: shopA.id,
        status: 'pending',
        subtotal: 100000,
      },
    });
    await fake.payment.create({
      data: { orderId: own.order.id, method: 'cod', amount: 130000 },
    });
    own.notification = await fake.notification.create({
      data: { userId: T.alice.id, type: 't', title: 't', body: 'b' },
    });
    own.conversation = await fake.aiConversation.create({
      data: { userId: T.alice.id },
    });
  });
  afterAll(() => app.close());

  const snapshot = () => JSON.stringify(fake.tables, (_k, v) => v);

  // ---------------------------------------------------------------- IDOR
  describe('IDOR audit: a foreign id is a plain 404 and changes nothing', () => {
    // [method, path template, attacker, body]
    const matrix: [string, string, string, object?][] = [
      ['get', '/addresses/{id}', 'bob'],
      ['patch', '/addresses/{id}', 'bob', { city: 'hacked' }],
      ['delete', '/addresses/{id}', 'bob'],
      ['patch', '/cart/items/{id}', 'bob', { quantity: 9 }],
      ['delete', '/cart/items/{id}', 'bob'],
      ['get', '/orders/{id}', 'bob'],
      ['post', '/orders/{id}/cancel', 'bob', {}],
      ['patch', '/notifications/{id}/read', 'bob'],
      ['get', '/ai/conversations/{id}', 'bob'],
      ['get', '/seller/products/{id}', 'sellerB'],
      ['patch', '/seller/products/{id}', 'sellerB', { price: 1 }],
      ['delete', '/seller/products/{id}', 'sellerB'],
      ['get', '/seller/orders/{id}', 'sellerB'],
      [
        'patch',
        '/seller/orders/{id}/status',
        'sellerB',
        { status: 'confirmed' },
      ],
    ];
    const idFor = (path: string): string => {
      if (path.startsWith('/addresses')) return own.address.id;
      if (path.startsWith('/cart')) return own.cartItem.id;
      if (path.startsWith('/orders')) return own.order.id;
      if (path.startsWith('/notifications')) return own.notification.id;
      if (path.startsWith('/ai')) return own.conversation.id;
      if (path.startsWith('/seller/products')) return own.product.id;
      return own.sellerOrder.id;
    };

    it.each(matrix)('%s %s as %s', async (...row) => {
      const [method, tpl, who, body] = row; // rest params: jest must not treat the optional 4th arg as a done callback
      const before = snapshot();
      const url = `/api/v1${tpl.replace('{id}', idFor(tpl))}`;
      const res = await (http() as any)
        [method](url)
        .set(bearer(T[who].token))
        .send(body);
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('NOT_FOUND');
      expect(snapshot()).toBe(before);
    });

    it('the owner can still use the same routes (the 404 above is about ownership, not a broken route)', async () => {
      await http()
        .get(`/api/v1/addresses/${own.address.id}`)
        .set(bearer(T.alice.token))
        .expect(200);
      await http()
        .get(`/api/v1/orders/${own.order.id}`)
        .set(bearer(T.alice.token))
        .expect(200);
      await http()
        .get(`/api/v1/ai/conversations/${own.conversation.id}`)
        .set(bearer(T.alice.token))
        .expect(200);
      await http()
        .get(`/api/v1/seller/products/${own.product.id}`)
        .set(bearer(T.sellerA.token))
        .expect(200);
      await http()
        .get(`/api/v1/seller/orders/${own.sellerOrder.id}`)
        .set(bearer(T.sellerA.token))
        .expect(200);
    });

    it('SELF-CHECK: every route with an id parameter is either in the matrix above or explicitly exempted', () => {
      const doc = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
      );
      const found: string[] = [];
      for (const [path, item] of Object.entries(doc.paths))
        if (path.includes('{'))
          for (const method of Object.keys(item))
            found.push(`${method} ${path.replace('/api/v1', '')}`);

      const covered = matrix.map(([m, p]) => `${m} ${p}`);
      const EXEMPT: Record<string, string> = {
        'get /products/{id}':
          'public catalog, shows only active products of active shops',
        'patch /admin/sellers/{id}/status':
          'admin-wide resource, role admin only (403 tested below)',
        'patch /admin/users/{id}/status':
          'admin-wide resource, role admin only (403 tested below)',
        'patch /admin/categories/{id}':
          'admin-wide resource, role admin only (403 tested below)',
        'delete /admin/categories/{id}':
          'admin-wide resource, role admin only (403 tested below)',
        'post /payments/{orderId}/mock-callback':
          'no JWT: authenticated by HMAC signature (tested in order-flow)',
      };
      const unclassified = found.filter(
        (r) => !covered.includes(r) && !(r in EXEMPT),
      );
      expect(unclassified).toEqual([]); // a NEW :id route must be added to the matrix (or exempted with a reason)
      expect(found.length).toBeGreaterThanOrEqual(covered.length);
    });
  });

  // ---------------------------------------------------------------- RBAC
  describe('RBAC on every /admin route', () => {
    const adminRoutes = () => {
      const doc = SwaggerModule.createDocument(
        app,
        new DocumentBuilder().build(),
      );
      const out: [string, string][] = [];
      for (const [path, item] of Object.entries(doc.paths))
        if (path.startsWith('/api/v1/admin'))
          for (const method of Object.keys(item))
            out.push([method, path.replace(/\{[^}]+\}/g, UNKNOWN)]);
      return out;
    };
    it('anonymous 401, customer 403, seller 403 on ALL of them (not just a sample)', async () => {
      const routes = adminRoutes();
      expect(routes.length).toBeGreaterThanOrEqual(9);
      for (const [method, url] of routes) {
        expect((await (http() as any)[method](url).send({})).status).toBe(401);
        expect(
          (
            await (http() as any)
              [method](url)
              .set(bearer(T.alice.token))
              .send({})
          ).status,
        ).toBe(403);
        expect(
          (
            await (http() as any)
              [method](url)
              .set(bearer(T.sellerA.token))
              .send({})
          ).status,
        ).toBe(403);
      }
    });
    it('customer cannot use seller routes, seller cannot use customer routes', async () => {
      await http()
        .get('/api/v1/seller/products')
        .set(bearer(T.alice.token))
        .expect(403);
      await http()
        .get('/api/v1/seller/orders')
        .set(bearer(T.alice.token))
        .expect(403);
      await http().get('/api/v1/cart').set(bearer(T.sellerA.token)).expect(403);
      await http()
        .post('/api/v1/ai/chat')
        .set(bearer(T.sellerA.token))
        .send({ message: 'hi' })
        .expect(403);
    });
    it('a refresh token cannot be used as an access token', async () => {
      const u = fake.tables.user.find((x: any) => x.id === T.alice.id);
      const { refreshToken } = await auth.issueTokens(u.id, u.role);
      await http().get('/api/v1/auth/me').set(bearer(refreshToken)).expect(401);
    });
  });

  // ---------------------------------------------------------------- secrets
  describe('passwordHash / refreshTokenHash never leave the server', () => {
    it('not in any response of the user-facing and admin routes', async () => {
      const email = 'leak@x.test';
      const bodies: string[] = [];
      const grab = (r: request.Response) => bodies.push(JSON.stringify(r.body));
      grab(
        await http()
          .post('/api/v1/auth/register')
          .send({ email, password: 'MatKhau123', fullName: 'Leak' })
          .expect(201),
      );
      grab(
        await http()
          .post('/api/v1/auth/login')
          .send({ email, password: 'MatKhau123' })
          .expect(200),
      );
      const login = await http()
        .post('/api/v1/auth/login')
        .send({ email, password: 'MatKhau123' });
      const t = login.body.accessToken;
      grab(
        await http()
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: login.body.refreshToken })
          .expect(200),
      );
      grab(await http().get('/api/v1/auth/me').set(bearer(t)).expect(200));
      grab(await http().get('/api/v1/users/me').set(bearer(t)).expect(200));
      grab(
        await http()
          .patch('/api/v1/users/me')
          .set(bearer(t))
          .send({ fullName: 'Leak 2' })
          .expect(200),
      );
      grab(
        await http()
          .get('/api/v1/admin/users')
          .set(bearer(T.admin.token))
          .expect(200),
      );
      grab(
        await http()
          .get('/api/v1/admin/sellers')
          .set(bearer(T.admin.token))
          .expect(200),
      );
      grab(
        await http()
          .get('/api/v1/seller/profile')
          .set(bearer(T.sellerA.token))
          .expect(200),
      );
      grab(
        await http()
          .get(`/api/v1/seller/orders/${own.sellerOrder.id}`)
          .set(bearer(T.sellerA.token))
          .expect(200),
      );
      grab(
        await http()
          .get(`/api/v1/orders/${own.order.id}`)
          .set(bearer(T.alice.token))
          .expect(200),
      );
      grab(
        await http()
          .get('/api/v1/admin/audit-logs')
          .set(bearer(T.admin.token))
          .expect(200),
      );
      const all = bodies.join('\n');
      expect(all).not.toMatch(/passwordHash|refreshTokenHash|\$2[aby]\$/i);
      expect(all).not.toContain('MatKhau123');
    });
    it('errors carry no stack traces or SQL', async () => {
      const r = await http()
        .get('/api/v1/orders/not-a-uuid')
        .set(bearer(T.alice.token));
      expect(Object.keys(r.body).sort()).toEqual([
        'code',
        'details',
        'message',
      ]);
      expect(JSON.stringify(r.body)).not.toMatch(
        /node_modules|\.ts:\d+|SELECT /,
      );
    });
  });

  // ---------------------------------------------------------------- transport hardening
  describe('helmet, CORS, body limit', () => {
    it('helmet headers are present and x-powered-by is gone', async () => {
      const r = await http().get('/api/v1/health');
      expect(r.headers['x-content-type-options']).toBe('nosniff');
      expect(r.headers['x-frame-options']).toBeDefined();
      expect(r.headers['x-powered-by']).toBeUndefined();
    });
    it('CORS: only CORS_ORIGIN is allowed (also on preflight)', async () => {
      const ok = await http()
        .get('/api/v1/health')
        .set('Origin', ENV.CORS_ORIGIN);
      expect(ok.headers['access-control-allow-origin']).toBe(ENV.CORS_ORIGIN);
      const evil = await http()
        .get('/api/v1/health')
        .set('Origin', 'https://evil.example');
      expect(evil.headers['access-control-allow-origin']).toBeUndefined();
      const pre = await http()
        .options('/api/v1/cart')
        .set('Origin', 'https://evil.example')
        .set('Access-Control-Request-Method', 'POST');
      expect(pre.headers['access-control-allow-origin']).toBeUndefined();
    });
    it('JSON body over 100kb -> 413 PAYLOAD_TOO_LARGE; just under is read normally', async () => {
      const big = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'a@x.test', password: 'x'.repeat(101 * 1024) });
      expect(big.status).toBe(413);
      expect(big.body.code).toBe('PAYLOAD_TOO_LARGE');
      const near = await http()
        .post('/api/v1/auth/login')
        .send({ email: 'a@x.test', password: 'x'.repeat(90 * 1024) });
      expect(near.status).not.toBe(413); // parsed, then rejected by validation/credentials
    });
    it('malformed JSON is a 400 (not a 500)', async () => {
      const r = await http()
        .post('/api/v1/auth/login')
        .set('Content-Type', 'application/json')
        .send('{"email": ');
      expect(r.status).toBe(400);
      expect(r.body.code).toBe('BAD_REQUEST');
    });
    it('unknown fields are rejected everywhere (mass assignment): role / status / price cannot be injected', async () => {
      await http()
        .post('/api/v1/auth/register')
        .send({
          email: 'ma@x.test',
          password: 'MatKhau123',
          fullName: 'M',
          role: 'admin',
        })
        .expect(400);
      await http()
        .patch('/api/v1/users/me')
        .set(bearer(T.alice.token))
        .send({ role: 'admin' })
        .expect(400);
      await http()
        .patch(`/api/v1/seller/products/${own.product.id}`)
        .set(bearer(T.sellerA.token))
        .send({ sellerId: own.shopB.id })
        .expect(400);
      expect(fake.tables.user.find((x: any) => x.id === T.alice.id).role).toBe(
        'customer',
      );
    });
  });
});

describe('Throttling on /auth/* (own app instances)', () => {
  const burst = async (path: string, body: object, ok: number) => {
    const { app } = await boot();
    const hit = () => request(app.getHttpServer()).post(path).send(body);
    for (let i = 0; i < ok; i++) expect((await hit()).status).not.toBe(429);
    const res = await hit();
    await app.close();
    return res;
  };
  it('register: 20 per minute per IP, then 429', async () => {
    const res = await burst('/api/v1/auth/register', {}, 20); // invalid body: the guard runs before validation, so it still counts
    expect(res.status).toBe(429);
    expect(res.body.code).toBe('TOO_MANY_REQUESTS');
  });
  it('refresh: 30 per minute per IP, then 429', async () => {
    const res = await burst('/api/v1/auth/refresh', { refreshToken: 'x' }, 30);
    expect(res.status).toBe(429);
  });
});
