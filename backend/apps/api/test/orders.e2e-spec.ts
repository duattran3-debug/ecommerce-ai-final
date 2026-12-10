/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { SHIPPING_FEE_PER_SELLER_ORDER } from '../src/config/order.constants';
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
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('Checkout (e2e, in-memory DB)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  let events: EventEmitter2;
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const T: Record<string, { token: string; id: string; address: string }> = {};
  let shopA: any, shopB: any;
  let sellerTokenA: string;

  const stockOf = (pid: string) =>
    fake.tables.product.find((x: any) => x.id === pid).stockQty;
  const storedProduct = (pid: string) =>
    fake.tables.product.find((x: any) => x.id === pid);
  const mkProduct = (n: number, shop: any, over: object = {}) =>
    fake.product.create({
      data: {
        id: id(n),
        sellerId: shop.id,
        categoryId: UNKNOWN,
        name: `P${n}`,
        slug: `p${n}`,
        price: 100000,
        stockQty: 10,
        status: 'active',
        ...over,
      },
    });
  const fill = async (user: string, items: [string, number][]) => {
    await http().delete('/api/v1/cart').set(bearer(T[user].token)).expect(200);
    for (const [productId, quantity] of items) {
      await http()
        .post('/api/v1/cart/items')
        .set(bearer(T[user].token))
        .send({ productId, quantity })
        .expect(201);
    }
  };
  const checkout = (user: string, body: object = {}) =>
    http()
      .post('/api/v1/orders')
      .set(bearer(T[user].token))
      .send({ addressId: T[user].address, paymentMethod: 'cod', ...body });
  const counts = () => ({
    orders: fake.tables.order.length,
    sellerOrders: fake.tables.sellerOrder.length,
    items: fake.tables.orderItem.length,
    payments: fake.tables.payment.length,
  });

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
    events = app.get(EventEmitter2);
    const auth = app.get(AuthService);

    const mk = async (name: string, role: string) => {
      const email = `${name}@x.test`.toLowerCase();
      await http()
        .post('/api/v1/auth/register')
        .send({ email, password: 'MatKhau123', fullName: name })
        .expect(201);
      const u = fake.tables.user.find((x: any) => x.email === email);
      u.role = role;
      const token = (await auth.issueTokens(u.id, role as never)).accessToken;
      const addr =
        role === 'customer'
          ? await fake.address.create({
              data: {
                userId: u.id,
                receiverName: name,
                phone: '0900000000',
                line1: '1 Le Loi',
                ward: 'Ben Nghe',
                district: 'Q1',
                city: 'HCM',
                isDefault: true,
              },
            })
          : null;
      T[name] = { token, id: u.id, address: addr?.id };
      return u.id as string;
    };
    for (const n of ['alice', 'bob', 'carol']) await mk(n, 'customer');
    const s1 = await mk('sellerA', 'seller');
    const s2 = await mk('sellerB', 'seller');
    sellerTokenA = T.sellerA.token;
    shopA = await fake.sellerProfile.create({
      data: {
        userId: s1,
        shopName: 'Shop A',
        province: 'Hà Nội',
        status: 'active',
      },
    });
    shopB = await fake.sellerProfile.create({
      data: {
        userId: s2,
        shopName: 'Shop B',
        province: 'Đà Nẵng',
        status: 'active',
      },
    });
  });
  afterAll(() => app.close());

  beforeEach(() => {
    events.removeAllListeners('order.created');
  });

  it('access: 401 anonymous, 403 seller', async () => {
    await http().post('/api/v1/orders').send({}).expect(401);
    await http().get('/api/v1/orders').set(bearer(sellerTokenA)).expect(403);
  });

  // (1)
  it('2-shop cart -> 1 order + 2 seller_orders; totals, snapshots, stock, payment, cart', async () => {
    await mkProduct(1, shopA, { name: 'Vợt', price: 200000, stockQty: 10 });
    await mkProduct(2, shopA, { name: 'Cầu', price: 50000, stockQty: 20 });
    await mkProduct(3, shopB, { name: 'Giày', price: 300000, stockQty: 5 });
    await fill('alice', [
      [id(1), 2],
      [id(2), 4],
      [id(3), 1],
    ]);
    const seen: any[] = [];
    events.on('order.created', (e) => seen.push(e));

    const res = await checkout('alice', {
      paymentMethod: 'mock_gateway',
    }).expect(201);
    const o = res.body;
    expect(o.sellerOrders).toHaveLength(2);
    const a = o.sellerOrders.find((s: any) => s.shopName === 'Shop A');
    const b = o.sellerOrders.find((s: any) => s.shopName === 'Shop B');
    expect(a.subtotal).toBe(400000 + 200000);
    expect(b.subtotal).toBe(300000);
    expect(a.items).toHaveLength(2);
    expect(a.status).toBe('pending');
    expect(o.subtotal).toBe(900000);
    expect(o.discountTotal).toBe(0);
    expect(o.shippingFee).toBe(2 * SHIPPING_FEE_PER_SELLER_ORDER);
    expect(o.grandTotal).toBe(900000 + 60000);
    expect(o.paymentStatus).toBe('pending');
    expect(o.status).toBe('processing');
    expect(o.payment).toMatchObject({
      method: 'mock_gateway',
      amount: 960000,
      status: 'pending',
    });
    expect(o.addressSnapshot).toMatchObject({
      receiverName: 'alice',
      city: 'HCM',
      line1: '1 Le Loi',
    });
    expect(a.items.find((i: any) => i.productId === id(1))).toMatchObject({
      name: 'Vợt',
      unitPrice: 200000,
      quantity: 2,
      lineTotal: 400000,
    });
    expect([stockOf(id(1)), stockOf(id(2)), stockOf(id(3))]).toEqual([
      8, 16, 4,
    ]);
    expect(counts()).toEqual({
      orders: 1,
      sellerOrders: 2,
      items: 3,
      payments: 1,
    });
    expect(
      (await http().get('/api/v1/cart').set(bearer(T.alice.token)).expect(200))
        .body.itemCount,
    ).toBe(0);
    expect(seen).toEqual([
      expect.objectContaining({
        orderId: o.id,
        userId: T.alice.id,
        grandTotal: 960000,
      }),
    ]);
    expect(seen[0].sellerOrders).toHaveLength(2);
  });

  // (4)
  it('seller changes price/name after ordering -> the old order is unchanged; the cart shows the new price', async () => {
    const order = (
      await http().get('/api/v1/orders').set(bearer(T.alice.token)).expect(200)
    ).body.data[0];
    storedProduct(id(1)).price = 999999;
    storedProduct(id(1)).name = 'Renamed';
    const d = (
      await http()
        .get(`/api/v1/orders/${order.id}`)
        .set(bearer(T.alice.token))
        .expect(200)
    ).body;
    const line = d.sellerOrders
      .flatMap((s: any) => s.items)
      .find((i: any) => i.productId === id(1));
    expect(line).toMatchObject({
      name: 'Vợt',
      unitPrice: 200000,
      lineTotal: 400000,
    });
    expect(d.grandTotal).toBe(960000);
    await fill('bob', [[id(1), 1]]);
    expect(
      (await http().get('/api/v1/cart').set(bearer(T.bob.token)).expect(200))
        .body.subtotal,
    ).toBe(999999);
    storedProduct(id(1)).price = 200000;
    storedProduct(id(1)).name = 'Vợt';
  });

  // (2)
  it('qty > stock -> 409 OUT_OF_STOCK, nothing created, NO stock changed (rollback of earlier lines)', async () => {
    await mkProduct(10, shopA, { stockQty: 5 }); // sorts first -> decremented BEFORE the failing line
    await mkProduct(11, shopB, { stockQty: 5 });
    await fill('carol', [
      [id(10), 2],
      [id(11), 4],
    ]);
    storedProduct(id(11)).stockQty = 3; // stock dropped after the item was added
    const before = counts();
    // pre-check catches it
    let r = await checkout('carol').expect(409);
    expect(r.body).toMatchObject({
      code: 'OUT_OF_STOCK',
      details: { productId: id(11) },
    });
    expect(counts()).toEqual(before);
    expect([stockOf(id(10)), stockOf(id(11))]).toEqual([5, 3]);
    // and the same through the transaction itself (pre-check bypassed): the first line is rolled back
    const svc: any = app.get(
      require('../src/modules/orders/orders.service').OrdersService,
    );
    const spy = jest.spyOn(svc.cart, 'getCart');
    spy.mockResolvedValueOnce({
      itemCount: 2,
      groups: [
        {
          seller: { id: shopA.id },
          items: [
            {
              id: fake.tables.cartItem.find((c: any) => c.productId === id(10))
                .id,
              productId: id(10),
              quantity: 2,
              unavailable: false,
              insufficientStock: false,
            },
          ],
        },
        {
          seller: { id: shopB.id },
          items: [
            {
              id: fake.tables.cartItem.find((c: any) => c.productId === id(11))
                .id,
              productId: id(11),
              quantity: 4,
              unavailable: false,
              insufficientStock: false,
            },
          ],
        },
      ],
    });
    r = await checkout('carol').expect(409);
    expect(r.body.code).toBe('OUT_OF_STOCK');
    expect(counts()).toEqual(before);
    expect([stockOf(id(10)), stockOf(id(11))]).toEqual([5, 3]);
    expect(
      fake.tables.cartItem.filter(
        (c: any) =>
          c.cartId ===
          fake.tables.cart.find((x: any) => x.userId === T.carol.id).id,
      ),
    ).toHaveLength(2); // cart restored
    spy.mockRestore();
  });

  // (3)
  it('CONCURRENCY: stock = 1, two customers checkout with Promise.all -> exactly one 201, stock 0, one order', async () => {
    await mkProduct(20, shopA, { stockQty: 1 });
    await fill('alice', [[id(20), 1]]);
    await fill('bob', [[id(20), 1]]);
    const before = counts();
    fake.txBarrier = 2; // both transactions start together and run in lock-step
    const [r1, r2] = await Promise.all([checkout('alice'), checkout('bob')]);
    fake.txBarrier = 0;
    expect([r1.status, r2.status].sort()).toEqual([201, 409]);
    const loser = r1.status === 409 ? r1 : r2;
    expect(loser.body.code).toBe('OUT_OF_STOCK');
    expect(stockOf(id(20))).toBe(0);
    expect(counts().orders).toBe(before.orders + 1);
    expect(counts().items).toBe(before.items + 1);
    // the loser's cart is intact
    const loserUser = r1.status === 409 ? 'alice' : 'bob';
    expect(
      (
        await http()
          .get('/api/v1/cart')
          .set(bearer(T[loserUser].token))
          .expect(200)
      ).body.itemCount,
    ).toBe(1);
  });

  it('CONCURRENCY: 8 customers, stock 3 -> exactly 3 orders, stock never negative', async () => {
    await mkProduct(21, shopB, { stockQty: 3 });
    const users: string[] = [];
    for (let i = 0; i < 8; i++) {
      const name = `racer${i}`;
      const email = `${name}@x.test`.toLowerCase();
      await http()
        .post('/api/v1/auth/register')
        .send({ email, password: 'MatKhau123', fullName: name })
        .expect(201);
      const u = fake.tables.user.find((x: any) => x.email === email);
      const addr = await fake.address.create({
        data: {
          userId: u.id,
          receiverName: name,
          phone: '0',
          line1: 'x',
          ward: 'x',
          district: 'x',
          city: 'x',
        },
      });
      T[name] = {
        token: (
          await app.get(AuthService).issueTokens(u.id, 'customer' as never)
        ).accessToken,
        id: u.id,
        address: addr.id,
      };
      users.push(name);
      await fill(name, [[id(21), 1]]);
    }
    fake.txBarrier = users.length;
    const res = await Promise.all(users.map((u) => checkout(u)));
    fake.txBarrier = 0;
    expect(res.filter((r) => r.status === 201)).toHaveLength(3);
    expect(res.filter((r) => r.status === 409)).toHaveLength(5);
    expect(stockOf(id(21))).toBe(0);
  });

  it('the SAME user double-submitting creates ONE order and decrements stock once (cart claim)', async () => {
    await mkProduct(22, shopA, { stockQty: 10 });
    await fill('bob', [[id(22), 2]]);
    const before = counts();
    // force both requests through the pre-check with the same stale view, so only the in-transaction claim can stop one
    const svc: any = app.get(
      require('../src/modules/orders/orders.service').OrdersService,
    );
    const view = await svc.cart.getCart(T.bob.id);
    const spy = jest
      .spyOn(svc.cart, 'getCart')
      .mockResolvedValueOnce(view)
      .mockResolvedValueOnce(view);
    const res = await Promise.all([checkout('bob'), checkout('bob')]);
    spy.mockRestore();
    expect(res.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(res.find((r) => r.status === 409)!.body.code).toBe('CART_CHANGED');
    expect(stockOf(id(22))).toBe(8);
    expect(counts().orders).toBe(before.orders + 1);
  });

  // (5)
  it('empty cart -> 400 CART_EMPTY', async () => {
    await http().delete('/api/v1/cart').set(bearer(T.carol.token)).expect(200);
    const r = await checkout('carol').expect(400);
    expect(r.body.code).toBe('CART_EMPTY');
  });

  it('validation: foreign/unknown address 404; bad method / extra fields (items, price) 400', async () => {
    await fill('carol', [[id(22), 1]]);
    await checkout('carol', { addressId: T.alice.address }).expect(404);
    await checkout('carol', { addressId: UNKNOWN }).expect(404);
    await checkout('carol', { paymentMethod: 'bitcoin' }).expect(400);
    await checkout('carol', {
      items: [{ productId: id(22), quantity: 1 }],
    }).expect(400);
    await checkout('carol', { grandTotal: 1 }).expect(400);
    await checkout('carol', { addressId: 'nope' }).expect(400);
    expect(stockOf(id(22))).toBe(8);
  });

  it('a product hidden after being added to the cart -> 409 PRODUCT_UNAVAILABLE, nothing changes', async () => {
    storedProduct(id(22)).status = 'hidden';
    const before = counts();
    const r = await checkout('carol').expect(409);
    expect(r.body).toMatchObject({
      code: 'PRODUCT_UNAVAILABLE',
      details: { productId: id(22) },
    });
    expect(counts()).toEqual(before);
    expect(stockOf(id(22))).toBe(8);
    storedProduct(id(22)).status = 'active';
  });

  it('a product hidden between validation and the transaction is caught inside it (rolled back)', async () => {
    const svc: any = app.get(
      require('../src/modules/orders/orders.service').OrdersService,
    );
    const orig = svc.cart.getCart.bind(svc.cart);
    const spy = jest
      .spyOn(svc.cart, 'getCart')
      .mockImplementationOnce(async (u: string) => {
        const view = await orig(u);
        storedProduct(id(22)).status = 'hidden'; // seller hides it right after our pre-check
        return view;
      });
    const before = counts();
    const r = await checkout('carol').expect(409);
    expect(r.body.code).toBe('PRODUCT_UNAVAILABLE');
    expect(counts()).toEqual(before);
    expect(stockOf(id(22))).toBe(8);
    spy.mockRestore();
    storedProduct(id(22)).status = 'active';
  });

  it('a failing order.created listener does not fail the order', async () => {
    events.on('order.created', () => {
      throw new Error('boom');
    });
    await checkout('carol').expect(201);
  });

  it('GET /orders: own orders only, newest first, paginated; GET /orders/:id of someone else = 404', async () => {
    const a = await http()
      .get('/api/v1/orders?limit=1')
      .set(bearer(T.alice.token))
      .expect(200);
    expect(a.body.meta).toMatchObject({ page: 1, limit: 1 });
    expect(a.body.data).toHaveLength(1);
    const all = (
      await http().get('/api/v1/orders').set(bearer(T.alice.token)).expect(200)
    ).body;
    expect(
      all.data.every(
        (o: any) =>
          fake.tables.order.find((x: any) => x.id === o.id).userId ===
          T.alice.id,
      ),
    ).toBe(true);
    expect(all.data[0]).toEqual(
      expect.objectContaining({
        status: expect.any(String),
        grandTotal: expect.any(Number),
        sellerOrderCount: expect.any(Number),
      }),
    );
    const bobsOrder = fake.tables.order.find((x: any) => x.userId === T.bob.id);
    await http()
      .get(`/api/v1/orders/${bobsOrder.id}`)
      .set(bearer(T.alice.token))
      .expect(404);
    await http()
      .get(`/api/v1/orders/${UNKNOWN}`)
      .set(bearer(T.alice.token))
      .expect(404);
    await http()
      .get('/api/v1/orders/not-a-uuid')
      .set(bearer(T.alice.token))
      .expect(400);
  });
});
