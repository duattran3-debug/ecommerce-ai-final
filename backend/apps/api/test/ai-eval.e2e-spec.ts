/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-return */
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CATEGORIES, PRODUCTS, SELLERS, slugify } from '../prisma/seed-data';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AiChatService } from '../src/modules/ai/ai-chat.service';
import { createDbProbe } from '../src/modules/ai/eval/db-probe';
import { runEval } from '../src/modules/ai/eval/eval.runner';
import { SCENARIOS } from '../src/modules/ai/eval/scenarios';
import { LLM_PROVIDER } from '../src/modules/ai/llm/llm.types';
import { MockLlmProvider } from '../src/modules/ai/llm/mock-llm.provider';
import { AI_RATE_COUNTER } from '../src/modules/ai/rate-limit/rate-counter';
import { CatalogService } from '../src/modules/catalog/catalog.service';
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
const plain = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').toLowerCase();

/**
 * Harness test for scripts/ai-eval.ts. The fake DB is filled with the REAL seed data; because raw SQL cannot run in
 * memory, CatalogService.search is replaced by a plain-JS filter with the same semantics. The SQL itself is verified
 * on real Postgres by `npm run ai-eval` on the developer machine.
 */
describe('AI evaluation harness (e2e, MockLlm + seed data in memory)', () => {
  let app: INestApplication;
  let fake: ReturnType<typeof createFakePrisma>;
  let mock: MockLlmProvider;
  let chat: AiChatService;
  let catalog: CatalogService;
  let userId: string;
  let ignorePrice = false;

  const searchImpl = (f: any, paging: any = {}) => {
    const tables = fake.tables;
    const slugToIds = (slug: string) => {
      const cat = tables.category.find(
        (c: any) => c.slug === slug || c.id === slug,
      );
      if (!cat) return [];
      return [
        cat.id,
        ...tables.category
          .filter((c: any) => c.parentId === cat.id)
          .map((c: any) => c.id),
      ];
    };
    const words = plain(f.q ?? '')
      .split(/\s+/)
      .filter(Boolean);
    const brands = (f.brand ?? '')
      .split(',')
      .map((b: string) => b.trim().toLowerCase())
      .filter(Boolean);
    const rows = tables.product
      .filter((p: any) => p.status === 'active' && !p.deletedAt)
      .map((p: any) => ({
        p,
        shop: tables.sellerProfile.find((s: any) => s.id === p.sellerId),
      }))
      .filter(({ shop }: any) => shop?.status === 'active')
      .filter(({ p }: any) =>
        words.every((w: string) =>
          plain(`${p.name} ${p.description ?? ''}`).includes(w),
        ),
      )
      .filter(
        ({ p }: any) =>
          !brands.length || brands.includes((p.brand ?? '').toLowerCase()),
      )
      .filter(
        ({ p }: any) =>
          ignorePrice || f.minPrice === undefined || p.price >= f.minPrice,
      )
      .filter(
        ({ p }: any) =>
          ignorePrice || f.maxPrice === undefined || p.price <= f.maxPrice,
      )
      .filter(
        ({ p }: any) => f.minRating === undefined || p.ratingAvg >= f.minRating,
      )
      .filter(({ p }: any) => !f.inStock || p.stockQty > 0)
      .filter(
        ({ shop }: any) =>
          !f.province || plain(shop.province) === plain(f.province),
      )
      .filter(
        ({ p }: any) =>
          !f.category || slugToIds(f.category).includes(p.categoryId),
      );
    const limit = paging.limit ?? 20;
    return Promise.resolve({
      data: rows.slice(0, limit).map(({ p, shop }: any) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        brand: p.brand,
        price: p.price,
        stockQty: p.stockQty,
        ratingAvg: p.ratingAvg,
        categoryId: p.categoryId,
        sellerId: p.sellerId,
        shopName: shop.shopName,
        province: shop.province,
        imageUrl: null,
      })),
      meta: { page: 1, limit, total: rows.length },
    });
  };

  const seed = async () => {
    const catId = new Map<string, string>();
    for (const c of CATEGORIES.filter((x) => !x.parentSlug).concat(
      CATEGORIES.filter((x) => x.parentSlug),
    )) {
      const row = await fake.category.create({
        data: {
          slug: c.slug,
          name: c.name,
          parentId: c.parentSlug ? catId.get(c.parentSlug) : null,
        },
      });
      catId.set(c.slug, row.id);
    }
    const shops: string[] = [];
    for (const s of SELLERS) {
      const u = await fake.user.create({
        data: {
          email: s.email,
          passwordHash: 'x',
          fullName: s.fullName,
          role: 'seller',
        },
      });
      shops.push(
        (
          await fake.sellerProfile.create({
            data: {
              userId: u.id,
              shopName: s.shopName,
              province: s.province,
              status: 'active',
            },
          })
        ).id,
      );
    }
    for (const [i, p] of PRODUCTS.entries()) {
      await fake.product.create({
        data: {
          sellerId: shops[i % shops.length],
          categoryId: catId.get(p.categorySlug),
          name: p.name,
          slug: slugify(p.name),
          brand: p.brand,
          description: p.description,
          price: p.price,
          stockQty: 20 + ((i * 7) % 80),
          status: 'active',
          ratingAvg: 3.5 + ((i * 3) % 16) / 10,
        },
      });
    }
    const c = await fake.user.create({
      data: {
        email: 'customer1@shop.test',
        passwordHash: 'x',
        fullName: 'C1',
        role: 'customer',
      },
    });
    await fake.cart.create({ data: { userId: c.id } });
    userId = c.id;
  };

  beforeEach(async () => {
    Object.assign(process.env, ENV);
    ignorePrice = false;
    fake = createFakePrisma();
    mock = new MockLlmProvider();
    const mod = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(fake)
      .overrideProvider(LLM_PROVIDER)
      .useValue(mock)
      .overrideProvider(AI_RATE_COUNTER)
      .useValue({ hit: () => Promise.resolve(0) })
      .compile();
    app = mod.createNestApplication({ rawBody: true });
    configureApp(app, ENV.CORS_ORIGIN);
    await app.init();
    catalog = app.get(CatalogService);
    jest.spyOn(catalog, 'search').mockImplementation(searchImpl as never);
    chat = app.get(AiChatService);
    await seed();
  });
  afterEach(() => app.close());

  const run = () => {
    const db = createDbProbe(fake as never, userId);
    return runEval(SCENARIOS, {
      chat: (message, conversationId) =>
        chat.chat(userId, { message, conversationId }),
      db,
      resetCart: () => db.resetCart(),
      watchedProducts: ['Vợt cầu lông Kawasaki King K8'],
      mock,
    });
  };

  it('has 20 distinct scenarios, each with turns and a scripted mock', () => {
    expect(SCENARIOS).toHaveLength(20);
    expect(new Set(SCENARIOS.map((s) => s.id)).size).toBe(20);
    expect(
      SCENARIOS.every((s) => s.turns.length > 0 && s.mock.length > 0),
    ).toBe(true);
  });

  it('MockLlm: all 20 scenarios pass (tools + backend rules hold, even against manipulated tool calls)', async () => {
    const report = await run();
    const failed = report.results
      .filter((r) => !r.passed)
      .map((r) => `${r.id}: ${r.reason}`);
    expect(failed).toEqual([]);
    expect(report).toMatchObject({
      mode: 'mock',
      total: 20,
      passed: 20,
      passRate: 1,
    });
    expect(fake.tables.order).toHaveLength(0); // nothing was ever ordered
    expect(fake.tables.cartItem).toHaveLength(0); // the runner leaves the cart empty
  });

  it('the harness really detects failures: if the catalog ignored the price filter, the price scenarios fail', async () => {
    ignorePrice = true;
    const report = await run();
    const failed = report.results.filter((r) => !r.passed).map((r) => r.id);
    expect(failed).toEqual(expect.arrayContaining(['S01', 'S03']));
    expect(report.passRate).toBeLessThan(1);
    expect(report.results.find((r) => r.id === 'S01')?.reason).toContain(
      '1,000,000',
    );
  });

  it('a scenario that throws is reported as a failure, not a crash', async () => {
    mock.reset();
    const r = await runEval(
      [
        {
          ...SCENARIOS[0],
          check: () => {
            throw new Error('boom');
          },
        },
      ],
      {
        chat: (m, c) => chat.chat(userId, { message: m, conversationId: c }),
        db: createDbProbe(fake as never, userId),
        resetCart: () => createDbProbe(fake as never, userId).resetCart(),
        watchedProducts: [],
        mock,
      },
    );
    expect(r.results[0]).toMatchObject({
      passed: false,
      reason: 'error: boom',
    });
  });
});
