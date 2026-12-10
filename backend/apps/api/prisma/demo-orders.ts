import { createHash } from 'node:crypto';
import { Prisma, PrismaClient } from '@prisma/client';

const ORDER_COUNT = 1200;
const SELLER_ORDER_STATUSES = [
  'delivered',
  'delivered',
  'shipping',
  'confirmed',
  'pending',
  'cancelled',
] as const;

/** Repeatable UUIDs let this demo dataset be loaded more than once without duplicates. */
export function seedUuid(value: string): string {
  const hex = createHash('sha1')
    .update(`ecommerce-ai-demo:${value}`)
    .digest('hex')
    .slice(0, 32)
    .split('');
  hex[12] = '5';
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const id = hex.join('');
  return `${id.slice(0, 8)}-${id.slice(8, 12)}-${id.slice(12, 16)}-${id.slice(16, 20)}-${id.slice(20)}`;
}

/** Adds synthetic order history only; it does not change inventory or simulate real payments. */
export async function seedDemoOrders(
  prisma: PrismaClient,
  log: (message: string) => void = console.log,
): Promise<void> {
  const [customers, shops] = await Promise.all([
    prisma.user.findMany({
      where: { email: { startsWith: 'customer' }, role: 'customer' },
      select: { id: true, email: true, fullName: true },
      orderBy: { email: 'asc' },
    }),
    prisma.sellerProfile.findMany({
      where: { status: 'active' },
      select: { id: true, shopName: true },
      orderBy: { shopName: 'asc' },
    }),
  ]);
  if (!customers.length || !shops.length) {
    log('Demo orders skipped: seed customers and active shops first.');
    return;
  }

  const products = await prisma.product.findMany({
    where: {
      sellerId: { in: shops.map((shop) => shop.id) },
      status: 'active',
      deletedAt: null,
    },
    select: { id: true, sellerId: true, name: true, price: true },
    orderBy: [{ sellerId: 'asc' }, { name: 'asc' }],
  });
  const productsByShop = new Map<string, typeof products>();
  for (const shop of shops) productsByShop.set(shop.id, []);
  for (const product of products)
    productsByShop.get(product.sellerId)?.push(product);
  if (
    productsByShop.size === 0 ||
    [...productsByShop.values()].every((rows) => !rows.length)
  ) {
    log('Demo orders skipped: no active products found.');
    return;
  }

  const orders: Prisma.OrderCreateManyInput[] = [];
  const sellerOrders: Prisma.SellerOrderCreateManyInput[] = [];
  const orderItems: Prisma.OrderItemCreateManyInput[] = [];
  const payments: Prisma.PaymentCreateManyInput[] = [];
  const shipments: Prisma.ShipmentCreateManyInput[] = [];
  const now = Date.now();

  for (let i = 0; i < ORDER_COUNT; i++) {
    const customer = customers[i % customers.length];
    const orderId = seedUuid(`order:${i + 1}`);
    const createdAt = new Date(
      now - ((i * 37) % 120) * 86_400_000 - (i % 24) * 3_600_000,
    );
    const status = SELLER_ORDER_STATUSES[i % SELLER_ORDER_STATUSES.length];
    const paymentStatus =
      status === 'delivered'
        ? 'paid'
        : status === 'cancelled'
          ? 'failed'
          : 'pending';
    const shopItems = new Map<
      string,
      { product: (typeof products)[number]; quantity: number }[]
    >();

    // Four line items rotate across shops, making multi-vendor orders visible in the demo.
    for (let j = 0; j < 4; j++) {
      const shop = shops[(i + j) % shops.length];
      const catalog = productsByShop.get(shop.id) ?? [];
      if (!catalog.length) continue;
      const product = catalog[(i * 11 + j * 17) % catalog.length];
      const quantity = 1 + ((i + j) % 3);
      const rows = shopItems.get(shop.id) ?? [];
      rows.push({ product, quantity });
      shopItems.set(shop.id, rows);
    }

    const subtotal = [...shopItems.values()]
      .flat()
      .reduce((sum, row) => sum + row.product.price * row.quantity, 0);
    const discountTotal =
      i % 5 === 0 ? Math.min(15_000, Math.floor(subtotal / 10)) : 0;
    const shippingFee = i % 4 === 0 ? 30_000 : 0;
    orders.push({
      id: orderId,
      userId: customer.id,
      addressSnapshot: {
        receiverName: customer.fullName,
        phone: `09${String(10000000 + (i % customers.length) + 1).slice(-8)}`,
        line1: `${(i % 99) + 1} Đường Demo ${String((i % 20) + 1).padStart(2, '0')}`,
        ward: 'Phường Demo',
        district: 'Quận Demo',
        city: ['Hà Nội', 'TP. Hồ Chí Minh', 'Đà Nẵng'][i % 3],
      },
      subtotal,
      discountTotal,
      shippingFee,
      grandTotal: subtotal - discountTotal + shippingFee,
      paymentStatus,
      createdAt,
      updatedAt: createdAt,
    });

    for (const [shopId, rows] of shopItems) {
      const sellerOrderId = seedUuid(`seller-order:${i + 1}:${shopId}`);
      const shopSubtotal = rows.reduce(
        (sum, row) => sum + row.product.price * row.quantity,
        0,
      );
      sellerOrders.push({
        id: sellerOrderId,
        orderId,
        sellerId: shopId,
        status,
        subtotal: shopSubtotal,
        note: 'Đơn hàng dữ liệu minh họa đồ án',
        createdAt,
        updatedAt: createdAt,
      });
      if (status === 'shipping' || status === 'delivered') {
        shipments.push({
          id: seedUuid(`shipment:${i + 1}:${shopId}`),
          sellerOrderId: sellerOrderId,
          carrier: 'Demo Express',
          trackingNumber: `DEMO-${String(i + 1).padStart(6, '0')}`,
          createdAt,
          updatedAt: createdAt,
        });
      }
      for (const [j, row] of rows.entries()) {
        orderItems.push({
          id: seedUuid(`order-item:${i + 1}:${shopId}:${j}`),
          sellerOrderId,
          productId: row.product.id,
          productNameSnapshot: row.product.name,
          unitPriceSnapshot: row.product.price,
          quantity: row.quantity,
          lineTotal: row.product.price * row.quantity,
          createdAt,
          updatedAt: createdAt,
        });
      }
    }

    const isMockGateway = i % 3 === 0;
    payments.push({
      id: seedUuid(`payment:${i + 1}`),
      orderId,
      method: isMockGateway ? 'mock_gateway' : 'cod',
      amount: subtotal - discountTotal + shippingFee,
      status: paymentStatus,
      transactionRef: isMockGateway
        ? `DEMO-${String(i + 1).padStart(6, '0')}`
        : null,
      paidAt:
        paymentStatus === 'paid'
          ? new Date(createdAt.getTime() + 60_000)
          : null,
      createdAt,
      updatedAt: createdAt,
    });
  }

  // Parent rows are inserted first; stable ids and skipDuplicates make reruns safe.
  const orderResult = await prisma.order.createMany({
    data: orders,
    skipDuplicates: true,
  });
  const sellerOrderResult = await prisma.sellerOrder.createMany({
    data: sellerOrders,
    skipDuplicates: true,
  });
  const itemResult = await prisma.orderItem.createMany({
    data: orderItems,
    skipDuplicates: true,
  });
  const paymentResult = await prisma.payment.createMany({
    data: payments,
    skipDuplicates: true,
  });
  const shipmentResult = await prisma.shipment.createMany({ data: shipments, skipDuplicates: true });
  const deliveredItems = await prisma.orderItem.findMany({
    where: { sellerOrder: { status: 'delivered' } },
    select: {
      id: true,
      productId: true,
      createdAt: true,
      sellerOrder: { select: { order: { select: { userId: true } } } },
    },
    orderBy: { createdAt: 'asc' },
    take: 2000,
  });
  const reviewResult = await prisma.review.createMany({
    data: deliveredItems.map((item, index) => ({
      id: seedUuid(`review:${item.id}`),
      userId: item.sellerOrder.order.userId,
      productId: item.productId,
      orderItemId: item.id,
      rating: 3 + (index % 3),
      comment: 'Sản phẩm đúng mô tả, đánh giá minh họa cho đồ án.',
      createdAt: item.createdAt,
      updatedAt: item.createdAt,
    })),
    skipDuplicates: true,
  });
  const ratingAverages = await prisma.review.groupBy({
    by: ['productId'],
    _avg: { rating: true },
  });
  for (const average of ratingAverages) {
    await prisma.product.update({
      where: { id: average.productId },
      data: { ratingAvg: average._avg.rating ?? 0 },
    });
  }
  log(
    `Demo data: orders=${orderResult.count}, seller_orders=${sellerOrderResult.count}, items=${itemResult.count}, payments=${paymentResult.count}, shipments=${shipmentResult.count}, reviews=${reviewResult.count} (synthetic; no stock deduction or real charge)`,
  );
}
