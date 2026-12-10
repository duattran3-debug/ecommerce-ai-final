// Provider-neutral LLM contract. The orchestrator (Day 11) only talks to this; vendors live behind it.

export interface LlmToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON schema (object)
}

export interface LlmToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
  meta?: unknown; // opaque vendor data that must be echoed back (e.g. Gemini thoughtSignature)
}

export interface LlmMessage {
  role: 'user' | 'assistant' | 'tool';
  content: string;
  toolCalls?: LlmToolCall[]; // assistant message that requested tools
  toolCallId?: string; // tool message: which call it answers
  toolName?: string; // tool message: name of the tool
}

export interface LlmRequest {
  system: string;
  messages: LlmMessage[];
  tools: LlmToolDefinition[];
}

export interface LlmResponse {
  text?: string;
  toolCalls?: LlmToolCall[];
  usage?: { inputTokens?: number; outputTokens?: number };
}

export interface LlmProvider {
  generate(req: LlmRequest): Promise<LlmResponse>;
}

export const LLM_PROVIDER = Symbol('LLM_PROVIDER');

export const LLM_TIMEOUT_MS = 20_000;
export const LLM_MAX_RETRIES = 1;

/** Any provider failure (timeout, HTTP error, bad payload). The orchestrator turns it into the "assistant is busy" reply. */
export class LlmError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'LlmError';
  }
}
