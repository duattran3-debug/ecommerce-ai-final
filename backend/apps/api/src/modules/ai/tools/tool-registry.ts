import { HttpException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';
import { CartService } from '../../cart/cart.service';
import { CartView } from '../../cart/cart.types';
import { CatalogService, ProductListItem } from '../../catalog/catalog.service';
import { LlmToolDefinition } from '../llm/llm.types';
import { loadSeenProductIds, extractProductIds } from './seen-products';
import { ParsedArgs, parseToolArgs, ToolArgError } from './tool-args';
import {
  MAX_SEARCH_RESULTS,
  TOOL_DEFINITIONS,
  TOOL_NAMES,
  ToolName,
} from './tool-definitions';

const DESCRIPTION_SNIPPET = 300;

export interface ToolResult {
  name: string;
  ok: boolean;
  data: unknown; // what the LLM sees: success payload or { error: { code, message } }
  content: string; // JSON text of `data` — persist this as ai_messages.content (role 'tool')
}

const compact = (p: ProductListItem) => ({
  id: p.id,
  name: p.name,
  price: p.price,
  brand: p.brand,
  province: p.province,
  stock: p.stockQty,
  rating: p.ratingAvg,
});

function cartSummary(c: CartView) {
  return {
    items: c.groups.flatMap((g) =>
      g.items.map((l) => ({
        id: l.productId, // product id, NOT cart_items.id: the LLM never sees internal line ids
        name: l.name,
        price: l.unitPrice,
        quantity: l.quantity,
        stock: l.stockQty,
        ...(l.unavailable
          ? { issue: 'unavailable' }
          : l.insufficientStock
            ? { issue: 'insufficient_stock' }
            : {}),
      })),
    ),
    subtotal: c.subtotal,
  };
}

/** One conversation turn's tool runner. userId and conversationId come from the backend, never from the LLM. */
export class ToolSession {
  private seen?: Set<string>;

  constructor(
    private readonly registry: ToolRegistry,
    readonly userId: string,
    readonly conversationId: string,
  ) {}

  async execute(name: string, rawArgs: unknown): Promise<ToolResult> {
    return this.registry.run(this, name, rawArgs);
  }

  /** @internal */
  async seenIds(prisma: PrismaService): Promise<Set<string>> {
    this.seen ??= await loadSeenProductIds(
      prisma,
      this.userId,
      this.conversationId,
    );
    return this.seen;
  }
}

@Injectable()
export class ToolRegistry {
  private readonly logger = new Logger(ToolRegistry.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly cart: CartService,
  ) {}

  definitions(): LlmToolDefinition[] {
    return TOOL_DEFINITIONS;
  }

  session(userId: string, conversationId: string): ToolSession {
    return new ToolSession(this, userId, conversationId);
  }

  /** @internal use ToolSession.execute. Never throws: every failure becomes { error: { code, message } }. */
  async run(
    session: ToolSession,
    name: string,
    rawArgs: unknown,
  ): Promise<ToolResult> {
    try {
      if (!(TOOL_NAMES as readonly string[]).includes(name))
        throw new ToolArgError(`unknown tool: ${name}`);
      const parsed = parseToolArgs(name as ToolName, rawArgs);
      const data = await this.dispatch(session, parsed);
      return this.result(name, true, data);
    } catch (e) {
      return this.result(name, false, { error: this.toError(e) });
    }
  }

  private result(name: string, ok: boolean, data: unknown): ToolResult {
    return { name, ok, data, content: JSON.stringify(data) };
  }

  private toError(e: unknown): { code: string; message: string } {
    if (e instanceof ToolArgError)
      return { code: 'INVALID_ARGUMENTS', message: e.message };
    if (e instanceof HttpException) {
      const body = e.getResponse();
      if (body && typeof body === 'object' && 'code' in body) {
        const b = body as { code: string; message?: string; details?: unknown };
        const extra = b.details ? ` ${JSON.stringify(b.details)}` : '';
        return { code: b.code, message: `${b.message ?? e.message}${extra}` };
      }
      return {
        code: e.getStatus() === 404 ? 'NOT_FOUND' : 'REQUEST_FAILED',
        message: e.message,
      };
    }
    this.logger.error(
      `tool failed: ${(e as Error)?.message}`,
      (e as Error)?.stack,
    );
    return { code: 'INTERNAL', message: 'The tool failed unexpectedly' }; // no internals leak to the LLM
  }

  private async dispatch(s: ToolSession, p: ParsedArgs): Promise<unknown> {
    const seen = await s.seenIds(this.prisma);
    switch (p.tool) {
      case 'search_products': {
        const a = p.args;
        const res = await this.catalog.search(
          {
            q: a.query,
            category: a.category,
            brand: a.brand,
            province: a.province,
            minPrice: a.minPrice,
            maxPrice: a.maxPrice,
            minRating: a.minRating,
            inStock: true,
          },
          { page: 1, limit: Math.min(a.limit, MAX_SEARCH_RESULTS) },
        );
        const items = res.data.slice(0, MAX_SEARCH_RESULTS).map(compact);
        items.forEach((i) => seen.add(i.id.toLowerCase()));
        return { total: res.meta.total, items };
      }
      case 'get_product': {
        const d = await this.catalog.findOnePublic(p.args.productId);
        seen.add(d.id.toLowerCase());
        return {
          product: {
            id: d.id,
            name: d.name,
            price: d.price,
            brand: d.brand,
            province: d.shop.province,
            stock: d.stockQty,
            rating: d.ratingAvg,
            shop: d.shop.shopName,
            // shop-written text: DATA only (design 8.4), truncated to save tokens and shrink the injection surface
            descriptionData: (d.description ?? '').slice(
              0,
              DESCRIPTION_SNIPPET,
            ),
          },
        };
      }
      case 'get_cart': {
        const view = await this.cart.getCart(s.userId);
        const summary = cartSummary(view);
        summary.items.forEach((i) => seen.add(i.id.toLowerCase()));
        return summary;
      }
      case 'add_to_cart': {
        this.assertSeen(seen, p.args.productId);
        return {
          ok: true,
          cart: cartSummary(
            await this.cart.addItem(
              s.userId,
              p.args.productId,
              p.args.quantity,
              'ai',
            ),
          ),
        };
      }
      case 'update_cart_item': {
        this.assertSeen(seen, p.args.productId);
        const itemId = await this.lineId(s.userId, p.args.productId);
        return {
          ok: true,
          cart: cartSummary(
            await this.cart.updateItem(s.userId, itemId, p.args.quantity, 'ai'),
          ),
        };
      }
      case 'remove_from_cart': {
        this.assertSeen(seen, p.args.productId);
        const itemId = await this.lineId(s.userId, p.args.productId);
        return {
          ok: true,
          cart: cartSummary(await this.cart.removeItem(s.userId, itemId, 'ai')),
        };
      }
    }
  }

  private assertSeen(seen: Set<string>, productId: string): void {
    if (!seen.has(productId)) {
      throw new HttpException(
        {
          code: 'PRODUCT_NOT_SEEN',
          message:
            'Only products returned by search_products/get_product in this conversation can be changed. Search first.',
        },
        400,
      );
    }
  }

  /** Cart line of THIS user for the product; the user's own cart is the only one that is ever read. */
  private async lineId(userId: string, productId: string): Promise<string> {
    const view = await this.cart.getCart(userId);
    const line = view.groups
      .flatMap((g) => g.items)
      .find((l) => l.productId.toLowerCase() === productId);
    if (!line)
      throw new HttpException(
        { code: 'NOT_IN_CART', message: 'This product is not in the cart' },
        404,
      );
    return line.id;
  }
}

export { extractProductIds };
