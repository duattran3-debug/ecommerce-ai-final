import { PrismaService } from '../../../prisma/prisma.service';

// Tools whose RESULT makes a product id "seen" (allowed as a target of add/update/remove).
// get_cart is included so the user can say "remove the racket" about a line they added by hand.
export const SEEN_SOURCE_TOOLS = ['search_products', 'get_product', 'get_cart'];
const MAX_TOOL_ROWS = 200;

/** Product ids found in ONE tool result (JSON text as persisted in ai_messages.content). Never throws. */
export function extractProductIds(content: string): string[] {
  try {
    const data = JSON.parse(content) as {
      items?: { id?: unknown }[];
      product?: { id?: unknown };
    };
    const ids: unknown[] = [
      ...(data.items ?? []).map((i) => i?.id),
      data.product?.id,
    ];
    return ids
      .filter((x): x is string => typeof x === 'string')
      .map((x) => x.toLowerCase());
  } catch {
    return [];
  }
}

/**
 * Rebuilds the "seen" set of a conversation from persisted tool messages. The conversation must belong to the user;
 * a foreign or unknown conversationId yields an empty set (so every write tool is refused).
 */
export async function loadSeenProductIds(
  prisma: PrismaService,
  userId: string,
  conversationId: string,
): Promise<Set<string>> {
  const conv = (await prisma.aiConversation.findFirst({
    where: { id: conversationId, userId },
    select: { id: true },
  })) as { id: string } | null;
  if (!conv) return new Set();
  const rows = (await prisma.aiMessage.findMany({
    where: {
      conversationId,
      role: 'tool',
      toolName: { in: SEEN_SOURCE_TOOLS },
    },
    select: { content: true },
    orderBy: { createdAt: 'desc' },
    take: MAX_TOOL_ROWS,
  })) as { content: string }[];
  return new Set(rows.flatMap((r) => extractProductIds(r.content)));
}
