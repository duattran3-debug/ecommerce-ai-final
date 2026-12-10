import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import {
  CART_UPDATED_BY_AI,
  CartActor,
  CartGroup,
  CartLine,
  CartUpdatedByAiEvent,
  CartView,
  MAX_LINE_QUANTITY,
} from './cart.types';

interface ProductRow {
  id: string;
  sellerId: string;
  name: string;
  slug: string;
  brand: string | null;
  price: number;
  stockQty: number;
  status: string;
  deletedAt: Date | null;
}
interface ShopRow {
  id: string;
  shopName: string;
  province: string;
  status: string;
}

const EMPTY_CART: CartView = {
  groups: [],
  itemCount: 0,
  totalQuantity: 0,
  subtotal: 0,
  hasIssues: false,
};

/**
 * The cart. Every method takes the userId from the CALLER's trusted identity (JWT) and returns the fresh cart view,
 * so the HTTP controller and the AI tools (Day 10) share exactly the same rules.
 * actor = 'ai' additionally writes an audit row (actor_type 'ai') in the same transaction and emits
 * 'cart.updated_by_ai' after commit (BR-07).
 */
@Injectable()
export class CartService {
  private readonly logger = new Logger(CartService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: EventEmitter2,
  ) {}

  /** Items grouped by shop, with CURRENT price/stock and per-line flags (BR-05). Never creates anything. */
  async getCart(userId: string): Promise<CartView> {
    const cart = await this.prisma.cart.findUnique({ where: { userId } });
    return cart ? this.buildView(cart.id) : { ...EMPTY_CART };
  }

  /** Adds `quantity` to the line (creates it if missing). The RESULTING quantity must be <= 99 and <= stock. */
  async addItem(
    userId: string,
    productId: string,
    quantity: number,
    actor: CartActor = 'user',
  ): Promise<CartView> {
    this.assertQuantity(quantity);
    const product = await this.loadPurchasable(productId);
    const cart = await this.ensureCart(userId);

    const item = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.cartItem.findFirst({
        where: { cartId: cart.id, productId },
      });
      const total = (existing?.quantity ?? 0) + quantity;
      this.assertWithinLimits(product.stockQty, total, existing?.quantity ?? 0);
      const saved = existing
        ? await tx.cartItem.update({
            where: { id: existing.id },
            data: { quantity: total },
          })
        : await tx.cartItem.create({
            data: { cartId: cart.id, productId, quantity: total },
          });
      if (actor === 'ai') {
        await this.audit.log(
          {
            actorId: userId,
            actorType: 'ai',
            action: 'cart.item_added',
            entity: 'cart_item',
            entityId: saved.id,
            detail: { productId, added: quantity, quantity: total },
          },
          tx,
        );
      }
      return saved;
    });
    this.notifyAi(actor, {
      userId,
      action: 'add',
      productId,
      itemId: item.id,
      quantity: item.quantity,
    });
    return this.getCart(userId);
  }

  /** Sets the line's TOTAL quantity. A line whose product became unavailable cannot be updated (remove it instead). */
  async updateItem(
    userId: string,
    itemId: string,
    quantity: number,
    actor: CartActor = 'user',
  ): Promise<CartView> {
    this.assertQuantity(quantity);
    const item = await this.findOwnedItem(userId, itemId);
    const product = await this.loadPurchasable(item.productId);
    this.assertWithinLimits(product.stockQty, quantity, item.quantity);

    await this.prisma.$transaction(async (tx) => {
      await tx.cartItem.update({ where: { id: item.id }, data: { quantity } });
      if (actor === 'ai') {
        await this.audit.log(
          {
            actorId: userId,
            actorType: 'ai',
            action: 'cart.item_updated',
            entity: 'cart_item',
            entityId: item.id,
            detail: {
              productId: item.productId,
              from: item.quantity,
              to: quantity,
            },
          },
          tx,
        );
      }
    });
    this.notifyAi(actor, {
      userId,
      action: 'update',
      productId: item.productId,
      itemId: item.id,
      quantity,
    });
    return this.getCart(userId);
  }

  async removeItem(
    userId: string,
    itemId: string,
    actor: CartActor = 'user',
  ): Promise<CartView> {
    const item = await this.findOwnedItem(userId, itemId);
    await this.prisma.$transaction(async (tx) => {
      await tx.cartItem.delete({ where: { id: item.id } });
      if (actor === 'ai') {
        await this.audit.log(
          {
            actorId: userId,
            actorType: 'ai',
            action: 'cart.item_removed',
            entity: 'cart_item',
            entityId: item.id,
            detail: { productId: item.productId, quantity: item.quantity },
          },
          tx,
        );
      }
    });
    this.notifyAi(actor, {
      userId,
      action: 'remove',
      productId: item.productId,
      itemId: item.id,
    });
    return this.getCart(userId);
  }

  /** Empties the cart (also used by order creation after a successful order, Day 7). */
  async clear(userId: string, actor: CartActor = 'user'): Promise<CartView> {
    const cart = await this.prisma.cart.findUnique({ where: { userId } });
    if (!cart) return { ...EMPTY_CART };
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.cartItem.deleteMany({
        where: { cartId: cart.id },
      });
      if (actor === 'ai' && count > 0) {
        await this.audit.log(
          {
            actorId: userId,
            actorType: 'ai',
            action: 'cart.cleared',
            entity: 'cart',
            entityId: cart.id,
            detail: { removedLines: count },
          },
          tx,
        );
      }
    });
    this.notifyAi(actor, { userId, action: 'clear' });
    return { ...EMPTY_CART };
  }

  // ---------------------------------------------------------------- internals

  private assertQuantity(quantity: number): void {
    if (
      !Number.isInteger(quantity) ||
      quantity < 1 ||
      quantity > MAX_LINE_QUANTITY
    ) {
      throw new AppException(
        400,
        'INVALID_QUANTITY',
        `Quantity must be an integer between 1 and ${MAX_LINE_QUANTITY}`,
      );
    }
  }

  private assertWithinLimits(
    stockQty: number,
    requested: number,
    inCart: number,
  ): void {
    if (requested > MAX_LINE_QUANTITY) {
      throw new AppException(
        409,
        'MAX_QUANTITY_EXCEEDED',
        `A line can hold at most ${MAX_LINE_QUANTITY} items`,
        { max: MAX_LINE_QUANTITY, inCart, requested },
      );
    }
    if (requested > stockQty) {
      throw new AppException(
        409,
        'INSUFFICIENT_STOCK',
        'Not enough stock for the requested quantity',
        { available: stockQty, inCart, requested },
      );
    }
  }

  /** 404 if the product does not exist; 409 PRODUCT_UNAVAILABLE if it exists but cannot be bought (BR-03). */
  private async loadPurchasable(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
    });
    if (!product) throw new NotFoundException('Product not found');
    const shop = await this.prisma.sellerProfile.findUnique({
      where: { id: product.sellerId },
      select: { status: true },
    });
    if (
      product.status !== 'active' ||
      product.deletedAt ||
      shop?.status !== 'active'
    ) {
      throw new AppException(
        409,
        'PRODUCT_UNAVAILABLE',
        'This product is not available for purchase',
      );
    }
    return product;
  }

  /** A line of someone else's cart behaves exactly like a missing one (404). */
  private async findOwnedItem(userId: string, itemId: string) {
    const cart = await this.prisma.cart.findUnique({ where: { userId } });
    const item = cart
      ? await this.prisma.cartItem.findFirst({
          where: { id: itemId, cartId: cart.id },
        })
      : null;
    if (!item) throw new NotFoundException('Cart item not found');
    return item;
  }

  // Created outside any transaction: a unique-violation inside one would abort it.
  private async ensureCart(userId: string) {
    const existing = await this.prisma.cart.findUnique({ where: { userId } });
    if (existing) return existing;
    try {
      return await this.prisma.cart.create({ data: { userId } });
    } catch (e) {
      const again = await this.prisma.cart.findUnique({ where: { userId } }); // lost a race with a parallel request
      if (again) return again;
      throw e;
    }
  }

  private notifyAi(actor: CartActor, event: CartUpdatedByAiEvent): void {
    if (actor !== 'ai') return;
    try {
      this.events.emit(CART_UPDATED_BY_AI, event);
    } catch (e) {
      // The change is already committed; a failing listener (e.g. realtime) must not fail the cart operation.
      this.logger.warn(
        `${CART_UPDATED_BY_AI} listener failed: ${(e as Error).message}`,
      );
    }
  }

  private async buildView(cartId: string): Promise<CartView> {
    const items = await this.prisma.cartItem.findMany({
      where: { cartId },
      orderBy: { createdAt: 'asc' },
    });
    if (items.length === 0) return { ...EMPTY_CART };

    const productIds = [...new Set(items.map((i) => i.productId))];
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
    });
    const shopIds = [...new Set(products.map((p) => p.sellerId))];
    const [shops, images] = await Promise.all([
      this.prisma.sellerProfile.findMany({ where: { id: { in: shopIds } } }),
      this.prisma.productImage.findMany({
        where: { productId: { in: productIds } },
        orderBy: { sortOrder: 'asc' },
        select: { productId: true, url: true },
      }),
    ]);
    const productById = new Map<string, ProductRow>(
      products.map((p: ProductRow) => [p.id, p]),
    );
    const shopById = new Map<string, ShopRow>(
      shops.map((s: ShopRow) => [s.id, s]),
    );
    const firstImage = new Map<string, string>();
    for (const img of images)
      if (!firstImage.has(img.productId))
        firstImage.set(img.productId, img.url);

    const groups = new Map<string, CartGroup>(); // insertion order = order the shop first appeared in the cart
    for (const item of items) {
      const product = productById.get(item.productId);
      const shop = product ? shopById.get(product.sellerId) : undefined;
      if (!product || !shop) continue; // cannot happen (FK), but never crash the cart view

      const unavailable =
        product.status !== 'active' ||
        !!product.deletedAt ||
        shop.status !== 'active';
      const line: CartLine = {
        id: item.id,
        productId: product.id,
        name: product.name,
        slug: product.slug,
        brand: product.brand,
        imageUrl: firstImage.get(product.id) ?? null,
        unitPrice: product.price,
        quantity: item.quantity,
        lineTotal: product.price * item.quantity,
        stockQty: product.stockQty,
        unavailable,
        insufficientStock: !unavailable && product.stockQty < item.quantity,
      };
      let group = groups.get(shop.id);
      if (!group) {
        group = {
          seller: {
            id: shop.id,
            shopName: shop.shopName,
            province: shop.province,
          },
          items: [],
          subtotal: 0,
        };
        groups.set(shop.id, group);
      }
      group.items.push(line);
      if (!unavailable) group.subtotal += line.lineTotal;
    }

    const list = [...groups.values()];
    const lines = list.flatMap((g) => g.items);
    return {
      groups: list,
      itemCount: lines.length,
      totalQuantity: lines.reduce((n, l) => n + l.quantity, 0),
      subtotal: list.reduce((n, g) => n + g.subtotal, 0),
      hasIssues: lines.some((l) => l.unavailable || l.insufficientStock),
    };
  }
}
