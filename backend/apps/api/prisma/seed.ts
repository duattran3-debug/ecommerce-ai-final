import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  CATEGORIES,
  CUSTOMERS,
  PASSWORD,
  PRODUCTS,
  SELLERS,
  slugify,
} from './seed-data';
import { seedDemoOrders, seedUuid } from './demo-orders';

type Log = (msg: string) => void;

// Idempotent: every write is an upsert (or guarded), so `prisma db seed` can run any number of times.
export async function runSeed(
  prisma: PrismaClient,
  log: Log = console.log,
): Promise<void> {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  const upsertUser = (
    email: string,
    fullName: string,
    role: 'admin' | 'seller' | 'customer',
    phone = '0900000000',
  ) =>
    prisma.user.upsert({
      where: { email },
      update: { fullName, role, status: 'active' },
      create: { email, fullName, role, status: 'active', passwordHash, phone },
    });

  // admin
  await upsertUser('admin@shop.test', 'Quản trị viên', 'admin');

  // sellers + ACTIVE shops
  const sellerIds: string[] = [];
  for (const s of SELLERS) {
    const user = await upsertUser(s.email, s.fullName, 'seller');
    const shop = await prisma.sellerProfile.upsert({
      where: { userId: user.id },
      update: {
        shopName: s.shopName,
        province: s.province,
        description: s.description,
        status: 'active',
      },
      create: {
        userId: user.id,
        shopName: s.shopName,
        province: s.province,
        description: s.description,
        status: 'active',
        approvedAt: new Date(),
      },
    });
    sellerIds.push(shop.id);
  }

  // customers + empty cart + one default address (needed by later days to place orders)
  for (const c of CUSTOMERS) {
    const user = await upsertUser(c.email, c.fullName, 'customer', c.phone);
    await prisma.cart.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id },
    });
    if ((await prisma.address.count({ where: { userId: user.id } })) === 0) {
      await prisma.address.create({
        data: {
          userId: user.id,
          receiverName: c.fullName,
          phone: c.phone,
          line1: '12 Đường Số 1',
          ward: c.ward,
          district: c.district,
          city: c.city,
          isDefault: true,
        },
      });
    }
  }

  // categories (parents first)
  const categoryIds = new Map<string, string>();
  for (const cat of CATEGORIES.filter((c) => !c.parentSlug).concat(
    CATEGORIES.filter((c) => c.parentSlug),
  )) {
    const parentId = cat.parentSlug
      ? categoryIds.get(cat.parentSlug)
      : undefined;
    const row = await prisma.category.upsert({
      where: { slug: cat.slug },
      update: { name: cat.name, parentId: parentId ?? null },
      create: { slug: cat.slug, name: cat.name, parentId: parentId ?? null },
    });
    categoryIds.set(cat.slug, row.id);
  }

  // products: sellers assigned round-robin so every shop sells badminton gear and other categories
  for (const [i, p] of PRODUCTS.entries()) {
    const sellerId = sellerIds[i % sellerIds.length];
    const categoryId = categoryIds.get(p.categorySlug);
    if (!categoryId) throw new Error(`Unknown category ${p.categorySlug}`);
    const slug = slugify(p.name);
    const fields = {
      categoryId,
      name: p.name,
      brand: p.brand,
      description: p.description,
      price: p.price,
      stockQty: 20 + ((i * 7) % 80), // 20..99, deterministic
      status: 'active' as const,
      ratingAvg: 0, // recalculated from synthetic reviews after demo orders are loaded
      deletedAt: null,
    };
    const product = await prisma.product.upsert({
      where: { sellerId_slug: { sellerId, slug } },
      update: fields,
      create: { sellerId, slug, ...fields },
    });
    // Deterministic placeholder images keep product cards populated and seeding repeatable.
    await prisma.productImage.deleteMany({ where: { productId: product.id } });
    const urls = [1, ...(i % 2 === 0 ? [2] : [])].map(
      (n) => `https://picsum.photos/seed/${slug}-${n}/600/600`,
    );
    await prisma.productImage.createMany({
      data: urls.map((url, sortOrder) => ({
        id: seedUuid(`product-image:${product.id}:${sortOrder}`),
        productId: product.id,
        url,
        sortOrder,
      })),
    });
  }

  await seedDemoOrders(prisma, log);

  await prisma.voucher.upsert({
    where: { code: 'WELCOME10' },
    update: { name: 'Giảm 10% đơn từ 100.000đ', type: 'percent', value: 10, minSubtotal: 100_000, maxDiscount: 50_000, isActive: true },
    create: { code: 'WELCOME10', name: 'Giảm 10% đơn từ 100.000đ', type: 'percent', value: 10, minSubtotal: 100_000, maxDiscount: 50_000 },
  });
  await prisma.voucher.upsert({
    where: { code: 'GIAM20K' },
    update: { name: 'Giảm 20.000đ đơn từ 150.000đ', type: 'fixed', value: 20_000, minSubtotal: 150_000, isActive: true },
    create: { code: 'GIAM20K', name: 'Giảm 20.000đ đơn từ 150.000đ', type: 'fixed', value: 20_000, minSubtotal: 150_000 },
  });

  const [users, shops, categories, products, images] = await Promise.all([
    prisma.user.count(),
    prisma.sellerProfile.count(),
    prisma.category.count(),
    prisma.product.count(),
    prisma.productImage.count(),
  ]);
  log(
    `Seed done: users=${users} sellers(active shops)=${shops} categories=${categories} products=${products} product_images=${images}`,
  );
}

async function main() {
  const prisma = new PrismaClient();
  try {
    await runSeed(prisma);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
