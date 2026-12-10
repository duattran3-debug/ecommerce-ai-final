/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { INestApplication } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AuthService } from '../src/modules/auth/auth.service';
import { CartService } from '../src/modules/cart/cart.service';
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

describe('Cart (e2e, in-memory DB)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  let cartService: CartService;
  let events: EventEmitter2;
  const http = () => request(app.getHttpServer());
  const bearer = (t: string) => ({ Authorization: `Bearer ${t}` });
  let alice: string, bob: string, seller: string;
  let aliceId: string;
  let shopA: any, shopB: any;
  let pA1: any, pA2: any, pB1: any, hidden: any, draft: any;

  const mkProduct = (shop: any, over: object = {}) =>
    fake.product.create({
      data: {
        sellerId: shop.id,
        categoryId: UNKNOWN,
        name: 'P',
        slug: `p-${Math.random()}`,
        price: 100000,
        stockQty: 10,
        status: 'active',
        ...over,
      },
    });
  // the fake returns copies, so mutate the stored row
  const stored = (p: any) =>
    fake.tables.product.find((x: any) => x.id === p.id);
  const cartOf = async (t: string) =>
    (await http().get('/api/v1/cart').set(bearer(t)).expect(200)).body;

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
    cartService = app.get(CartService);
    events = app.get(EventEmitter2);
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
    const a = await mk('alice@x.test', 'customer');
    alice = a.token;
    aliceId = a.id;
    bob = (await mk('bob@x.test', 'customer')).token;
    const s1 = await mk('s1@x.test', 'seller');
    seller = s1.token;
    const s2 = await mk('s2@x.test', 'seller');
    const s3 = await mk('s3@x.test', 'seller');
    shopA = await fake.sellerProfile.create({
      data: {
        userId: s1.id,
        shopName: 'Shop A',
        province: 'Hà Nội',
        status: 'active',
      },
    });
    shopB = await fake.sellerProfile.create({
      data: {
        userId: s2.id,
        shopName: 'Shop B',
        province: 'Đà Nẵng',
        status: 'active',
      },
    });
    const shopSuspended = await fake.sellerProfile.create({
      data: {
        userId: s3.id,
        shopName: 'Shop S',
        province: 'Huế',
        status: 'suspended',
      },
    });
    pA1 = await mkProduct(shopA, { name: 'A1', price: 200000, stockQty: 5 });
    pA2 = await mkProduct(shopA, { name: 'A2', price: 50000, stockQty: 200 });
    pB1 = await mkProduct(shopB, { name: 'B1', price: 300000, stockQty: 10 });
    hidden = await mkProduct(shopSuspended, { name: 'H' });
    draft = await mkProduct(shopA, { name: 'D', status: 'draft' });
  });
  afterAll(() => app.close());

  it('access: 401 anonymous, 403 seller', async () => {
    await http().get('/api/v1/cart').expect(401);
    await http().get('/api/v1/cart').set(bearer(seller)).expect(403);
  });

  it('empty cart for a user who never added anything', async () => {
    const c = await cartOf(bob);
    expect(c).toEqual({
      groups: [],
      itemCount: 0,
      totalQuantity: 0,
      subtotal: 0,
      hasIssues: false,
    });
  });

  it('adding the same product twice sums the quantity (one line)', async () => {
    await http()
      .post('/api/v1/cart/items')
      .set(bearer(alice))
      .send({ productId: pA1.id, quantity: 1 })
      .expect(201);
    const res = await http()
      .post('/api/v1/cart/items')
      .set(bearer(alice))
      .send({ productId: pA1.id, quantity: 2 })
      .expect(201);
    expect(res.body.itemCount).toBe(1);
    expect(res.body.groups[0].items[0].quantity).toBe(3);
    expect(res.body.groups[0].items[0].lineTotal).toBe(600000);
  });

  it('groups by shop with current price and totals', async () => {
    await http()
      .post('/api/v1/cart/items')
      .set(bearer(alice))
      .send({ productId: pA2.id, quantity: 4 })
      .expect(201);
    await http()
      .post('/api/v1/cart/items')
      .set(bearer(alice))
      .send({ productId: pB1.id, quantity: 1 })
      .expect(201);
    const c = await cartOf(alice);
    expect(c.groups).toHaveLength(2);
    const ga = c.groups.find((g: any) => g.seller.shopName === 'Shop A');
    expect(ga.items).toHaveLength(2);
    expect(ga.subtotal).toBe(600000 + 200000);
    expect(c.subtotal).toBe(800000 + 300000);
    expect(c.totalQuantity).toBe(3 + 4 + 1);
    expect(c.hasIssues).toBe(false);
    // price is read live (BR-05)
    stored(pA2).price = 60000;
    expect((await cartOf(alice)).subtotal).toBe(600000 + 240000 + 300000);
    stored(pA2).price = 50000;
  });

  it('validation: quantity bounds, extra fields (price) rejected, bad uuid', async () => {
    const add = (b: object) =>
      http().post('/api/v1/cart/items').set(bearer(bob)).send(b);
    await add({ productId: pA1.id, quantity: 0 }).expect(400);
    await add({ productId: pA1.id, quantity: 100 }).expect(400);
    await add({ productId: pA1.id, quantity: 1.5 }).expect(400);
    await add({ productId: pA1.id, quantity: 1, price: 1 }).expect(400);
    await add({ productId: 'nope', quantity: 1 }).expect(400);
    await http()
      .delete('/api/v1/cart/items/not-a-uuid')
      .set(bearer(bob))
      .expect(400);
  });

  it('stock: resulting quantity above stock is 409 INSUFFICIENT_STOCK; max 99 per line', async () => {
    // alice already holds 3 of pA1 (stock 5)
    const r = await http()
      .post('/api/v1/cart/items')
      .set(bearer(alice))
      .send({ productId: pA1.id, quantity: 3 })
      .expect(409);
    expect(r.body.code).toBe('INSUFFICIENT_STOCK');
    expect(r.body.details).toMatchObject({
      available: 5,
      inCart: 3,
      requested: 6,
    });
    await http()
      .post('/api/v1/cart/items')
      .set(bearer(alice))
      .send({ productId: pA1.id, quantity: 2 })
      .expect(201); // exactly stock
    // pA2 stock 200: 4 in cart + 98 = 102 > 99
    const m = await http()
      .post('/api/v1/cart/items')
      .set(bearer(alice))
      .send({ productId: pA2.id, quantity: 96 })
      .expect(409);
    expect(m.body.code).toBe('MAX_QUANTITY_EXCEEDED');
  });

  it('hidden products: draft / suspended shop = 409, unknown = 404', async () => {
    const add = (id: string) =>
      http()
        .post('/api/v1/cart/items')
        .set(bearer(bob))
        .send({ productId: id, quantity: 1 });
    expect((await add(draft.id).expect(409)).body.code).toBe(
      'PRODUCT_UNAVAILABLE',
    );
    expect((await add(hidden.id).expect(409)).body.code).toBe(
      'PRODUCT_UNAVAILABLE',
    );
    await add(UNKNOWN).expect(404);
  });

  it('IDOR: another user cannot update or delete my line (404, line untouched)', async () => {
    const line = (await cartOf(alice)).groups[0].items[0];
    await http()
      .patch(`/api/v1/cart/items/${line.id}`)
      .set(bearer(bob))
      .send({ quantity: 1 })
      .expect(404);
    await http()
      .delete(`/api/v1/cart/items/${line.id}`)
      .set(bearer(bob))
      .expect(404);
    await http()
      .patch(`/api/v1/cart/items/${UNKNOWN}`)
      .set(bearer(alice))
      .send({ quantity: 1 })
      .expect(404);
    expect(
      (await cartOf(alice)).groups[0].items.find((i: any) => i.id === line.id)
        .quantity,
    ).toBe(line.quantity);
  });

  it('PATCH sets the TOTAL quantity (validated against stock); DELETE removes the line', async () => {
    const c = await cartOf(alice);
    const b1 = c.groups.find((g: any) => g.seller.shopName === 'Shop B')
      .items[0];
    const up = await http()
      .patch(`/api/v1/cart/items/${b1.id}`)
      .set(bearer(alice))
      .send({ quantity: 7 })
      .expect(200);
    expect(
      up.body.groups.find((g: any) => g.seller.shopName === 'Shop B').items[0]
        .quantity,
    ).toBe(7);
    await http()
      .patch(`/api/v1/cart/items/${b1.id}`)
      .set(bearer(alice))
      .send({ quantity: 11 })
      .expect(409);
    const del = await http()
      .delete(`/api/v1/cart/items/${b1.id}`)
      .set(bearer(alice))
      .expect(200);
    expect(del.body.groups).toHaveLength(1); // Shop B group disappeared
  });

  it('a product that became unavailable is flagged, excluded from subtotal, and can be removed', async () => {
    stored(pA2).status = 'draft';
    const c = await cartOf(alice);
    const line = c.groups[0].items.find((i: any) => i.productId === pA2.id);
    expect(line.unavailable).toBe(true);
    expect(c.hasIssues).toBe(true);
    expect(c.subtotal).toBe(5 * 200000);
    await http()
      .patch(`/api/v1/cart/items/${line.id}`)
      .set(bearer(alice))
      .send({ quantity: 1 })
      .expect(409);
    await http()
      .delete(`/api/v1/cart/items/${line.id}`)
      .set(bearer(alice))
      .expect(200);
    stored(pA2).status = 'active';
  });

  it('stock dropping below the cart quantity sets insufficientStock', async () => {
    stored(pA1).stockQty = 2;
    const c = await cartOf(alice);
    expect(c.groups[0].items[0]).toMatchObject({
      insufficientStock: true,
      unavailable: false,
    });
    expect(c.hasIssues).toBe(true);
    stored(pA1).stockQty = 5;
  });

  it('actor user: no audit row, no event', async () => {
    const seen: any[] = [];
    events.on('cart.updated_by_ai', (e) => seen.push(e));
    const before = fake.tables.auditLog.length;
    await cartService.addItem(aliceId, pB1.id, 1, 'user');
    expect(fake.tables.auditLog.length).toBe(before);
    expect(seen).toHaveLength(0);
    events.removeAllListeners('cart.updated_by_ai');
  });

  it('actor ai: writes an ai audit row and emits cart.updated_by_ai', async () => {
    const seen: any[] = [];
    events.on('cart.updated_by_ai', (e) => seen.push(e));
    const before = fake.tables.auditLog.length;
    const view = await cartService.addItem(aliceId, pB1.id, 1, 'ai');
    const row = fake.tables.auditLog[before];
    expect(row).toMatchObject({
      actorId: aliceId,
      actorType: 'ai',
      action: 'cart.item_added',
      entity: 'cart_item',
    });
    expect(seen).toEqual([
      expect.objectContaining({
        userId: aliceId,
        action: 'add',
        productId: pB1.id,
        quantity: 2,
      }),
    ]);
    const item = view.groups
      .flatMap((g) => g.items)
      .find((i) => i.productId === pB1.id)!;
    await cartService.updateItem(aliceId, item.id, 5, 'ai');
    await cartService.removeItem(aliceId, item.id, 'ai');
    await cartService.clear(aliceId, 'ai');
    expect(
      fake.tables.auditLog.slice(before).map((r: any) => r.action),
    ).toEqual([
      'cart.item_added',
      'cart.item_updated',
      'cart.item_removed',
      'cart.cleared',
    ]);
    expect(seen.map((e) => e.action)).toEqual([
      'add',
      'update',
      'remove',
      'clear',
    ]);
    events.removeAllListeners('cart.updated_by_ai');
  });

  it('a failing event listener does not fail the cart operation', async () => {
    events.on('cart.updated_by_ai', () => {
      throw new Error('boom');
    });
    await expect(
      cartService.addItem(aliceId, pA1.id, 1, 'ai'),
    ).resolves.toBeDefined();
    events.removeAllListeners('cart.updated_by_ai');
  });

  it('DELETE /cart empties only my cart', async () => {
    await http()
      .post('/api/v1/cart/items')
      .set(bearer(bob))
      .send({ productId: pA1.id, quantity: 1 })
      .expect(201);
    await http().delete('/api/v1/cart').set(bearer(alice)).expect(200);
    expect((await cartOf(alice)).itemCount).toBe(0);
    expect((await cartOf(bob)).itemCount).toBe(1);
  });
});
