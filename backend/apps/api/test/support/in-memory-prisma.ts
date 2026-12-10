/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-argument */
import { randomUUID } from 'crypto';

// Tiny in-memory stand-in for PrismaService, covering only what Days 3-4 use: equality / contains where,
// select (incl. nested to-one relations), orderBy, skip/take, count, updateMany, $transaction(callback).
// Real DB behaviour is covered by running the same e2e flows against Postgres on the developer machine.
type Row = Record<string, any>;

const DEFAULTS: Record<string, Row> = {
  user: {
    role: 'customer',
    status: 'active',
    phone: null,
    refreshTokenHash: null,
  },
  address: { isDefault: false },
  cart: {},
  cartItem: {},
  order: { discountTotal: 0, shippingFee: 0, paymentStatus: 'pending' },
  sellerOrder: { status: 'pending', note: null },
  payment: { status: 'pending', transactionRef: null, paidAt: null },
  sellerProfile: { status: 'pending', description: null, approvedAt: null },
  category: { parentId: null },
  product: {
    status: 'draft',
    description: null,
    brand: null,
    stockQty: 0,
    ratingAvg: 0,
    deletedAt: null,
  },
  productImage: {},
  orderItem: {},
  auditLog: { actorId: null, entityId: null, detail: null },
  notification: { isRead: false, payload: null },
  aiConversation: {},
  aiMessage: { toolName: null, toolArgs: null },
};
const UNIQUE: Record<string, string[]> = {
  user: ['email'],
  cart: ['userId'],
  cartItem: [],
  order: [],
  sellerOrder: [],
  payment: [],
  address: [],
  sellerProfile: ['userId'],
  category: ['slug'],
  product: [],
  productImage: [],
  orderItem: [],
  auditLog: [],
  notification: [],
  aiConversation: [],
  aiMessage: [],
};

export function createFakePrisma() {
  const tables: Record<string, Row[]> = {};
  for (const name of Object.keys(DEFAULTS)) tables[name] = [];

  const matches = (row: Row, where: Row = {}) =>
    Object.entries(where).every(([k, v]) => {
      if (v === undefined) return true; // Prisma ignores undefined filters
      if (v && typeof v === 'object' && 'in' in v)
        return (v.in as any[]).includes(row[k]);
      if (v && typeof v === 'object' && ('gte' in v || 'lte' in v)) {
        const x = row[k] as Date;
        return (!('gte' in v) || x >= v.gte) && (!('lte' in v) || x <= v.lte);
      }
      if (v && typeof v === 'object' && 'contains' in v) {
        return String(row[k])
          .toLowerCase()
          .includes(String(v.contains).toLowerCase());
      }
      return row[k] === v;
    });

  // `select: { user: { select } }` for to-one relations, resolved by the <name>Id convention
  const pick = (row: Row, select?: Row): Row =>
    select
      ? Object.fromEntries(
          Object.keys(select)
            .filter((k) => select[k])
            .map((k) => {
              if (typeof select[k] === 'object') {
                const target = tables[k]?.find((x) => x.id === row[`${k}Id`]);
                return [k, target ? pick(target, select[k].select) : null];
              }
              return [k, row[k]];
            }),
        )
      : { ...row };

  const sort = (rows: Row[], orderBy?: Row | Row[]) => {
    const keys = ([] as Row[])
      .concat(orderBy ?? [])
      .flatMap((o) => Object.entries(o));
    return [...rows].sort((a, b) => {
      for (const [k, dir] of keys) {
        const d = a[k] === b[k] ? 0 : a[k] > b[k] ? 1 : -1;
        if (d) return dir === 'desc' ? -d : d;
      }
      return 0;
    });
  };
  const prismaError = (code: string) =>
    Object.assign(new Error(code), {
      name: 'PrismaClientKnownRequestError',
      code,
    });

  const delegate = (name: string) => ({
    findUnique: async ({ where, select }: Row) => {
      const r = tables[name].find((x) => matches(x, where));
      return r ? pick(r, select) : null;
    },
    findFirst: async ({ where, select, orderBy }: Row = {}) => {
      const r = sort(
        tables[name].filter((x) => matches(x, where)),
        orderBy,
      )[0];
      return r ? pick(r, select) : null;
    },
    findMany: async ({ where, select, orderBy, skip = 0, take }: Row = {}) =>
      sort(
        tables[name].filter((x) => matches(x, where)),
        orderBy,
      )
        .slice(skip, take === undefined ? undefined : skip + take)
        .map((r) => pick(r, select)),
    count: async ({ where }: Row = {}) =>
      tables[name].filter((x) => matches(x, where)).length,
    create: async ({ data, select }: Row) => {
      const { cart, ...rest } = data;
      const row: Row = {
        id: randomUUID(),
        createdAt: new Date(),
        updatedAt: new Date(),
        ...DEFAULTS[name],
        ...rest,
      };
      for (const u of UNIQUE[name])
        if (tables[name].some((x) => x[u] === row[u]))
          throw prismaError('P2002');
      tables[name].push(row);
      if (cart?.create)
        tables.cart.push({ id: randomUUID(), userId: row.id, ...cart.create });
      return pick(row, select);
    },
    update: async ({ where, data, select }: Row) => {
      const r = tables[name].find((x) => matches(x, where));
      if (!r) throw prismaError('P2025');
      for (const [k, v] of Object.entries(data)) if (v !== undefined) r[k] = v;
      r.updatedAt = new Date();
      return pick(r, select);
    },
    updateMany: async ({ where, data }: Row) => {
      const rows = tables[name].filter((x) => matches(x, where));
      rows.forEach((r) => {
        for (const [k, v] of Object.entries(data))
          if (v !== undefined) r[k] = v;
      });
      return { count: rows.length };
    },
    createMany: async ({ data }: Row) => {
      for (const d of data as Row[]) {
        tables[name].push({
          id: randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
          ...DEFAULTS[name],
          ...d,
        });
      }
      return { count: (data as Row[]).length };
    },
    deleteMany: async ({ where }: Row = {}) => {
      const before = tables[name].length;
      tables[name] = tables[name].filter((x) => !matches(x, where));
      return { count: before - tables[name].length };
    },
    delete: async ({ where }: Row) => {
      const i = tables[name].findIndex((x) => matches(x, where));
      if (i < 0) throw prismaError('P2025');
      return tables[name].splice(i, 1)[0];
    },
  });

  const tick = () => new Promise<void>((r) => setImmediate(r));
  const txDelegate = (name: string, undo: (() => void)[]) => {
    const base = delegate(name);
    const wait =
      <A extends unknown[], R>(f: (...a: A) => Promise<R>) =>
      async (...a: A) => {
        await tick();
        return f(...a);
      };
    const restore = (rows: Row[]) => {
      const saved = rows.map((r) => [r, { ...r }] as const);
      undo.push(() => saved.forEach(([r, old]) => Object.assign(r, old)));
    };
    return {
      findUnique: wait(base.findUnique),
      findFirst: wait(base.findFirst),
      findMany: wait(base.findMany),
      count: wait(base.count),
      create: async (a: Row) => {
        await tick();
        const res = await base.create(a);
        undo.push(
          () => (tables[name] = tables[name].filter((x) => x.id !== res.id)),
        );
        return res;
      },
      createMany: async (a: Row) => {
        await tick();
        const n = tables[name].length;
        const p = base.createMany(a);
        const added = tables[name].slice(n);
        undo.push(
          () => (tables[name] = tables[name].filter((x) => !added.includes(x))),
        );
        return p;
      },
      update: async (a: Row) => {
        await tick();
        restore(tables[name].filter((x) => matches(x, a.where)).slice(0, 1));
        return base.update(a);
      },
      updateMany: async (a: Row) => {
        await tick();
        restore(tables[name].filter((x) => matches(x, a.where)));
        return base.updateMany(a);
      },
      deleteMany: async (a: Row = {}) => {
        await tick();
        const gone = tables[name].filter((x) => matches(x, a.where));
        undo.push(() => tables[name].push(...gone));
        return base.deleteMany(a);
      },
      delete: async (a: Row) => {
        await tick();
        const gone = tables[name].find((x) => matches(x, a.where));
        if (gone) undo.push(() => tables[name].push(gone));
        return base.delete(a);
      },
    };
  };

  // Raw SQL cannot run in memory: record the calls and answer with canned rows (set fake.rawRows / fake.rawCount).
  const fake: Record<string, any> = {
    tables,
    rawCalls: [] as { sql: string; params: unknown[] }[],
    rawRows: [] as Row[],
    rawCount: 0,
    txBarrier: 0,
    $queryRaw: async () => [{ ok: 1 }],
    $queryRawUnsafe: async (sql: string, ...params: unknown[]) => {
      fake.rawCalls.push({ sql, params });
      return sql.includes('COUNT(*)')
        ? [{ count: fake.rawCount }]
        : fake.rawRows;
    },
  };
  for (const name of Object.keys(DEFAULTS)) fake[name] = delegate(name);
  // products SET stock_qty = stock_qty - q WHERE id = id AND stock_qty >= q  (the ONLY raw write the app does)
  const execRaw =
    (undo?: (() => void)[]) =>
    async (strings: TemplateStringsArray, ...v: unknown[]) => {
      if (undo) await tick();
      const sql = strings.join('?');
      const dec = /UPDATE products SET stock_qty = stock_qty - \?/.test(sql);
      const inc = /UPDATE products SET stock_qty = stock_qty \+ \?/.test(sql);
      if (!dec && !inc)
        throw new Error(`fake $executeRaw: unsupported SQL ${sql}`);
      const [q, id] = v as [number, string];
      const r = tables.product.find((x) => x.id === id);
      if (!r) return 0;
      if (inc) {
        r.stockQty += q; // restore: unconditional
        undo?.push(() => (r.stockQty -= q));
        return 1;
      }
      if (r.stockQty < q) return 0; // atomic check+write, like the real conditional UPDATE
      r.stockQty -= q;
      undo?.push(() => (r.stockQty += q));
      return 1;
    };
  fake.$executeRaw = execRaw();

  // Transaction with REAL rollback (undo log) and a scheduling point before every call, so a read-then-write
  // implementation would interleave with a parallel checkout exactly as it could against Postgres.
  fake.$transaction = async (fn: (tx: unknown) => unknown) => {
    // Test hook: set fake.txBarrier = N to hold every transaction at its start until N have begun, then release them
    // together so they run in lock-step (worst-case interleaving for a parallel checkout).
    if (fake.txBarrier > 0) {
      const waiting = (fake.txWaiting ??= [] as (() => void)[]);
      await new Promise<void>((resolve) => {
        waiting.push(resolve);
        if (waiting.length >= fake.txBarrier)
          waiting.splice(0).forEach((r) => r());
      });
    }
    const undo: (() => void)[] = [];
    const tx: Record<string, any> = { ...fake, $executeRaw: execRaw(undo) };
    for (const name of Object.keys(DEFAULTS)) tx[name] = txDelegate(name, undo);
    try {
      return await fn(tx);
    } catch (e) {
      undo.reverse().forEach((u) => u());
      throw e;
    }
  };
  return fake;
}
