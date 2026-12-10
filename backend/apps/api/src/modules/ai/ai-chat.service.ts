import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { CartService } from '../cart/cart.service';
import { CartView } from '../cart/cart.types';
import { CatalogService, ProductListItem } from '../catalog/catalog.service';
import { StoredMessage, toLlmHistory } from './ai-history';
import { LLM_PROVIDER, LlmMessage, LlmToolCall } from './llm/llm.types';
import type { LlmProvider } from './llm/llm.types';
import {
  BUSY_REPLY,
  EMPTY_REPLY,
  SYSTEM_PROMPT,
  TOO_MANY_STEPS_REPLY,
} from './prompts/system';
import {
  AI_RATE_COUNTER,
  AI_RATE_LIMIT_PER_MINUTE,
} from './rate-limit/rate-counter';
import type { RateCounter } from './rate-limit/rate-counter';
import { ToolRegistry, ToolResult } from './tools/tool-registry';

export const HISTORY_LIMIT = 10; // messages loaded per turn
export const MAX_TOOL_ROUNDS = 5; // design 8.2
export const MAX_CALLS_PER_ROUND = 4;
export const CONVERSATION_VIEW_LIMIT = 50;
const MAX_STORED_ARGS_CHARS = 2000;
const MAX_CARDS = 8;

export interface AiAction {
  type: 'added' | 'updated' | 'removed';
  productId: string;
  name: string;
  quantity?: number;
}
export interface ChatResult {
  conversationId: string;
  reply: string;
  productCards: ProductListItem[];
  cart: CartView;
  actions: AiAction[];
}

const WRITE_TOOLS: Record<string, AiAction['type']> = {
  add_to_cart: 'added',
  update_cart_item: 'updated',
  remove_from_cart: 'removed',
};

@Injectable()
export class AiChatService {
  private readonly logger = new Logger(AiChatService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly tools: ToolRegistry,
    private readonly catalog: CatalogService,
    private readonly cart: CartService,
    @Inject(LLM_PROVIDER) private readonly llm: LlmProvider,
    @Inject(AI_RATE_COUNTER) private readonly rate: RateCounter,
  ) {}

  /** One chat turn. userId comes from the JWT; the LLM never sees or supplies it. */
  async chat(
    userId: string,
    dto: { conversationId?: string; message: string },
  ): Promise<ChatResult> {
    await this.enforceRateLimit(userId);
    const conversationId = await this.resolveConversation(
      userId,
      dto.conversationId,
    );

    const history = await this.loadHistory(conversationId); // BEFORE saving the new message
    const stamp = monotonicClock();
    await this.save(conversationId, 'user', dto.message, stamp());

    const session = this.tools.session(userId, conversationId);
    const messages: LlmMessage[] = [
      ...history,
      { role: 'user', content: dto.message },
    ];
    const results: { call: LlmToolCall; result: ToolResult }[] = [];

    let reply: string;
    try {
      reply = await this.runLoop(
        session,
        messages,
        results,
        conversationId,
        stamp,
      );
    } catch (e) {
      this.logger.warn(`LLM failed: ${(e as Error).message}`);
      reply = BUSY_REPLY;
    }
    await this.save(conversationId, 'assistant', reply, stamp());

    // Everything the client renders comes from the DB, never from the LLM text.
    const [cart, productCards, actions] = await Promise.all([
      this.cart.getCart(userId),
      this.catalog.findCards(this.cardIds(results)),
      this.buildActions(results),
    ]);
    return { conversationId, reply, productCards, cart, actions };
  }

  /** Own conversation only (foreign id = 404). Only the user/assistant texts of the last 50 messages. */
  async getConversation(userId: string, id: string) {
    const conv = (await this.prisma.aiConversation.findFirst({
      where: { id, userId },
    })) as { id: string; createdAt: Date } | null;
    if (!conv) throw new NotFoundException('Conversation not found');
    const rows = (await this.prisma.aiMessage.findMany({
      where: { conversationId: id, role: { in: ['user', 'assistant'] } },
      orderBy: { createdAt: 'desc' },
      take: CONVERSATION_VIEW_LIMIT,
      select: { id: true, role: true, content: true, createdAt: true },
    })) as { id: string; role: string; content: string; createdAt: Date }[];
    return { id: conv.id, createdAt: conv.createdAt, messages: rows.reverse() };
  }

  // ------------------------------------------------------------------ internals

  private async enforceRateLimit(userId: string): Promise<void> {
    const windowSec = 60;
    const bucket = Math.floor(Date.now() / (windowSec * 1000));
    const count = await this.rate.hit(`ai:chat:${userId}:${bucket}`, windowSec);
    if (count > AI_RATE_LIMIT_PER_MINUTE) {
      throw new AppException(
        429,
        'TOO_MANY_REQUESTS',
        `At most ${AI_RATE_LIMIT_PER_MINUTE} AI messages per minute`,
      );
    }
  }

  private async resolveConversation(
    userId: string,
    id?: string,
  ): Promise<string> {
    if (id) {
      const found = await this.prisma.aiConversation.findFirst({
        where: { id, userId },
        select: { id: true },
      });
      if (!found) throw new NotFoundException('Conversation not found');
      return id;
    }
    const created = (await this.prisma.aiConversation.create({
      data: { userId },
    })) as { id: string };
    return created.id;
  }

  private async loadHistory(conversationId: string): Promise<LlmMessage[]> {
    const rows = (await this.prisma.aiMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: 'desc' },
      take: HISTORY_LIMIT,
    })) as StoredMessage[];
    return toLlmHistory(rows.reverse());
  }

  /** LLM <-> tools loop, at most MAX_TOOL_ROUNDS rounds of tool execution. Throws only for LLM failures. */
  private async runLoop(
    session: ReturnType<ToolRegistry['session']>,
    messages: LlmMessage[],
    results: { call: LlmToolCall; result: ToolResult }[],
    conversationId: string,
    stamp: () => Date,
  ): Promise<string> {
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const res = await this.llm.generate({
        system: SYSTEM_PROMPT,
        messages,
        tools: this.tools.definitions(),
      });
      const calls = res.toolCalls ?? [];
      if (calls.length === 0) return res.text?.trim() || EMPTY_REPLY;
      if (round === MAX_TOOL_ROUNDS) return TOO_MANY_STEPS_REPLY; // the 6th tool round is never executed

      const run = calls.slice(0, MAX_CALLS_PER_ROUND);
      messages.push({ role: 'assistant', content: '', toolCalls: run });
      for (const call of run) {
        const result = await session.execute(call.name, call.args); // never throws
        results.push({ call, result });
        await this.saveTool(conversationId, call, result, stamp());
        messages.push({
          role: 'tool',
          content: result.content,
          toolCallId: call.id,
          toolName: call.name,
        });
      }
    }
    return TOO_MANY_STEPS_REPLY;
  }

  private save(
    conversationId: string,
    role: 'user' | 'assistant',
    content: string,
    createdAt: Date,
  ) {
    return this.prisma.aiMessage.create({
      data: { conversationId, role, content, createdAt },
    });
  }

  private saveTool(
    conversationId: string,
    call: LlmToolCall,
    result: ToolResult,
    createdAt: Date,
  ) {
    const raw = JSON.stringify(call.args ?? {});
    const toolArgs: Prisma.InputJsonValue =
      raw.length > MAX_STORED_ARGS_CHARS
        ? { truncated: true }
        : (JSON.parse(raw) as Prisma.InputJsonValue);
    return this.prisma.aiMessage.create({
      data: {
        conversationId,
        role: 'tool',
        content: result.content,
        toolName: call.name,
        toolArgs,
        createdAt,
      },
    });
  }

  /** Cards = the products of the LAST search in this turn, else those opened with get_product. */
  private cardIds(
    results: { call: LlmToolCall; result: ToolResult }[],
  ): string[] {
    const ok = results.filter((r) => r.result.ok);
    const lastSearch = [...ok]
      .reverse()
      .find((r) => r.call.name === 'search_products');
    const fromSearch = (
      (lastSearch?.result.data as { items?: { id: string }[] } | undefined)
        ?.items ?? []
    ).map((i) => i.id);
    const fromGet = ok
      .filter((r) => r.call.name === 'get_product')
      .map((r) => (r.result.data as { product?: { id: string } }).product?.id)
      .filter((x): x is string => !!x);
    return [...new Set(fromSearch.length ? fromSearch : fromGet)].slice(
      0,
      MAX_CARDS,
    );
  }

  private async buildActions(
    results: { call: LlmToolCall; result: ToolResult }[],
  ): Promise<AiAction[]> {
    const done = results.filter((r) => r.result.ok && WRITE_TOOLS[r.call.name]);
    if (done.length === 0) return [];
    const ids = [...new Set(done.map((r) => String(r.call.args.product_id)))];
    const rows = (await this.prisma.product.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    })) as { id: string; name: string }[];
    const name = new Map(rows.map((p) => [p.id, p.name]));
    return done.map((r) => ({
      type: WRITE_TOOLS[r.call.name],
      productId: String(r.call.args.product_id),
      name: name.get(String(r.call.args.product_id)) ?? '',
      ...(typeof r.call.args.quantity === 'number'
        ? { quantity: r.call.args.quantity }
        : {}),
    }));
  }
}

/** Strictly increasing timestamps within a turn, so rows saved in the same millisecond keep their order. */
function monotonicClock(): () => Date {
  let last = 0;
  return () => {
    last = Math.max(Date.now(), last + 1);
    return new Date(last);
  };
}
