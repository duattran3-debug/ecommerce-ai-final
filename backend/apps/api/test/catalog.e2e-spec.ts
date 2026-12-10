/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AuthService } from '../src/modules/auth/auth.service';
import { CatalogService } from '../src/modules/catalog/catalog.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { createFakePrisma } from './support/in-memory-prisma';

const ENV = {
  DATABASE_URL: 'postgresql://x', REDIS_URL: 'redis://x', JWT_SECRET: 'e2e-secret',
  JWT_EXPIRES_IN: '15m', CORS_ORIGIN: 'http://localhost:5173', PAYMENT_MOCK_SECRET: 'p', LLM_PROVIDER: 'mock',
};
const UNKNOWN = '00000000-0000-4000-8000-000000000000';

describe('Catalog: seller products + public search (e2e, in-memory DB)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  let sellerA: string, sellerB: string, pendingSeller: string, customer: string;
  let shopA: any, shopB: any;
  let catSport: string, catBad: string;

  beforeAll(async () => {
    Object.assign(process.env, ENV);
    fake = createFakePrisma();
    const mod = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(PrismaService).useValue(fake).compile();
    app = mod.createNestApplication({ rawBody: true });
    configureApp(app, ENV.CORS_ORIGIN);
    await app.init();
    const auth = app.get(AuthService);

    const mk = async (email: string, role: string, shopStatus?: string, shopName = email) => {
      await http().post('/api/v1/auth/register').send({ email, password: 'MatKhau123', fullName: email }).expect(201);
      const u = fake.tables.user.find((x: any) => x.email === email);
      u.role = role;
      let shop;
      if (shopStatus) {
        shop = await fake.sellerProfile.create({ data: { userId: u.id, shopName, province: 'Hà Nội', status: shopStatus } });
      }
      return { token: (await auth.issueTokens(u.id, role as never)).accessToken, shop };
    };
    ({ token: sellerA, shop: shopA } = await mk('a@shop.test', 'seller', 'active', 'Shop A'));
    ({ token: sellerB, shop: shopB } = await mk('b@shop.test', 'seller', 'active', 'Shop B'));
    ({ token: pendingSeller } = await mk('p@shop.test', 'seller', 'pending', 'Shop P'));
    ({ token: customer } = await mk('c@shop.test', 'customer'));
    catSport = (await fake.category.create({ data: { name: 'Thể thao', slug: 'the-thao' } })).id;
    catBad = (await fake.category.create({ data: { name: 'Cầu lông', slug: 'cau-long', parentId: catSport } })).id;
  });
  afterAll(() => app.close());

  const body = (over: object = {}) => ({ name: 'Vợt cầu lông Yonex', brand: 'Yonex', price: 1500000, stockQty: 10, categoryId: catBad, ...over });

  describe('access control on /seller/products', () => {
    it('401 anonymous, 403 customer, 403 pending shop', async () => {
      await http().get('/api/v1/seller/products').expect(401);
      await http().get('/api/v1/seller/products').set(bearer(customer)).expect(403);
      const res = await http().post('/api/v1/seller/products').set(bearer(pendingSeller)).send(body()).expect(403);
      expect(res.body.code).toBe('SHOP_NOT_ACTIVE');
      expect(fake.tables.product).toHaveLength(0);
    });
  });

  describe('seller CRUD', () => {
    let pid: string;

    it('creates with an auto slug, sanitizes text, stores images in order', async () => {
      const res = await http().post('/api/v1/seller/products').set(bearer(sellerA)).send(body({
        name: '<b>Vợt cầu lông</b> Yonex <script>x</script>', description: '<img src=x onerror=alert(1)>Vợt tốt',
        images: [{ url: 'https://picsum.photos/a.jpg' }, { url: 'https://picsum.photos/b.jpg', sortOrder: 5 }],
      })).expect(201);
      pid = res.body.id;
      expect(res.body).toMatchObject({ sellerId: shopA.id, status: 'active', price: 1500000, stockQty: 10, slug: 'vot-cau-long-yonex-x' });
      expect(res.body.name).not.toMatch(/[<>]/);
      expect(res.body.description).toBe('Vợt tốt');
      expect(res.body.images).toEqual([{ url: 'https://picsum.photos/a.jpg', sortOrder: 0 }, { url: 'https://picsum.photos/b.jpg', sortOrder: 5 }]);
    });

    it('slug stays unique per shop (-2, -3) but may repeat across shops', async () => {
      const a2 = await http().post('/api/v1/seller/products').set(bearer(sellerA)).send(body({ name: 'Vợt cầu lông Yonex' })).expect(201);
      expect(a2.body.slug).toBe('vot-cau-long-yonex');
      const a3 = await http().post('/api/v1/seller/products').set(bearer(sellerA)).send(body({ name: 'Vợt cầu lông Yonex' })).expect(201);
      expect(a3.body.slug).toBe('vot-cau-long-yonex-2');
      const b1 = await http().post('/api/v1/seller/products').set(bearer(sellerB)).send(body({ name: 'Vợt cầu lông Yonex' })).expect(201);
      expect(b1.body.slug).toBe('vot-cau-long-yonex');
    });

    it('validates input and cannot set protected fields', async () => {
      const post = (b: object) => http().post('/api/v1/seller/products').set(bearer(sellerA)).send(b);
      for (const bad of [{ price: -1 }, { price: 1.5 }, { price: 2e9 }, { stockQty: -1 }, { name: '' }, { categoryId: 'nope' },
        { status: 'deleted' }, { images: [{ url: 'javascript:alert(1)' }] }, { images: Array(11).fill({ url: 'https://x.test/a.jpg' }) },
        { sellerId: shopB.id }, { ratingAvg: 5 }, { slug: 'hack' }, { deletedAt: null }]) {
        const res = await post(body(bad));
        expect({ bad, status: res.status }).toEqual({ bad, status: 400 });
      }
      const noCat = await post(body({ categoryId: UNKNOWN })).expect(400);
      expect(noCat.body.code).toBe('CATEGORY_NOT_FOUND');
    });

    it('lists only my products, with filters and paging', async () => {
      const all = await http().get('/api/v1/seller/products?limit=2').set(bearer(sellerA)).expect(200);
      expect(all.body.meta).toEqual({ page: 1, limit: 2, total: 3 });
      expect(all.body.data).toHaveLength(2);
      expect(all.body.data.every((p: any) => p.sellerId === shopA.id)).toBe(true);
      expect(all.body.data[0].images).toBeDefined();
      expect((await http().get('/api/v1/seller/products').set(bearer(sellerB)).expect(200)).body.meta.total).toBe(1);
      expect((await http().get('/api/v1/seller/products?q=YONEX&status=active').set(bearer(sellerA))).body.meta.total).toBe(3);
      expect((await http().get('/api/v1/seller/products?status=hidden').set(bearer(sellerA))).body.meta.total).toBe(0);
      await http().get('/api/v1/seller/products?status=zzz').set(bearer(sellerA)).expect(400);
    });

    it('BR-01 IDOR: seller B gets 404 reading, patching and deleting seller A\'s product', async () => {
      await http().get(`/api/v1/seller/products/${pid}`).set(bearer(sellerB)).expect(404);
      await http().patch(`/api/v1/seller/products/${pid}`).set(bearer(sellerB)).send({ price: 1 }).expect(404);
      await http().delete(`/api/v1/seller/products/${pid}`).set(bearer(sellerB)).expect(404);
      const mine = (await http().get(`/api/v1/seller/products/${pid}`).set(bearer(sellerA)).expect(200)).body;
      expect(mine).toMatchObject({ price: 1500000, status: 'active' });
      await http().get(`/api/v1/seller/products/${UNKNOWN}`).set(bearer(sellerA)).expect(404);
      await http().get('/api/v1/seller/products/not-a-uuid').set(bearer(sellerA)).expect(400);
    });

    it('patch: partial update, slug unchanged, images replaced as a set, null clears brand', async () => {
      const before = (await http().get(`/api/v1/seller/products/${pid}`).set(bearer(sellerA))).body;
      const res = await http().patch(`/api/v1/seller/products/${pid}`).set(bearer(sellerA))
        .send({ name: 'Tên mới', price: 999000, brand: null, images: [{ url: 'https://picsum.photos/c.jpg' }] }).expect(200);
      expect(res.body).toMatchObject({ name: 'Tên mới', price: 999000, brand: null, stockQty: 10, slug: before.slug });
      expect(res.body.images).toEqual([{ url: 'https://picsum.photos/c.jpg', sortOrder: 0 }]);
      const keep = await http().patch(`/api/v1/seller/products/${pid}`).set(bearer(sellerA)).send({ stockQty: 3 }).expect(200);
      expect(keep.body.images).toHaveLength(1); // images untouched when not sent
      await http().patch(`/api/v1/seller/products/${pid}`).set(bearer(sellerA)).send({ categoryId: UNKNOWN }).expect(400);
      await http().patch(`/api/v1/seller/products/${pid}`).set(bearer(sellerA)).send({ images: [] }).expect(200);
    });
  });

  describe('public catalog', () => {
    const mkProduct = (over: object) => fake.product.create({ data: {
      sellerId: shopA.id, categoryId: catBad, name: 'P', slug: `p-${Math.random()}`, price: 100000, stockQty: 5, status: 'active', ...over } });

    it('GET /products/:id: 200 with images, shop and category; hidden / deleted / locked-shop / unknown = 404', async () => {
      const ok = await mkProduct({ name: 'Visible', description: 'd', brand: 'Yonex' });
      await fake.productImage.createMany({ data: [{ productId: ok.id, url: 'https://x.test/2.jpg', sortOrder: 2 }, { productId: ok.id, url: 'https://x.test/1.jpg', sortOrder: 1 }] });
      const res = await http().get(`/api/v1/products/${ok.id}`).expect(200); // no token needed
      expect(res.body).toMatchObject({ id: ok.id, name: 'Visible', shop: { id: shopA.id, shopName: 'Shop A', province: 'Hà Nội' }, category: { slug: 'cau-long' } });
      expect(res.body.images.map((i: any) => i.sortOrder)).toEqual([1, 2]);
      expect(res.body.sellerId).toBeUndefined();

      const hidden = await mkProduct({ status: 'hidden' });
      const draft = await mkProduct({ status: 'draft' });
      const deleted = await mkProduct({ deletedAt: new Date() });
      for (const p of [hidden, draft, deleted]) await http().get(`/api/v1/products/${p.id}`).expect(404);
      const inLocked = await mkProduct({ sellerId: shopB.id });
      await http().get(`/api/v1/products/${inLocked.id}`).expect(200);
      fake.tables.sellerProfile.find((s: any) => s.id === shopB.id).status = 'locked';
      await http().get(`/api/v1/products/${inLocked.id}`).expect(404);
      fake.tables.sellerProfile.find((s: any) => s.id === shopB.id).status = 'active';
      await http().get(`/api/v1/products/${UNKNOWN}`).expect(404);
      await http().get('/api/v1/products/not-a-uuid').expect(400);
    });

    it('GET /products passes validated filters to the parameterized query and shapes { data, meta }', async () => {
      fake.rawRows = [{ id: 'x', name: 'Vợt', price: 690000 }];
      fake.rawCount = 41;
      fake.rawCalls.length = 0;
      const res = await http().get('/api/v1/products').query({
        q: 'vợt cầu lông', category: 'cau-long', brand: 'Yonex', minPrice: '500000', maxPrice: '2000000',
        sellerId: shopA.id, province: 'Hà Nội', minRating: '4', inStock: 'true', sort: 'price_asc', page: '2', limit: '10',
      }).expect(200);
      expect(res.body).toEqual({ data: fake.rawRows, meta: { page: 2, limit: 10, total: 41 } });
      const { sql, params } = fake.rawCalls[0];
      expect(sql).toContain('ORDER BY p.price ASC');
      expect(params).toEqual(expect.arrayContaining(['vợt', 'cầu', 'lông', 'cau-long', 'yonex', 500000, 2000000, shopA.id, 'Hà Nội', 4, 10, 10]));
    });

    it('GET /products rejects bad filters with 400 (and an inverted price range)', async () => {
      for (const q of ['minPrice=abc', 'minPrice=-1', 'maxPrice=1.5', 'sellerId=nope', 'minRating=6', 'inStock=maybe', 'sort=random', 'limit=101', 'page=0', 'evil=1']) {
        const res = await http().get(`/api/v1/products?${q}`);
        expect({ q, status: res.status }).toEqual({ q, status: 400 });
      }
      const range = await http().get('/api/v1/products?minPrice=2000&maxPrice=1000').expect(400);
      expect(range.body.code).toBe('INVALID_PRICE_RANGE');
    });

    it('CatalogService.search is reusable (AI tool): plain filters in, clamped paging, no HTTP needed', async () => {
      fake.rawCalls.length = 0;
      const out = await app.get(CatalogService).search({ q: 'vợt' }, { page: -5, limit: 9999 });
      expect(out.meta).toMatchObject({ page: 1, limit: 100 });
      expect(fake.rawCalls[0].params.slice(-2)).toEqual([100, 0]);
    });
  });

  describe('DELETE = hide, soft-delete if ever ordered', () => {
    it('never-ordered product: hidden but still listed for the seller, gone from the public page', async () => {
      const id = (await http().post('/api/v1/seller/products').set(bearer(sellerA)).send(body({ name: 'To hide' })).expect(201)).body.id;
      await http().delete(`/api/v1/seller/products/${id}`).set(bearer(sellerA)).expect(204);
      const row = fake.tables.product.find((p: any) => p.id === id);
      expect(row).toMatchObject({ status: 'hidden', deletedAt: null });
      expect((await http().get(`/api/v1/seller/products/${id}`).set(bearer(sellerA)).expect(200)).body.status).toBe('hidden');
      await http().get(`/api/v1/products/${id}`).expect(404);
      await http().patch(`/api/v1/seller/products/${id}`).set(bearer(sellerA)).send({ status: 'active' }).expect(200); // can be restored
      await http().get(`/api/v1/products/${id}`).expect(200);
    });

    it('ordered product: soft-deleted (deletedAt), invisible to everyone and cannot be edited, row kept for order history', async () => {
      const id = (await http().post('/api/v1/seller/products').set(bearer(sellerA)).send(body({ name: 'Ordered' })).expect(201)).body.id;
      fake.tables.orderItem.push({ id: 'oi1', productId: id });
      await http().delete(`/api/v1/seller/products/${id}`).set(bearer(sellerA)).expect(204);
      const row = fake.tables.product.find((p: any) => p.id === id);
      expect(row.status).toBe('hidden');
      expect(row.deletedAt).toBeInstanceOf(Date);
      await http().get(`/api/v1/seller/products/${id}`).set(bearer(sellerA)).expect(404);
      await http().patch(`/api/v1/seller/products/${id}`).set(bearer(sellerA)).send({ status: 'active' }).expect(404);
      await http().delete(`/api/v1/seller/products/${id}`).set(bearer(sellerA)).expect(404);
      await http().get(`/api/v1/products/${id}`).expect(404);
      const list = (await http().get('/api/v1/seller/products?q=Ordered').set(bearer(sellerA))).body;
      expect(list.meta.total).toBe(0);
    });
  });
});
