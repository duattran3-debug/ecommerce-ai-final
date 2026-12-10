import { LlmMessage } from './llm/llm.types';

export interface StoredMessage {
  id: string;
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolName: string | null;
  toolArgs: unknown;
}

/**
 * ai_messages rows (oldest first) -> neutral LLM messages. A role='tool' row holds BOTH the call (toolName+toolArgs) and
 * its result (content), so it expands to an assistant tool-call message + a tool message. The window must start with a
 * user message (providers reject a conversation that starts with the model), so leading rows are dropped.
 */
export function toLlmHistory(rows: StoredMessage[]): LlmMessage[] {
  const out: LlmMessage[] = [];
  for (const r of rows) {
    if (r.role === 'user') out.push({ role: 'user', content: r.content });
    else if (r.role === 'assistant')
      out.push({ role: 'assistant', content: r.content });
    else {
      const args =
        r.toolArgs &&
        typeof r.toolArgs === 'object' &&
        !Array.isArray(r.toolArgs)
          ? (r.toolArgs as Record<string, unknown>)
          : {};
      const name = r.toolName ?? 'tool';
      out.push({
        role: 'assistant',
        content: '',
        toolCalls: [{ id: r.id, name, args }],
      });
      out.push({
        role: 'tool',
        content: r.content,
        toolCallId: r.id,
        toolName: name,
      });
    }
  }
  const firstUser = out.findIndex((m) => m.role === 'user');
  return firstUser < 0 ? [] : out.slice(firstUser);
}
