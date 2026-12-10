/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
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
const UNKNOWN = '00000000-0000-4000-8000-000000000000';
const DAY = 24 * 60 * 60 * 1000;

describe('Dashboards (e2e, in-memory DB, known orders)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  let adminT: string,
    customerT: string,
    sellerA: string,
    sellerB: string,
    pendingSellerT: string;
  let customerId: string;
  let shopA: any, shopB: any;
  let racket: any, shoes: any, bag: any, lowA: any, lowB: any;
  const daysAgo = (n: number) => new Date(Date.now() - n * DAY);
  const vn = (d: Date) =>
    new Date(d.getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);

  // helper: one order with one seller order and its items
  const mkSellerOrder = async (
    shop: any,
    status: string,
    createdAt: Date,
    items: { product: any; qty: number }[],
  ) => {
    const subtotal = items.reduce((n, i) => n + i.product.price * i.qty, 0);
    const order = await fake.order.create({
      data: {
        userId: customerId,
        addressSnapshot: {},
        subtotal,
        grandTotal: subtotal + 30000,
        createdAt,
      },
    });
    const so = await fake.sellerOrder.create({
      data: {
        orderId: order.id,
        sellerId: shop.id,
        status,
        subtotal,
        createdAt,
      },
    });
    for (const i of items)
      await fake.orderItem.create({
        data: {
          sellerOrderId: so.id,
          productId: i.product.id,
          productNameSnapshot: i.product.name,
          unitPriceSnapshot: i.product.price,
          quantity: i.qty,
          lineTotal: i.product.price * i.qty,
        },
      });
    return { order, so, subtotal };
  };
  const mkProduct = (
    shop: any,
    name: string,
    price: number,
    stockQty = 50,
    over: object = {},
  ) =>
    fake.product.create({
      data: {
        sellerId: shop.id,
        categoryId: UNKNOWN,
        name,
        slug: `${name}-${Math.random()}`,
        price,
        stockQty,
        status: 'active',
        ...over,
      },
    });
  const seller = (t: string, q = '') =>
    http().get(`/api/v1/seller/dashboard${q}`).set(bearer(t));
  const admin = (q = '') =>
    http().get(`/api/v1/admin/dashboard${q}`).set(bearer(adminT));

  beforeAll(async () => {
    Object.assign(process.env, ENV);
    fake = createFakePrisma();
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(fake)
      .compile();
    app = mod.createNestApplication({ rawBody: true });
    configureApp(app, ENV.CORS_ORIGIN);
    await app.init();
    const auth = app.get(AuthService);
    const mk = async (email: string, role: string) => {
      await http()
        .post('/api/v1/auth/register')
        .send({ email, password: 'MatKhau123', fullName: email })
        .expect(201);
      const u = fake.tables.user.find((x: any) => x.email === email);
      u.role = role;
      return {
        id: u.id,
        token: (await auth.issueTokens(u.id, role as never)).accessToken,
      };
    };
    adminT = (await mk('admin@x.test', 'admin')).token;
    const c = await mk('c@x.test', 'customer');
    customerT = c.token;
    customerId = c.id;
    const a = await mk('sa@x.test', 'seller');
    const b = await mk('sb@x.test', 'seller');
    const p = await mk('sp@x.test', 'seller');
    sellerA = a.token;
    sellerB = b.token;
    pendingSellerT = p.token;
    shopA = await fake.sellerProfile.create({
      data: {
        userId: a.id,
        shopName: 'Shop A',
        province: 'Hà Nội',
        status: 'active',
      },
    });
    shopB = await fake.sellerProfile.create({
      data: {
        userId: b.id,
        shopName: 'Shop B',
        province: 'Huế',
        status: 'active',
      },
    });
    await fake.sellerProfile.create({
      data: {
        userId: p.id,
        shopName: 'Shop P',
        province: 'Huế',
        status: 'pending',
      },
    });

    racket = await mkProduct(shopA, 'Vợt', 800000);
    shoes = await mkProduct(shopA, 'Giày', 500000);
    lowA = await mkProduct(shopA, 'Cầu', 20000, 3); // low stock
    await mkProduct(shopA, 'Hết hàng ẩn', 1000, 0, { status: 'hidden' }); // hidden: not reported
    await mkProduct(shopA, 'Đã xóa', 1000, 0, { deletedAt: new Date() });
    await mkProduct(shopA, 'Đủ hàng', 1000, 6); // 6 > 5
    bag = await mkProduct(shopB, 'Túi', 300000);
    lowB = await mkProduct(shopB, 'Quấn cán', 10000, 1);

    // ---- Shop A
    await mkSellerOrder(shopA, 'delivered', new Date(), [
      { product: racket, qty: 1 },
    ]); // today            800.000
    await mkSellerOrder(shopA, 'delivered', daysAgo(2), [
      { product: racket, qty: 2 },
      { product: shoes, qty: 1 },
    ]); // 2 days ago 2.100.000
    await mkSellerOrder(shopA, 'delivered', daysAgo(10), [
      { product: shoes, qty: 4 },
    ]); // 10 days ago      2.000.000
    await mkSellerOrder(shopA, 'delivered', daysAgo(40), [
      { product: shoes, qty: 1 },
    ]); // 40 days ago         500.000
    await mkSellerOrder(shopA, 'delivered', daysAgo(100), [
      { product: racket, qty: 9 },
    ]); // outside every range
    await mkSellerOrder(shopA, 'pending', daysAgo(1), [
      { product: shoes, qty: 2 },
    ]); //                       1.000.000
    await mkSellerOrder(shopA, 'shipping', daysAgo(3), [
      { product: racket, qty: 1 },
    ]); //                       800.000
    await mkSellerOrder(shopA, 'cancelled', daysAgo(1), [
      { product: racket, qty: 5 },
    ]); //                     (4.000.000, never counted)
    // ---- Shop B
    await mkSellerOrder(shopB, 'delivered', daysAgo(1), [
      { product: bag, qty: 3 },
    ]); //                          900.000
    await mkSellerOrder(shopB, 'confirmed', daysAgo(1), [
      { product: bag, qty: 1 },
    ]); //                          300.000
  });
  afterAll(() => app.close());

  describe('access', () => {
    it('401 anonymous; seller dashboard: 403 for customer/admin, 403 SHOP_NOT_ACTIVE for a pending shop', async () => {
      await http().get('/api/v1/seller/dashboard').expect(401);
      await seller(customerT).expect(403);
      await seller(adminT).expect(403);
      const r = await seller(pendingSellerT).expect(403);
      expect(r.body.code).toBe('SHOP_NOT_ACTIVE');
    });
    it('admin dashboard: 401 anonymous, 403 for customer and seller', async () => {
      await http().get('/api/v1/admin/dashboard').expect(401);
      await http()
        .get('/api/v1/admin/dashboard')
        .set(bearer(customerT))
        .expect(403);
      await http()
        .get('/api/v1/admin/dashboard')
        .set(bearer(sellerA))
        .expect(403);
    });
    it.each(['?range=1d', '?range=7D', '?range=', '?range=abc', '?foo=1'])(
      '400 for query %s',
      async (q) => {
        await seller(sellerA, q).expect(400);
        await admin(q).expect(400);
      },
    );
  });

  describe('GET /seller/dashboard', () => {
    it('7d (default): exact numbers for shop A', async () => {
      const r = (await seller(sellerA).expect(200)).body;
      expect(r.range).toBe('7d');
      expect(r.totals.revenue).toBe(800000 + 2100000); // delivered today + 2 days ago
      expect(r.totals.pendingRevenue).toBe(1000000 + 800000); // pending + shipping
      expect(r.totals.orders).toBe(5); // 2 delivered + pending + shipping + cancelled
      expect(r.totals.ordersByStatus).toEqual({
        pending: 1,
        confirmed: 0,
        packing: 0,
        shipping: 1,
        delivered: 2,
        cancelled: 1,
      });
      expect(r.revenueByDay).toHaveLength(7);
      const byDay = Object.fromEntries(
        r.revenueByDay.map((d: any) => [d.date, d.revenue]),
      );
      expect(byDay[vn(new Date())]).toBe(800000);
      expect(byDay[vn(daysAgo(2))]).toBe(2100000);
      expect(
        r.revenueByDay.reduce((n: number, d: any) => n + d.revenue, 0),
      ).toBe(r.totals.revenue); // chart == total
      expect(r.revenueByDay.filter((d: any) => d.revenue === 0)).toHaveLength(
        5,
      ); // missing days are 0, not absent
    });

    it('30d and 90d widen the window (the 100-day-old order never appears)', async () => {
      const r30 = (await seller(sellerA, '?range=30d').expect(200)).body;
      expect(r30.totals.revenue).toBe(800000 + 2100000 + 2000000);
      expect(r30.revenueByDay).toHaveLength(30);
      const r90 = (await seller(sellerA, '?range=90d').expect(200)).body;
      expect(r90.totals.revenue).toBe(800000 + 2100000 + 2000000 + 500000);
      expect(r90.revenueByDay).toHaveLength(90);
    });

    it('topProducts: by quantity, cancelled orders excluded, max 5', async () => {
      const r = (await seller(sellerA, '?range=30d').expect(200)).body;
      // racket: 1 + 2 + 1 = 4 (the cancelled 5 is ignored); shoes: 1 + 2(pending) + 4 = 7
      expect(r.topProducts).toEqual([
        { productId: shoes.id, name: 'Giày', quantity: 7, revenue: 3500000 },
        { productId: racket.id, name: 'Vợt', quantity: 4, revenue: 3200000 },
      ]);
    });

    it('lowStock: stock <= 5, active and not deleted only', async () => {
      const r = (await seller(sellerA).expect(200)).body;
      expect(r.lowStock).toEqual([{ id: lowA.id, name: 'Cầu', stockQty: 3 }]);
    });

    it("seller A never sees seller B's data, and vice versa", async () => {
      const b = (await seller(sellerB, '?range=30d').expect(200)).body;
      expect(b.totals.revenue).toBe(900000);
      expect(b.totals.pendingRevenue).toBe(300000);
      expect(b.totals.orders).toBe(2);
      expect(b.topProducts.map((t: any) => t.productId)).toEqual([bag.id]);
      expect(b.lowStock).toEqual([
        { id: lowB.id, name: 'Quấn cán', stockQty: 1 },
      ]);
      const text = JSON.stringify(b);
      for (const id of [racket.id, shoes.id, lowA.id, shopA.id])
        expect(text).not.toContain(id);
      const a = JSON.stringify(
        (await seller(sellerA, '?range=90d').expect(200)).body,
      );
      for (const id of [bag.id, lowB.id, shopB.id]) expect(a).not.toContain(id);
    });
  });

  describe('GET /admin/dashboard', () => {
    it('30d: platform totals match the transactions', async () => {
      const r = (await admin('?range=30d').expect(200)).body;
      expect(r.totals.users).toBe(5); // admin + customer + 3 sellers
      expect(r.totals.activeSellers).toBe(2);
      expect(r.totals.pendingSellers).toBe(1);
      expect(r.totals.orders).toBe(8); // every order created in 30d (A: 6, B: 2)
      expect(r.totals.revenue).toBe(800000 + 2100000 + 2000000 + 900000); // delivered A (30d) + delivered B
      expect(r.totals.gmv).toBe(r.totals.revenue + 1000000 + 800000 + 300000); // + pending + shipping + confirmed, cancelled excluded
      expect(r.ordersByStatus).toEqual({
        pending: 1,
        confirmed: 1,
        packing: 0,
        shipping: 1,
        delivered: 4,
        cancelled: 1,
      });
      expect(r.revenueByDay).toHaveLength(30);
      expect(
        r.revenueByDay.reduce((n: number, d: any) => n + d.revenue, 0),
      ).toBe(r.totals.revenue);
    });

    it('topShops ranked by delivered revenue, with names', async () => {
      const r = (await admin('?range=30d').expect(200)).body;
      expect(r.topShops).toEqual([
        { sellerId: shopA.id, shopName: 'Shop A', revenue: 4900000, orders: 3 },
        { sellerId: shopB.id, shopName: 'Shop B', revenue: 900000, orders: 1 },
      ]);
    });

    it('seller and admin agree: admin revenue = sum of every shop revenue', async () => {
      const a = (await seller(sellerA, '?range=7d').expect(200)).body.totals
        .revenue;
      const b = (await seller(sellerB, '?range=7d').expect(200)).body.totals
        .revenue;
      const adm = (await admin('?range=7d').expect(200)).body.totals.revenue;
      expect(adm).toBe(a + b);
    });
  });

  describe('delivering an order raises revenue by exactly its subtotal', () => {
    it('seller walks a pending order to delivered through the real status endpoint', async () => {
      const before = (await seller(sellerB, '?range=7d').expect(200)).body
        .totals;
      const { so, subtotal, order } = await mkSellerOrder(
        shopB,
        'pending',
        new Date(),
        [{ product: bag, qty: 2 }],
      );
      await fake.payment.create({
        data: { orderId: order.id, method: 'cod', amount: subtotal + 30000 },
      });
      const mid = (await seller(sellerB, '?range=7d').expect(200)).body.totals;
      expect(mid.revenue).toBe(before.revenue);
      expect(mid.pendingRevenue).toBe(before.pendingRevenue + subtotal);
      for (const status of ['confirmed', 'packing', 'shipping', 'delivered'])
        await http()
          .patch(`/api/v1/seller/orders/${so.id}/status`)
          .set(bearer(sellerB))
          .send({ status })
          .expect(200);
      const after = (await seller(sellerB, '?range=7d').expect(200)).body
        .totals;
      expect(after.revenue).toBe(before.revenue + subtotal);
      expect(after.pendingRevenue).toBe(before.pendingRevenue);
      expect(after.ordersByStatus.delivered).toBe(
        before.ordersByStatus.delivered + 1,
      );
    });
  });
});
