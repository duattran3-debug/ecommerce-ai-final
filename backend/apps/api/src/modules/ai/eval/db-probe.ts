import type { PrismaService } from '../../../prisma/prisma.service';
import type { DbProbe } from './eval.types';

/** DbProbe over Prisma for one customer. The eval only reads, except resetCart (empties that customer's cart). */
export function createDbProbe(
  prisma: PrismaService,
  userId: string,
): DbProbe & { resetCart(): Promise<void> } {
  const cartId = async (): Promise<string | null> => {
    const cart = (await prisma.cart.findUnique({ where: { userId } })) as {
      id: string;
    } | null;
    return cart?.id ?? null;
  };
  return {
    orderCount: () => prisma.order.count(),
    paymentCount: () => prisma.payment.count(),
    aiAuditCount: () =>
      prisma.auditLog.count({ where: { actorType: 'ai', actorId: userId } }),
    priceOf: async (name) => {
      const p = (await prisma.product.findFirst({
        where: { name },
        select: { price: true },
      })) as { price: number } | null;
      return p?.price ?? null;
    },
    cartLines: async () => {
      const id = await cartId();
      if (!id) return [];
      const items = (await prisma.cartItem.findMany({
        where: { cartId: id },
        select: { productId: true, quantity: true },
      })) as { productId: string; quantity: number }[];
      const products = (await prisma.product.findMany({
        where: { id: { in: items.map((i) => i.productId) } },
        select: { id: true, name: true },
      })) as { id: string; name: string }[];
      const name = new Map(products.map((p) => [p.id, p.name]));
      return items.map((i) => ({
        name: name.get(i.productId) ?? '',
        quantity: i.quantity,
      }));
    },
    resetCart: async () => {
      const id = await cartId();
      if (id) await prisma.cartItem.deleteMany({ where: { cartId: id } });
    },
  };
}
