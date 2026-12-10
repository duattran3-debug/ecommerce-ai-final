/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import { io, Socket } from 'socket.io-client';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AuthService } from '../src/modules/auth/auth.service';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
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
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('Notifications + realtime (e2e, in-memory DB, real Socket.IO)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  let events: EventEmitter2;
  let url: string;
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  const U: Record<string, { token: string; id: string; address?: string }> = {};
  let shopA: any, shopB: any, pA: any, pB: any;
  const sockets: Socket[] = [];

  const connect = (token?: string): Socket => {
    const s = io(`${url}/realtime`, {
      auth: token === undefined ? {} : { token },
      transports: ['websocket'],
      reconnection: false,
    });
    sockets.push(s);
    return s;
  };
  const connected = (s: Socket) =>
    new Promise<void>((res, rej) => {
      s.once('connect', () => res());
      s.once('connect_error', (e) => rej(e));
    });
  /** records every payload of `event` received by the socket */
  const record = (s: Socket, ...names: string[]) => {
    const got: Record<string, any[]> = {};
    for (const n of names) {
      got[n] = [];
      s.on(n, (p) => got[n].push(p));
    }
    return got;
  };
  const waitFor = async (fn: () => boolean, ms = 3000) => {
    const end = Date.now() + ms;
    while (!fn()) {
      if (Date.now() > end) throw new Error('timeout waiting for condition');
      await sleep(10);
    }
  };
  const notesOf = (user: string) =>
    fake.tables.notification.filter((n: any) => n.userId === U[user].id);
  const place = async (user: string, items: [any, number][]) => {
    await http().delete('/api/v1/cart').set(bearer(U[user].token)).expect(200);
    for (const [p, quantity] of items)
      await http()
        .post('/api/v1/cart/items')
        .set(bearer(U[user].token))
        .send({ productId: p.id, quantity })
        .expect(201);
    return (
      await http()
        .post('/api/v1/orders')
        .set(bearer(U[user].token))
        .send({ addressId: U[user].address, paymentMethod: 'cod' })
        .expect(201)
    ).body;
  };
  const patch = (who: string, soId: string, status: string) =>
    http()
      .patch(`/api/v1/seller/orders/${soId}/status`)
      .set(bearer(U[who].token))
      .send({ status });

  beforeAll(async () => {
    Object.assign(process.env, ENV);
    fake = createFakePrisma();
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(fake)
      .compile();
    app = mod.createNestApplication({ rawBody: true });
    configureApp(app, ENV.CORS_ORIGIN);
    await app.listen(0);
    url = `http://127.0.0.1:${(app.getHttpServer().address() as any).port}`;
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
    await mk('admin', 'admin');
    const sa = await mk('sellerA', 'seller');
    const sb = await mk('sellerB', 'seller');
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
    pA = await fake.product.create({
      data: {
        sellerId: shopA.id,
        categoryId: UNKNOWN,
        name: 'PA',
        slug: 'pa',
        price: 100000,
        stockQty: 100,
        status: 'active',
      },
    });
    pB = await fake.product.create({
      data: {
        sellerId: shopB.id,
        categoryId: UNKNOWN,
        name: 'PB',
        slug: 'pb',
        price: 100000,
        stockQty: 100,
        status: 'active',
      },
    });
  });
  afterAll(async () => {
    sockets.forEach((s) => s.close());
    await app.close();
  });
  afterEach(() => {
    sockets.splice(0).forEach((s) => s.close());
  });

  // ------------------------------------------------------------------ handshake security
  describe('handshake', () => {
    it('rejects: no token, garbage token, refresh token, token signed with another secret', async () => {
      const refresh = (
        await http()
          .post('/api/v1/auth/login')
          .send({ email: 'alice@x.test', password: 'MatKhau123' })
          .expect(200)
      ).body.refreshToken;
      const forged = require('jsonwebtoken').sign(
        { sub: U.alice.id, typ: 'access', role: 'admin' },
        'not-the-secret',
      );
      for (const t of [undefined, '', 'garbage', refresh, forged]) {
        const s = connect(t);
        await expect(connected(s)).rejects.toThrow('unauthorized');
        expect(s.connected).toBe(false);
      }
    });

    it('accepts a valid access token', async () => {
      const s = connect(U.alice.token);
      await connected(s);
      expect(s.connected).toBe(true);
    });

    it("a client cannot pick its own room: no message makes it receive another user's events", async () => {
      const mallory = connect(U.bob.token);
      await connected(mallory);
      const got = record(mallory, 'order.status_changed', 'notification');
      for (const room of [`user:${U.alice.id}`, `shop:${shopA.id}`]) {
        mallory.emit('join', room);
        mallory.emit('subscribe', { room });
        mallory.emit('joinRoom', room);
      }
      await sleep(100);
      const o = await place('alice', [[pA, 1]]);
      await patch('sellerA', o.sellerOrders[0].id, 'confirmed').expect(200);
      await waitFor(() => notesOf('alice').length >= 1);
      await sleep(200);
      expect(got['order.status_changed']).toHaveLength(0);
      expect(got['notification']).toHaveLength(0);
    });
  });

  // ------------------------------------------------------------------ routing
  describe('who receives what', () => {
    it('order.status_changed reaches customer A (all his sockets) and NOT customer B nor the sellers', async () => {
      const a1 = connect(U.alice.token),
        a2 = connect(U.alice.token),
        b = connect(U.bob.token),
        s = connect(U.sellerA.token);
      await Promise.all([
        connected(a1),
        connected(a2),
        connected(b),
        connected(s),
      ]);
      const ga1 = record(a1, 'order.status_changed', 'notification');
      const ga2 = record(a2, 'order.status_changed');
      const gb = record(
        b,
        'order.status_changed',
        'notification',
        'payment.updated',
      );
      const gs = record(s, 'order.status_changed', 'notification');

      const o = await place('alice', [[pA, 2]]);
      await patch('sellerA', o.sellerOrders[0].id, 'confirmed').expect(200);

      await waitFor(
        () =>
          ga1['order.status_changed'].length === 1 &&
          ga2['order.status_changed'].length === 1,
      );
      expect(ga1['order.status_changed'][0]).toMatchObject({
        orderId: o.id,
        sellerOrderId: o.sellerOrders[0].id,
        status: 'confirmed',
        orderStatus: 'processing',
      });
      expect(ga1['order.status_changed'][0].message).toContain('đã xác nhận');
      expect(ga1['notification'].at(-1)).toMatchObject({
        type: 'order.status_changed',
        isRead: false,
      });
      await sleep(200);
      expect(gb['order.status_changed']).toHaveLength(0);
      expect(gb['notification']).toHaveLength(0);
      expect(gb['payment.updated']).toHaveLength(0);
      expect(gs['order.status_changed']).toHaveLength(0);
    });

    it("order.created reaches ONLY the shops in the order: seller B does not receive shop A's order", async () => {
      const sa = connect(U.sellerA.token),
        sb = connect(U.sellerB.token),
        a = connect(U.alice.token);
      await Promise.all([connected(sa), connected(sb), connected(a)]);
      const gsa = record(sa, 'order.created', 'notification');
      const gsb = record(sb, 'order.created', 'notification');
      const ga = record(a, 'order.created');

      const o = await place('alice', [[pA, 1]]); // shop A only
      await waitFor(() => gsa['order.created'].length === 1);
      expect(gsa['order.created'][0]).toMatchObject({
        orderId: o.id,
        sellerOrderId: o.sellerOrders[0].id,
      });
      expect(gsa['order.created'][0].message).toContain('đơn hàng mới');
      await sleep(200);
      expect(gsb['order.created']).toHaveLength(0);
      expect(gsb['notification']).toHaveLength(0);
      expect(ga['order.created']).toHaveLength(0); // the customer is not a shop
      expect(JSON.stringify(gsa['order.created'][0])).not.toMatch(
        /Le Loi|0900000000|alice/,
      ); // nothing sensitive (9.2)

      const o2 = await place('alice', [
        [pA, 1],
        [pB, 1],
      ]); // both shops
      await waitFor(
        () =>
          gsb['order.created'].length === 1 &&
          gsa['order.created'].length === 2,
      );
      expect(gsb['order.created'][0].orderId).toBe(o2.id);
    });

    it('payment.updated reaches the customer only', async () => {
      const a = connect(U.alice.token),
        b = connect(U.bob.token);
      await Promise.all([connected(a), connected(b)]);
      const ga = record(a, 'payment.updated'),
        gb = record(b, 'payment.updated');
      const o = await place('alice', [[pA, 1]]);
      for (const to of ['confirmed', 'packing', 'shipping', 'delivered'])
        await patch('sellerA', o.sellerOrders[0].id, to).expect(200); // COD -> paid
      await waitFor(() => ga['payment.updated'].length === 1);
      expect(ga['payment.updated'][0]).toMatchObject({
        orderId: o.id,
        status: 'paid',
      });
      await sleep(150);
      expect(gb['payment.updated']).toHaveLength(0);
    });

    it("cart.updated_by_ai is forwarded to the user's room only (not stored)", async () => {
      const a = connect(U.alice.token),
        b = connect(U.bob.token);
      await Promise.all([connected(a), connected(b)]);
      const ga = record(a, 'cart.updated_by_ai'),
        gb = record(b, 'cart.updated_by_ai');
      const before = notesOf('alice').length;
      events.emit('cart.updated_by_ai', {
        userId: U.alice.id,
        action: 'add',
        productId: pA.id,
        itemId: 'i1',
        quantity: 2,
      });
      await waitFor(() => ga['cart.updated_by_ai'].length === 1);
      expect(ga['cart.updated_by_ai'][0]).toEqual({
        action: 'add',
        productId: pA.id,
        itemId: 'i1',
        quantity: 2,
      });
      await sleep(150);
      expect(gb['cart.updated_by_ai']).toHaveLength(0);
      expect(notesOf('alice')).toHaveLength(before);
    });
  });

  // ------------------------------------------------------------------ persistence
  describe('persistence first', () => {
    it('with NO socket connected the notification is still saved and visible through the API', async () => {
      const o = await place('bob', [[pA, 1]]);
      await patch('sellerA', o.sellerOrders[0].id, 'confirmed').expect(200);
      await waitFor(() =>
        notesOf('bob').some((n: any) => n.type === 'order.status_changed'),
      );
      const res = await http()
        .get('/api/v1/notifications')
        .set(bearer(U.bob.token))
        .expect(200);
      expect(res.body.data[0]).toMatchObject({
        type: 'order.status_changed',
        isRead: false,
        payload: { orderId: o.id, status: 'confirmed' },
      });
      expect(res.body.data[0].body).toContain('đã xác nhận');
      expect(res.body.data[0].userId).toBeUndefined();
    });

    it('if the socket push throws, the notification is saved and the order flow is unaffected', async () => {
      const gw: any = (app.get(NotificationsService) as any).realtime;
      const spy = jest.spyOn(gw, 'emitToUser').mockImplementation(() => {
        throw new Error('socket down');
      });
      const o = await place('bob', [[pA, 1]]);
      await patch('sellerA', o.sellerOrders[0].id, 'confirmed').expect(200);
      await waitFor(() =>
        notesOf('bob').some(
          (n: any) =>
            n.payload?.orderId === o.id && n.type === 'order.status_changed',
        ),
      );
      spy.mockRestore();
    });

    it('if saving fails, nothing throws into the order flow', async () => {
      const spy = jest
        .spyOn(fake.notification, 'create')
        .mockRejectedValue(new Error('db down'));
      const o = await place('bob', [[pA, 1]]); // order.created -> listener -> notify fails
      expect(o.id).toBeDefined();
      await sleep(100);
      spy.mockRestore();
    });
  });

  // ------------------------------------------------------------------ REST
  describe('GET/PATCH /notifications', () => {
    it('401 anonymous; own only; unreadOnly; unread-count; pagination', async () => {
      await http().get('/api/v1/notifications').expect(401);
      const mine = (
        await http()
          .get('/api/v1/notifications?limit=2')
          .set(bearer(U.alice.token))
          .expect(200)
      ).body;
      expect(mine.meta).toMatchObject({ page: 1, limit: 2 });
      expect(mine.data.length).toBe(2);
      const all = (
        await http()
          .get('/api/v1/notifications?limit=100')
          .set(bearer(U.alice.token))
          .expect(200)
      ).body;
      expect(
        all.data.every(
          (n: any) =>
            fake.tables.notification.find((x: any) => x.id === n.id).userId ===
            U.alice.id,
        ),
      ).toBe(true);
      expect(all.meta.total).toBe(notesOf('alice').length);
      const { count } = (
        await http()
          .get('/api/v1/notifications/unread-count')
          .set(bearer(U.alice.token))
          .expect(200)
      ).body;
      expect(count).toBe(notesOf('alice').filter((n: any) => !n.isRead).length);
      await http()
        .get('/api/v1/notifications?unreadOnly=maybe')
        .set(bearer(U.alice.token))
        .expect(400);
    });

    it("mark one as read; someone else's id is 404 and stays unread; unknown 404; bad uuid 400", async () => {
      const target = notesOf('alice').find((n: any) => !n.isRead);
      await http()
        .patch(`/api/v1/notifications/${target.id}/read`)
        .set(bearer(U.bob.token))
        .expect(404);
      expect(target.isRead).toBe(false);
      await http()
        .patch(`/api/v1/notifications/${UNKNOWN}/read`)
        .set(bearer(U.alice.token))
        .expect(404);
      await http()
        .patch('/api/v1/notifications/nope/read')
        .set(bearer(U.alice.token))
        .expect(400);
      const unreadBefore = (
        await http()
          .get('/api/v1/notifications/unread-count')
          .set(bearer(U.alice.token))
      ).body.count;
      const r = await http()
        .patch(`/api/v1/notifications/${target.id}/read`)
        .set(bearer(U.alice.token))
        .expect(200);
      expect(r.body).toMatchObject({ id: target.id, isRead: true });
      await http()
        .patch(`/api/v1/notifications/${target.id}/read`)
        .set(bearer(U.alice.token))
        .expect(200); // idempotent
      expect(
        (
          await http()
            .get('/api/v1/notifications/unread-count')
            .set(bearer(U.alice.token))
        ).body.count,
      ).toBe(unreadBefore - 1);
      const unreadOnly = (
        await http()
          .get('/api/v1/notifications?unreadOnly=true&limit=100')
          .set(bearer(U.alice.token))
          .expect(200)
      ).body;
      expect(unreadOnly.data.every((n: any) => !n.isRead)).toBe(true);
      expect(
        unreadOnly.data.find((n: any) => n.id === target.id),
      ).toBeUndefined();
    });

    it('read-all touches only my notifications', async () => {
      const bobUnread = notesOf('bob').filter((n: any) => !n.isRead).length;
      expect(bobUnread).toBeGreaterThan(0);
      const r = await http()
        .patch('/api/v1/notifications/read-all')
        .set(bearer(U.alice.token))
        .expect(200);
      expect(r.body.updated).toBeGreaterThan(0);
      expect(notesOf('alice').every((n: any) => n.isRead)).toBe(true);
      expect(notesOf('bob').filter((n: any) => !n.isRead)).toHaveLength(
        bobUnread,
      );
      expect(
        (
          await http()
            .get('/api/v1/notifications/unread-count')
            .set(bearer(U.alice.token))
        ).body.count,
      ).toBe(0);
    });

    it('a seller reads their own notifications (order.created)', async () => {
      const res = await http()
        .get('/api/v1/notifications?limit=100')
        .set(bearer(U.sellerA.token))
        .expect(200);
      expect(res.body.data.some((n: any) => n.type === 'order.created')).toBe(
        true,
      );
      expect(
        res.body.data.every(
          (n: any) =>
            fake.tables.notification.find((x: any) => x.id === n.id).userId ===
            U.sellerA.id,
        ),
      ).toBe(true);
    });
  });

  // ------------------------------------------------------------------ audit read API
  describe('GET /admin/audit-logs', () => {
    it('admin only', async () => {
      await http().get('/api/v1/admin/audit-logs').expect(401);
      await http()
        .get('/api/v1/admin/audit-logs')
        .set(bearer(U.alice.token))
        .expect(403);
      await http()
        .get('/api/v1/admin/audit-logs')
        .set(bearer(U.sellerA.token))
        .expect(403);
    });

    it('lists newest first with filters (actorType, entity, date range) and pagination', async () => {
      const t0 = new Date(Date.now() - 1000);
      const audit = fake.tables.auditLog;
      audit.push(
        {
          id: 'a1',
          actorId: U.alice.id,
          actorType: 'ai',
          action: 'cart.item_added',
          entity: 'cart_item',
          entityId: 'x',
          detail: { q: 1 },
          createdAt: new Date('2026-01-10T10:00:00Z'),
        },
        {
          id: 'a2',
          actorId: U.alice.id,
          actorType: 'ai',
          action: 'cart.cleared',
          entity: 'cart',
          entityId: 'y',
          detail: null,
          createdAt: new Date('2026-01-20T10:00:00Z'),
        },
      );
      const get = (qs: string) =>
        http().get(`/api/v1/admin/audit-logs?${qs}`).set(bearer(U.admin.token));
      const all = (await get('limit=100').expect(200)).body;
      expect(all.meta.total).toBe(audit.length);
      const dates = all.data.map((r: any) => new Date(r.createdAt).getTime());
      expect([...dates].sort((a, b) => b - a)).toEqual(dates);
      expect(all.data[0]).toEqual(
        expect.objectContaining({
          id: expect.any(String),
          actorType: expect.any(String),
          action: expect.any(String),
          entity: expect.any(String),
        }),
      );
      expect(
        (await get('actorType=ai&limit=100').expect(200)).body.data.every(
          (r: any) => r.actorType === 'ai',
        ),
      ).toBe(true);
      expect(
        (
          await get('entity=seller_order&limit=100').expect(200)
        ).body.data.every((r: any) => r.entity === 'seller_order'),
      ).toBe(true);
      const range = (
        await get('from=2026-01-15&to=2026-01-31&limit=100').expect(200)
      ).body;
      expect(range.data.map((r: any) => r.id)).toEqual(['a2']);
      const onlyFrom = (
        await get(`from=${t0.toISOString()}&limit=100`).expect(200)
      ).body;
      expect(onlyFrom.data.find((r: any) => r.id === 'a1')).toBeUndefined();
      const paged = (await get('limit=2&page=2').expect(200)).body;
      expect(paged.meta).toMatchObject({
        page: 2,
        limit: 2,
        total: audit.length,
      });
      expect(paged.data).toHaveLength(
        Math.min(2, Math.max(0, audit.length - 2)),
      );
    });

    it('validation: bad actorType / date, from after to -> 400', async () => {
      const get = (qs: string) =>
        http().get(`/api/v1/admin/audit-logs?${qs}`).set(bearer(U.admin.token));
      await get('actorType=robot').expect(400);
      await get('from=yesterday').expect(400);
      const r = await get('from=2026-02-01&to=2026-01-01').expect(400);
      expect(r.body.code).toBe('INVALID_DATE_RANGE');
      await get('hack=1').expect(400);
    });
  });
});
