/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { Controller, Get, INestApplication, UseGuards } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { CurrentSeller } from '../src/common/decorators/current-seller.decorator';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { SellerGuard } from '../src/common/guards/seller.guard';
import { AuthService } from '../src/modules/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createFakePrisma } from './support/in-memory-prisma';

// Stand-in for the Day 5 product endpoints: any seller endpoint protected the standard way.
@Controller('_probe')
class ProbeController {
  @UseGuards(JwtAuthGuard, SellerGuard)
  @Get('sell')
  sell(@CurrentSeller() seller: { id: string }) {
    return { shopId: seller.id };
  }
}

const ENV = {
  DATABASE_URL: 'postgresql://x', REDIS_URL: 'redis://x', JWT_SECRET: 'e2e-secret',
  JWT_EXPIRES_IN: '15m', CORS_ORIGIN: 'http://localhost:5173', PAYMENT_MOCK_SECRET: 'p', LLM_PROVIDER: 'mock',
};

describe('Seller onboarding, admin and categories (e2e, in-memory DB)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  let auth: AuthService;
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const audits = (action: string) => fake.tables.auditLog.filter((a: any) => a.action === action);
  const userRow = (email: string) => fake.tables.user.find((u: any) => u.email === email);

  let admin: string, adminId: string;
  let cust: { accessToken: string; refreshToken: string };
  let shopId: string;

  beforeAll(async () => {
    Object.assign(process.env, ENV);
    fake = createFakePrisma();
    const mod = await Test.createTestingModule({ imports: [AppModule], controllers: [ProbeController] })
      .overrideProvider(PrismaService)
      .useValue(fake)
      .compile();
    app = mod.createNestApplication({ rawBody: true });
    configureApp(app, ENV.CORS_ORIGIN);
    await app.init();
    auth = app.get(AuthService);

    for (const email of ['admin@shop.test', 'cust@shop.test', 'other@shop.test']) {
      await http().post('/api/v1/auth/register').send({ email, password: 'MatKhau123', fullName: email }).expect(201);
    }
    userRow('admin@shop.test').role = 'admin';
    adminId = userRow('admin@shop.test').id;
    admin = (await auth.issueTokens(adminId, 'admin')).accessToken;
    cust = await auth.issueTokens(userRow('cust@shop.test').id, 'customer');
  });
  afterAll(() => app.close());

  describe('RBAC on /admin/*', () => {
    it('customer gets 403 on every admin route; anonymous gets 401', async () => {
      const t = bearer(cust.accessToken);
      for (const [method, url] of [['get', '/admin/sellers'], ['get', '/admin/users'], ['post', '/admin/categories'],
        ['patch', '/admin/sellers/00000000-0000-4000-8000-000000000000/status'], ['patch', '/admin/users/00000000-0000-4000-8000-000000000000/status'],
        ['delete', '/admin/categories/00000000-0000-4000-8000-000000000000']] as const) {
        const res = await (http() as any)[method](`/api/v1${url}`).set(t).send({});
        expect({ url, status: res.status }).toEqual({ url, status: 403 });
      }
      await http().get('/api/v1/admin/sellers').expect(401);
    });
  });

  describe('seller application -> approval -> refresh', () => {
    it('customer applies: shop is pending, a second application is 409, bad body 400', async () => {
      const res = await http().post('/api/v1/seller/register').set(bearer(cust.accessToken))
        .send({ shopName: 'Shop Demo', province: 'Hà Nội', description: 'mô tả' }).expect(201);
      expect(res.body).toMatchObject({ shopName: 'Shop Demo', status: 'pending', approvedAt: null });
      shopId = res.body.id;
      const dup = await http().post('/api/v1/seller/register').set(bearer(cust.accessToken)).send({ shopName: 'Again', province: 'x' }).expect(409);
      expect(dup.body.code).toBe('SELLER_PROFILE_EXISTS');
      await http().post('/api/v1/seller/register').set(bearer(cust.accessToken)).send({ shopName: 'x' }).expect(400);
      expect(audits('seller.registered')).toHaveLength(1);
    });

    it('applicant can read and edit their own profile but cannot set status', async () => {
      const get = await http().get('/api/v1/seller/profile').set(bearer(cust.accessToken)).expect(200);
      expect(get.body.status).toBe('pending');
      const patch = await http().patch('/api/v1/seller/profile').set(bearer(cust.accessToken)).send({ shopName: 'Shop Demo 2' }).expect(200);
      expect(patch.body.shopName).toBe('Shop Demo 2');
      await http().patch('/api/v1/seller/profile').set(bearer(cust.accessToken)).send({ status: 'active' }).expect(400);
      await http().get('/api/v1/seller/profile').set(bearer(admin)).expect(404); // admin has no shop
    });

    it('a pending shop cannot reach seller endpoints (token is still a customer)', async () => {
      await http().get('/api/v1/_probe/sell').set(bearer(cust.accessToken)).expect(403);
    });

    it('admin lists pending shops with the owner, paginated', async () => {
      const res = await http().get('/api/v1/admin/sellers?status=pending&page=1&limit=10').set(bearer(admin)).expect(200);
      expect(res.body.meta).toEqual({ page: 1, limit: 10, total: 1 });
      expect(res.body.data[0]).toMatchObject({ id: shopId, status: 'pending', user: { email: 'cust@shop.test' } });
      expect(JSON.stringify(res.body)).not.toMatch(/hash/i);
      await http().get('/api/v1/admin/sellers?status=bogus').set(bearer(admin)).expect(400);
      expect((await http().get('/api/v1/admin/sellers?status=active').set(bearer(admin))).body.meta.total).toBe(0);
    });

    it('rejects invalid transitions with 409, unknown id 404, bad id 400', async () => {
      const patch = (id: string, status: string) => http().patch(`/api/v1/admin/sellers/${id}/status`).set(bearer(admin)).send({ status });
      expect((await patch(shopId, 'locked').expect(409)).body.code).toBe('INVALID_STATUS_TRANSITION'); // pending -> locked
      await patch(shopId, 'pending').expect(409);
      await patch('00000000-0000-4000-8000-000000000000', 'active').expect(404);
      await patch('nope', 'active').expect(400);
      await patch(shopId, 'weird').expect(400);
      expect(audits('seller.status_changed')).toHaveLength(0); // failures leave no audit row
    });

    it('approval: shop active, owner becomes seller in the DB, audit written; old token is still a customer', async () => {
      const res = await http().patch(`/api/v1/admin/sellers/${shopId}/status`).set(bearer(admin)).send({ status: 'active' }).expect(200);
      expect(res.body.status).toBe('active');
      expect(res.body.approvedAt).not.toBeNull();
      expect(userRow('cust@shop.test').role).toBe('seller');
      expect(audits('seller.status_changed')[0]).toMatchObject({
        actorId: adminId, actorType: 'user', entity: 'seller_profile', entityId: shopId,
        detail: { from: 'pending', to: 'active', roleGranted: true },
      });
      await http().get('/api/v1/_probe/sell').set(bearer(cust.accessToken)).expect(403); // stale role in the old token
      await http().patch(`/api/v1/admin/sellers/${shopId}/status`).set(bearer(admin)).send({ status: 'active' }).expect(409);
    });

    it('after /auth/refresh the token carries the seller role and seller endpoints work', async () => {
      const r = await http().post('/api/v1/auth/refresh').send({ refreshToken: cust.refreshToken }).expect(200);
      expect(new JwtService().decode(r.body.accessToken)).toMatchObject({ role: 'seller' });
      cust = r.body;
      const ok = await http().get('/api/v1/_probe/sell').set(bearer(cust.accessToken)).expect(200);
      expect(ok.body.shopId).toBe(shopId);
    });

    it('locking the shop blocks seller endpoints (SHOP_NOT_ACTIVE) but not the profile; unlocking restores, role unchanged', async () => {
      await http().patch(`/api/v1/admin/sellers/${shopId}/status`).set(bearer(admin)).send({ status: 'locked' }).expect(200);
      const blocked = await http().get('/api/v1/_probe/sell').set(bearer(cust.accessToken)).expect(403);
      expect(blocked.body.code).toBe('SHOP_NOT_ACTIVE');
      expect((await http().get('/api/v1/seller/profile').set(bearer(cust.accessToken)).expect(200)).body.status).toBe('locked');
      const before = fake.tables.sellerProfile[0].approvedAt;
      await http().patch(`/api/v1/admin/sellers/${shopId}/status`).set(bearer(admin)).send({ status: 'active' }).expect(200);
      expect(fake.tables.sellerProfile[0].approvedAt).toBe(before); // approvedAt only set at first approval
      expect(audits('seller.status_changed')[2].detail).toMatchObject({ from: 'locked', to: 'active', roleGranted: false });
      await http().get('/api/v1/_probe/sell').set(bearer(cust.accessToken)).expect(200);
    });

    it('a seller cannot apply for a second shop (role check)', async () => {
      await http().post('/api/v1/seller/register').set(bearer(cust.accessToken)).send({ shopName: 'Second', province: 'x' }).expect(403);
    });
  });

  describe('admin users', () => {
    it('lists with filters and paginates; never leaks hashes', async () => {
      const all = await http().get('/api/v1/admin/users?limit=2').set(bearer(admin)).expect(200);
      expect(all.body.meta).toEqual({ page: 1, limit: 2, total: 3 });
      expect(all.body.data).toHaveLength(2);
      expect(JSON.stringify(all.body)).not.toMatch(/hash/i);
      expect((await http().get('/api/v1/admin/users?role=seller').set(bearer(admin))).body.meta.total).toBe(1);
      expect((await http().get('/api/v1/admin/users?q=OTHER').set(bearer(admin))).body.data[0].email).toBe('other@shop.test');
      await http().get('/api/v1/admin/users?role=king').set(bearer(admin)).expect(400);
    });

    it('locks a user (refresh token revoked, audit written) and unlocks; cannot lock self', async () => {
      const other = userRow('other@shop.test');
      const tokens = await auth.issueTokens(other.id, 'customer');
      const res = await http().patch(`/api/v1/admin/users/${other.id}/status`).set(bearer(admin)).send({ status: 'locked' }).expect(200);
      expect(res.body.status).toBe('locked');
      expect(other.refreshTokenHash).toBeNull();
      await http().post('/api/v1/auth/refresh').send({ refreshToken: tokens.refreshToken }).expect(401);
      expect(audits('user.status_changed')[0].detail).toEqual({ from: 'active', to: 'locked' });
      await http().patch(`/api/v1/admin/users/${other.id}/status`).set(bearer(admin)).send({ status: 'active' }).expect(200);
      const self = await http().patch(`/api/v1/admin/users/${adminId}/status`).set(bearer(admin)).send({ status: 'locked' }).expect(400);
      expect(self.body.code).toBe('CANNOT_LOCK_SELF');
      await http().patch('/api/v1/admin/users/00000000-0000-4000-8000-000000000000/status').set(bearer(admin)).send({ status: 'locked' }).expect(404);
      await http().patch(`/api/v1/admin/users/${other.id}/status`).set(bearer(admin)).send({ status: 'pending' }).expect(400);
    });
  });

  describe('categories', () => {
    let sport: any, badminton: any;
    const post = (body: object) => http().post('/api/v1/admin/categories').set(bearer(admin)).send(body);

    it('public tree is empty at first and needs no token', async () => {
      expect((await http().get('/api/v1/categories').expect(200)).body).toEqual([]);
    });

    it('creates with an auto slug (unique, Vietnamese-safe) and audits', async () => {
      sport = (await post({ name: 'Thể thao & Dã ngoại' }).expect(201)).body;
      expect(sport.slug).toBe('the-thao-da-ngoai');
      expect((await post({ name: 'Thể thao dã ngoại' }).expect(201)).body.slug).toBe('the-thao-da-ngoai-2');
      expect((await post({ name: '!!!' }).expect(201)).body.slug).toBe('category');
      badminton = (await post({ name: 'Cầu lông', parentId: sport.id }).expect(201)).body;
      expect(audits('category.created')).toHaveLength(4);
      await post({ name: '' }).expect(400);
      await post({ name: 'X', parentId: '00000000-0000-4000-8000-000000000000' }).expect(404);
      await post({ name: 'X', slug: 'hack' }).expect(400);
    });

    it('public tree nests children', async () => {
      const tree = (await http().get('/api/v1/categories').expect(200)).body;
      const node = tree.find((n: any) => n.id === sport.id);
      expect(node.children).toHaveLength(1);
      expect(node.children[0]).toMatchObject({ id: badminton.id, slug: 'cau-long', parentId: sport.id, children: [] });
    });

    it('enforces 2 levels and no self/cycle parents', async () => {
      expect((await post({ name: 'Deep', parentId: badminton.id }).expect(400)).body.code).toBe('CATEGORY_DEPTH_EXCEEDED');
      const patch = (id: string, b: object) => http().patch(`/api/v1/admin/categories/${id}`).set(bearer(admin)).send(b);
      expect((await patch(sport.id, { parentId: sport.id }).expect(400)).body.code).toBe('INVALID_PARENT');
      expect((await patch(sport.id, { parentId: badminton.id }).expect(400)).body.code).toBe('CATEGORY_DEPTH_EXCEEDED');
    });

    it('rename keeps the slug; null parent moves to top level', async () => {
      const patch = (b: object) => http().patch(`/api/v1/admin/categories/${badminton.id}`).set(bearer(admin)).send(b);
      const renamed = (await patch({ name: 'Cầu lông 2' }).expect(200)).body;
      expect(renamed).toMatchObject({ name: 'Cầu lông 2', slug: 'cau-long', parentId: sport.id });
      expect((await patch({ parentId: null }).expect(200)).body.parentId).toBeNull();
      await patch({ parentId: sport.id }).expect(200);
      await http().patch('/api/v1/admin/categories/00000000-0000-4000-8000-000000000000').set(bearer(admin)).send({ name: 'x' }).expect(404);
    });

    it('delete: blocked by children (409) and by products (409), allowed when empty (204) + audited', async () => {
      const del = (id: string) => http().delete(`/api/v1/admin/categories/${id}`).set(bearer(admin));
      expect((await del(sport.id).expect(409)).body.code).toBe('CATEGORY_HAS_CHILDREN');
      fake.tables.product.push({ id: 'p1', categoryId: badminton.id, status: 'hidden', deletedAt: new Date() });
      expect((await del(badminton.id).expect(409)).body.code).toBe('CATEGORY_HAS_PRODUCTS'); // even soft-deleted products count
      fake.tables.product.length = 0;
      await del(badminton.id).expect(204);
      await del(sport.id).expect(204);
      await del(sport.id).expect(404);
      expect(audits('category.deleted')).toHaveLength(2);
    });
  });
});
