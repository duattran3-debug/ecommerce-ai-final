/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AuthService } from '../src/modules/auth/auth.service';
import { signPayload } from '../src/modules/payments/mock-signature';
import { PrismaService } from '../src/prisma/prisma.service';
import { createFakePrisma } from './support/in-memory-prisma';

const ENV = {
  DATABASE_URL: 'postgresql://x',
  REDIS_URL: 'redis://x',
  JWT_SECRET: 'e2e-secret',
  JWT_EXPIRES_IN: '15m',
  CORS_ORIGIN: 'http://localhost:5173',
  PAYMENT_MOCK_SECRET: 'mock-secret',
  LLM_PROVIDER: 'mock',
};
const UNKNOWN = '00000000-0000-4000-8000-000000000000';
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

describe('Order lifecycle: seller states, cancel, mock payment (e2e, in-memory DB)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  let events: EventEmitter2;
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const U: Record<string, { token: string; id: string; address?: string }> = {};
  let shopA: any, shopB: any;
  let seq = 100;
  let secret = ''; // the secret the APP uses (a local .env may override process.env)

  const stock = (pid: string) =>
    fake.tables.product.find((x: any) => x.id === pid).stockQty;
  const table = (n: string) => fake.tables[n];
  const payment = (orderId: string) =>
    table('payment').find((p: any) => p.orderId === orderId);
  const orderRow = (orderId: string) =>
    table('order').find((o: any) => o.id === orderId);
  const soRow = (soId: string) =>
    table('sellerOrder').find((s: any) => s.id === soId);
  const mkProduct = (shop: any, over: object = {}) => {
    const n = ++seq;
    return fake.product.create({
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
  };
  /** Places a real order through the API. items: [product, qty][] */
  const place = async (
    user: string,
    items: [any, number][],
    paymentMethod = 'cod',
  ) => {
    await http().delete('/api/v1/cart').set(bearer(U[user].token)).expect(200);
    for (const [p, quantity] of items) {
      await http()
        .post('/api/v1/cart/items')
        .set(bearer(U[user].token))
        .send({ productId: p.id, quantity })
        .expect(201);
    }
    const res = await http()
      .post('/api/v1/orders')
      .set(bearer(U[user].token))
      .send({ addressId: U[user].address, paymentMethod })
      .expect(201);
    return res.body;
  };
  const soOf = (order: any, shop: any) =>
    order.sellerOrders.find((s: any) => s.sellerId === shop.id);
  const patch = (who: string, soId: string, status: string, reason?: string) =>
    http()
      .patch(`/api/v1/seller/orders/${soId}/status`)
      .set(bearer(U[who].token))
      .send({ status, ...(reason ? { reason } : {}) });
  const advance = async (who: string, soId: string, to: string[]) => {
    for (const s of to) await patch(who, soId, s).expect(200);
  };
  const cancelOrder = (user: string, orderId: string, body: object = {}) =>
    http()
      .post(`/api/v1/orders/${orderId}/cancel`)
      .set(bearer(U[user].token))
      .send(body);
  const callbackRaw = (orderId: string, raw: string, sig?: string) => {
    const r = http()
      .post(`/api/v1/payments/${orderId}/mock-callback`)
      .set('Content-Type', 'application/json');
    return (sig === undefined ? r : r.set('x-signature', sig)).send(raw);
  };
  const callback = (orderId: string, body: object) => {
    const raw = JSON.stringify(body);
    return callbackRaw(orderId, raw, signPayload(raw, secret));
  };
  const seen: Record<string, any[]> = {};
  const listen = (name: string) =>
    events.on(name, (e) => (seen[name] ??= []).push(e));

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
    secret = app.get(ConfigService).getOrThrow<string>('PAYMENT_MOCK_SECRET');
    const auth = app.get(AuthService);

    const mk = async (name: string, role: string) => {
      const email = `${name}@x.test`.toLowerCase();
      await http()
        .post('/api/v1/auth/register')
        .send({ email, password: 'MatKhau123', fullName: name })
        .expect(201);
      const u = fake.tables.user.find((x: any) => x.email === email);
      u.role = role;
      const address =
        role === 'customer'
          ? (
              await fake.address.create({
                data: {
                  userId: u.id,
                  receiverName: name,
                  phone: '0900000000',
                  line1: '1 Le Loi',
                  ward: 'W',
                  district: 'D',
                  city: 'HCM',
                  isDefault: true,
                },
              })
            ).id
          : undefined;
      U[name] = {
        token: (await auth.issueTokens(u.id, role as never)).accessToken,
        id: u.id,
        address,
      };
      return u.id as string;
    };
    await mk('alice', 'customer');
    await mk('bob', 'customer');
    const sa = await mk('sellerA', 'seller');
    const sb = await mk('sellerB', 'seller');
    const sp = await mk('sellerP', 'seller');
    shopA = await fake.sellerProfile.create({
      data: {
        userId: sa,
        shopName: 'Shop A',
        province: 'HN',
        status: 'active',
      },
    });
    shopB = await fake.sellerProfile.create({
      data: {
        userId: sb,
        shopName: 'Shop B',
        province: 'DN',
        status: 'active',
      },
    });
    await fake.sellerProfile.create({
      data: {
        userId: sp,
        shopName: 'Shop P',
        province: 'HUE',
        status: 'pending',
      },
    });
  });
  afterAll(() => app.close());
  beforeEach(() => {
    for (const n of [
      'order.status_changed',
      'payment.updated',
      'order.created',
    ])
      events.removeAllListeners(n);
    for (const k of Object.keys(seen)) delete seen[k];
    fake.txBarrier = 0;
  });

  // ------------------------------------------------------------------ seller side
  describe('seller orders', () => {
    let order: any, pa: any, pb: any;
    beforeAll(async () => {
      pa = await mkProduct(shopA, { stockQty: 10 });
      pb = await mkProduct(shopB, { stockQty: 10 });
      order = await place('alice', [
        [pa, 2],
        [pb, 3],
      ]);
    });

    it('access: 401 anonymous, 403 customer, 403 seller with a pending shop', async () => {
      await http().get('/api/v1/seller/orders').expect(401);
      await http()
        .get('/api/v1/seller/orders')
        .set(bearer(U.alice.token))
        .expect(403);
      await http()
        .get('/api/v1/seller/orders')
        .set(bearer(U.sellerP.token))
        .expect(403);
    });

    it('a shop sees only its own seller order and only its own items (+ shipping snapshot)', async () => {
      const list = (
        await http()
          .get('/api/v1/seller/orders')
          .set(bearer(U.sellerA.token))
          .expect(200)
      ).body;
      expect(list.data).toHaveLength(1);
      expect(list.data[0]).toMatchObject({
        id: soOf(order, shopA).id,
        orderId: order.id,
        status: 'pending',
        shippingAddress: { receiverName: 'alice' },
        payment: { method: 'cod', status: 'pending' },
      });
      expect(list.data[0].items.map((i: any) => i.productId)).toEqual([pa.id]);
      const filtered = await http()
        .get('/api/v1/seller/orders?status=confirmed')
        .set(bearer(U.sellerA.token))
        .expect(200);
      expect(filtered.body.data).toHaveLength(0);
      await http()
        .get('/api/v1/seller/orders?status=bogus')
        .set(bearer(U.sellerA.token))
        .expect(400);
    });

    it("seller A cannot read or change seller B's order (404, nothing changes)", async () => {
      const bId = soOf(order, shopB).id;
      await http()
        .get(`/api/v1/seller/orders/${bId}`)
        .set(bearer(U.sellerA.token))
        .expect(404);
      await patch('sellerA', bId, 'confirmed').expect(404);
      await patch('sellerA', bId, 'cancelled', 'x').expect(404);
      await patch('sellerA', UNKNOWN, 'confirmed').expect(404);
      expect(soRow(bId).status).toBe('pending');
      expect(stock(pb.id)).toBe(7);
    });

    it('no skipping, no going back: invalid transitions are 409 INVALID_TRANSITION', async () => {
      const so = soOf(order, shopA).id;
      for (const to of ['packing', 'shipping', 'delivered', 'pending']) {
        const r = await patch('sellerA', so, to).expect(409);
        expect(r.body.code).toBe('INVALID_TRANSITION');
      }
      await patch('sellerA', so, 'bogus').expect(400);
      expect(soRow(so).status).toBe('pending');
    });

    it('happy path pending -> confirmed -> packing -> shipping -> delivered; then it is frozen; events + audit', async () => {
      listen('order.status_changed');
      const so = soOf(order, shopA).id;
      await advance('sellerA', so, [
        'confirmed',
        'packing',
        'shipping',
        'delivered',
      ]);
      expect(soRow(so).status).toBe('delivered');
      expect(
        seen['order.status_changed'].map((e) => `${e.from}>${e.to}`),
      ).toEqual([
        'pending>confirmed',
        'confirmed>packing',
        'packing>shipping',
        'shipping>delivered',
      ]);
      expect(seen['order.status_changed'][0]).toMatchObject({
        orderId: order.id,
        sellerOrderId: so,
        customerId: U.alice.id,
        actor: 'seller',
        orderStatus: 'processing',
      });
      for (const to of ['cancelled', 'confirmed', 'delivered'])
        await patch('sellerA', so, to, 'r').expect(409);
      expect(
        table('auditLog').filter(
          (a: any) => a.action === 'order.status_changed' && a.entityId === so,
        ),
      ).toHaveLength(4);
      // the customer sees the new status; the order is still processing because shop B has not delivered
      const d = (
        await http()
          .get(`/api/v1/orders/${order.id}`)
          .set(bearer(U.alice.token))
          .expect(200)
      ).body;
      expect(
        d.sellerOrders.find((s: any) => s.sellerId === shopA.id).status,
      ).toBe('delivered');
      expect(d.status).toBe('processing');
      expect(d.paymentStatus).toBe('pending'); // COD: shop B has not delivered yet
    });

    it('COD becomes paid only when the LAST seller order is delivered; order status then derives to completed', async () => {
      listen('payment.updated');
      const so = soOf(order, shopB).id;
      await advance('sellerB', so, ['confirmed', 'packing', 'shipping']);
      expect(payment(order.id).status).toBe('pending');
      await patch('sellerB', so, 'delivered').expect(200);
      expect(payment(order.id)).toMatchObject({ status: 'paid' });
      expect(payment(order.id).paidAt).toBeInstanceOf(Date);
      expect(orderRow(order.id).paymentStatus).toBe('paid');
      expect(seen['payment.updated']).toEqual([
        expect.objectContaining({ orderId: order.id, status: 'paid' }),
      ]);
      const d = (
        await http()
          .get(`/api/v1/orders/${order.id}`)
          .set(bearer(U.alice.token))
          .expect(200)
      ).body;
      expect(d).toMatchObject({ status: 'completed', paymentStatus: 'paid' });
    });

    it('cancel needs a reason (400); cancelling restores stock EXACTLY once (second cancel 409)', async () => {
      const p = await mkProduct(shopA, { stockQty: 10 });
      const o = await place('bob', [[p, 4]]);
      const so = soOf(o, shopA).id;
      expect(stock(p.id)).toBe(6);
      expect(
        (await patch('sellerA', so, 'cancelled').expect(400)).body.code,
      ).toBe('REASON_REQUIRED');
      await patch('sellerA', so, 'cancelled', '   ').expect(400);
      expect(stock(p.id)).toBe(6);
      await patch('sellerA', so, 'cancelled', 'Out of packaging').expect(200);
      expect(stock(p.id)).toBe(10);
      expect(soRow(so)).toMatchObject({
        status: 'cancelled',
        note: 'Out of packaging',
      });
      await patch('sellerA', so, 'cancelled', 'again').expect(409);
      expect(stock(p.id)).toBe(10);
      const d = (
        await http()
          .get(`/api/v1/orders/${o.id}`)
          .set(bearer(U.bob.token))
          .expect(200)
      ).body;
      expect(d.status).toBe('cancelled');
    });

    it('seller cancel after CONFIRMED works, after PACKING does not', async () => {
      const p = await mkProduct(shopA, { stockQty: 5 });
      const o1 = await place('bob', [[p, 1]]);
      await patch('sellerA', soOf(o1, shopA).id, 'confirmed').expect(200);
      await patch('sellerA', soOf(o1, shopA).id, 'cancelled', 'x').expect(200);
      const o2 = await place('bob', [[p, 1]]);
      await advance('sellerA', soOf(o2, shopA).id, ['confirmed', 'packing']);
      await patch('sellerA', soOf(o2, shopA).id, 'cancelled', 'x').expect(409);
      expect(stock(p.id)).toBe(4);
    });

    it('RACE: seller cancel and customer cancel at the same moment restore stock once', async () => {
      const p = await mkProduct(shopA, { stockQty: 10 });
      const o = await place('bob', [[p, 3]]);
      expect(stock(p.id)).toBe(7);
      fake.txBarrier = 2;
      const [r1, r2] = await Promise.all([
        patch('sellerA', soOf(o, shopA).id, 'cancelled', 'race'),
        cancelOrder('bob', o.id),
      ]);
      fake.txBarrier = 0;
      expect([r1.status, r2.status].sort()).toEqual([200, 409]);
      expect(stock(p.id)).toBe(10); // 7 + 3, never 13
    });
  });

  // ------------------------------------------------------------------ customer cancel
  describe('customer cancel', () => {
    it('cancels every pending/confirmed seller order, restores all stock, order derives to cancelled', async () => {
      const pa = await mkProduct(shopA, { stockQty: 10 });
      const pb = await mkProduct(shopB, { stockQty: 10 });
      const o = await place('alice', [
        [pa, 2],
        [pb, 5],
      ]);
      await patch('sellerB', soOf(o, shopB).id, 'confirmed').expect(200);
      listen('order.status_changed');
      const r = await cancelOrder('alice', o.id, {
        reason: 'changed my mind',
      }).expect(200);
      expect(r.body.status).toBe('cancelled');
      expect(
        r.body.sellerOrders.every((s: any) => s.status === 'cancelled'),
      ).toBe(true);
      expect([stock(pa.id), stock(pb.id)]).toEqual([10, 10]);
      expect(
        seen['order.status_changed']
          .map((e) => `${e.from}>${e.to}:${e.actor}`)
          .sort(),
      ).toEqual(['confirmed>cancelled:customer', 'pending>cancelled:customer']);
      expect((await cancelOrder('alice', o.id).expect(409)).body.code).toBe(
        'NOT_CANCELLABLE',
      );
      expect([stock(pa.id), stock(pb.id)]).toEqual([10, 10]); // not restored twice
    });

    it('partial: a shipping seller order is NOT cancelled and its stock is NOT restored', async () => {
      const pa = await mkProduct(shopA, { stockQty: 10 });
      const pb = await mkProduct(shopB, { stockQty: 10 });
      const o = await place('alice', [
        [pa, 2],
        [pb, 5],
      ]);
      await advance('sellerA', soOf(o, shopA).id, [
        'confirmed',
        'packing',
        'shipping',
      ]);
      const r = await cancelOrder('alice', o.id).expect(200);
      expect(r.body.status).toBe('processing');
      expect(
        r.body.sellerOrders.find((s: any) => s.sellerId === shopA.id).status,
      ).toBe('shipping');
      expect(
        r.body.sellerOrders.find((s: any) => s.sellerId === shopB.id).status,
      ).toBe('cancelled');
      expect([stock(pa.id), stock(pb.id)]).toEqual([8, 10]);
    });

    it("nothing cancellable -> 409; someone else's / unknown order -> 404", async () => {
      const p = await mkProduct(shopA);
      const o = await place('alice', [[p, 1]]);
      await advance('sellerA', soOf(o, shopA).id, ['confirmed', 'packing']);
      expect((await cancelOrder('alice', o.id).expect(409)).body.code).toBe(
        'NOT_CANCELLABLE',
      );
      await cancelOrder('bob', o.id).expect(404);
      await cancelOrder('alice', UNKNOWN).expect(404);
      await cancelOrder('alice', 'nope').expect(400);
      await http().post(`/api/v1/orders/${o.id}/cancel`).expect(401);
      expect(soRow(soOf(o, shopA).id).status).toBe('packing');
    });

    it('a PAID gateway order that is fully cancelled becomes refunded; a partially cancelled one stays paid', async () => {
      const pa = await mkProduct(shopA, { stockQty: 10 });
      const pb = await mkProduct(shopB, { stockQty: 10 });
      const o = await place('alice', [[pa, 1]], 'mock_gateway');
      await callback(o.id, {
        transactionRef: 'R1',
        amount: o.grandTotal,
        result: 'success',
      }).expect(200);
      listen('payment.updated');
      await cancelOrder('alice', o.id).expect(200);
      expect(payment(o.id).status).toBe('refunded');
      expect(orderRow(o.id).paymentStatus).toBe('refunded');
      expect(seen['payment.updated']).toEqual([
        expect.objectContaining({ status: 'refunded' }),
      ]);

      const o2 = await place(
        'alice',
        [
          [pa, 1],
          [pb, 1],
        ],
        'mock_gateway',
      );
      await callback(o2.id, {
        transactionRef: 'R2',
        amount: o2.grandTotal,
        result: 'success',
      }).expect(200);
      await advance('sellerA', soOf(o2, shopA).id, [
        'confirmed',
        'packing',
        'shipping',
      ]);
      await cancelOrder('alice', o2.id).expect(200); // only shop B's part
      expect(payment(o2.id).status).toBe('paid');
    });
  });

  // ------------------------------------------------------------------ mock payment callback
  describe('mock payment callback', () => {
    const fresh = async (qty = 2) => {
      const p = await mkProduct(shopA, { stockQty: 10 });
      const o = await place('alice', [[p, qty]], 'mock_gateway');
      return {
        p,
        o,
        body: (over: object = {}) => ({
          transactionRef: `TX-${o.id}`,
          amount: o.grandTotal,
          result: 'success',
          ...over,
        }),
      };
    };

    it('bad / missing / tampered signature -> 401 and NOTHING changes', async () => {
      const { o, body } = await fresh();
      const raw = JSON.stringify(body());
      const before = JSON.stringify([payment(o.id), orderRow(o.id)]);
      await callbackRaw(o.id, raw, 'deadbeef').expect(401);
      await callbackRaw(o.id, raw).expect(401);
      await callbackRaw(o.id, raw, signPayload(raw, 'wrong-secret')).expect(
        401,
      );
      const forged = JSON.stringify(body({ amount: o.grandTotal + 1 })); // signed for the original body
      await callbackRaw(o.id, forged, signPayload(raw, secret)).expect(401);
      expect(JSON.stringify([payment(o.id), orderRow(o.id)])).toBe(before);
      expect(payment(o.id).status).toBe('pending');
    });

    it('wrong amount -> 400 AMOUNT_MISMATCH, unchanged', async () => {
      const { o, body } = await fresh();
      const r = await callback(o.id, body({ amount: o.grandTotal - 1 })).expect(
        400,
      );
      expect(r.body).toMatchObject({
        code: 'AMOUNT_MISMATCH',
        details: { expected: o.grandTotal },
      });
      expect(payment(o.id).status).toBe('pending');
    });

    it('validation (after a valid signature): extra field, bad result, unknown order 404, bad uuid 400, COD order 409', async () => {
      const { o, body } = await fresh();
      await callback(o.id, { ...body(), extra: 1 }).expect(400);
      await callback(o.id, body({ result: 'maybe' })).expect(400);
      await callback(o.id, { amount: 1 }).expect(400);
      await callback(UNKNOWN, body()).expect(404);
      await callback('not-a-uuid', body()).expect(400);
      const p = await mkProduct(shopA);
      const cod = await place('alice', [[p, 1]], 'cod');
      expect(
        (
          await callback(cod.id, {
            transactionRef: 'X',
            amount: cod.grandTotal,
            result: 'success',
          }).expect(409)
        ).body.code,
      ).toBe('NOT_A_GATEWAY_PAYMENT');
      expect(payment(o.id).status).toBe('pending');
    });

    it('success -> paid (+ transactionRef, paidAt, event); replay has NO second effect', async () => {
      const { o, body } = await fresh();
      listen('payment.updated');
      const r = await callback(o.id, body()).expect(200);
      expect(r.body).toEqual({
        orderId: o.id,
        paymentStatus: 'paid',
        idempotent: false,
      });
      expect(payment(o.id)).toMatchObject({
        status: 'paid',
        transactionRef: `TX-${o.id}`,
      });
      expect(orderRow(o.id).paymentStatus).toBe('paid');
      const paidAt = payment(o.id).paidAt;
      const audits = table('auditLog').length;

      const again = await callback(o.id, body()).expect(200);
      expect(again.body).toEqual({
        orderId: o.id,
        paymentStatus: 'paid',
        idempotent: true,
      });
      expect(payment(o.id).paidAt).toBe(paidAt);
      expect(seen['payment.updated']).toHaveLength(1);
      expect(table('auditLog')).toHaveLength(audits);

      // a different reference, or the opposite result, after the fact is a conflict, not a silent overwrite
      expect(
        (await callback(o.id, body({ transactionRef: 'OTHER' })).expect(409))
          .body.code,
      ).toBe('PAYMENT_ALREADY_PROCESSED');
      await callback(o.id, body({ result: 'failed' })).expect(409);
      expect(payment(o.id).status).toBe('paid');
    });

    it('failed -> payment failed, all seller orders cancelled, stock restored once (replay does not restore again)', async () => {
      const pa = await mkProduct(shopA, { stockQty: 10 });
      const pb = await mkProduct(shopB, { stockQty: 10 });
      const o = await place(
        'alice',
        [
          [pa, 3],
          [pb, 4],
        ],
        'mock_gateway',
      );
      expect([stock(pa.id), stock(pb.id)]).toEqual([7, 6]);
      listen('order.status_changed');
      const body = {
        transactionRef: 'F1',
        amount: o.grandTotal,
        result: 'failed',
      };
      await callback(o.id, body).expect(200);
      expect(payment(o.id).status).toBe('failed');
      expect(orderRow(o.id).paymentStatus).toBe('failed');
      expect(
        o.sellerOrders.every((s: any) => soRow(s.id).status === 'cancelled'),
      ).toBe(true);
      expect([stock(pa.id), stock(pb.id)]).toEqual([10, 10]);
      expect(seen['order.status_changed']).toHaveLength(2);
      expect(seen['order.status_changed'][0]).toMatchObject({
        actor: 'system',
        reason: 'Payment failed',
      });
      expect((await callback(o.id, body).expect(200)).body.idempotent).toBe(
        true,
      );
      expect([stock(pa.id), stock(pb.id)]).toEqual([10, 10]);
      expect(seen['order.status_changed']).toHaveLength(2);
      const d = (
        await http()
          .get(`/api/v1/orders/${o.id}`)
          .set(bearer(U.alice.token))
          .expect(200)
      ).body;
      expect(d.status).toBe('cancelled');
    });

    it('success for an order the customer already cancelled -> 409 ORDER_CANCELLED, payment stays pending', async () => {
      const { o, body } = await fresh();
      await cancelOrder('alice', o.id).expect(200);
      expect((await callback(o.id, body()).expect(409)).body.code).toBe(
        'ORDER_CANCELLED',
      );
      expect(payment(o.id).status).toBe('pending');
    });

    it('RACE: the same callback delivered twice at once -> both 200, one effect', async () => {
      const { o, body } = await fresh();
      listen('payment.updated');
      fake.txBarrier = 2;
      const [a, b] = await Promise.all([
        callback(o.id, body()),
        callback(o.id, body()),
      ]);
      fake.txBarrier = 0;
      expect([a.status, b.status]).toEqual([200, 200]);
      expect([a.body.idempotent, b.body.idempotent].sort()).toEqual([
        false,
        true,
      ]);
      expect(seen['payment.updated']).toHaveLength(1);
    });
  });
});
