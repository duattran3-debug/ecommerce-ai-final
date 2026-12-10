import { postJson, RetryOptions } from './http-retry';
import {
  LlmError,
  LlmMessage,
  LlmProvider,
  LlmRequest,
  LlmResponse,
  LlmToolCall,
} from './llm.types';

interface GeminiPart {
  text?: string;
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
  thoughtSignature?: string;
}
interface GeminiContent {
  role: 'user' | 'model';
  parts: GeminiPart[];
}
interface GeminiResponse {
  candidates?: { content?: { parts?: GeminiPart[] } }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
}

const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

// Gemini accepts an OpenAPI subset: drop keys it does not know.
function cleanSchema(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(cleanSchema);
  if (node && typeof node === 'object') {
    return Object.fromEntries(
      Object.entries(node as Record<string, unknown>)
        .filter(([k]) => k !== 'additionalProperties')
        .map(([k, v]) => [k, cleanSchema(v)]),
    );
  }
  return node;
}

function parseJsonObject(text: string): Record<string, unknown> {
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v)
      ? (v as Record<string, unknown>)
      : { result: v };
  } catch {
    return { result: text };
  }
}

/** Pure mapping (exported for tests): neutral messages -> Gemini contents. Consecutive tool results share one user turn. */
export function toGeminiContents(messages: LlmMessage[]): GeminiContent[] {
  const out: GeminiContent[] = [];
  for (const m of messages) {
    if (m.role === 'user') {
      out.push({ role: 'user', parts: [{ text: m.content }] });
    } else if (m.role === 'assistant') {
      const parts: GeminiPart[] = [];
      if (m.content) parts.push({ text: m.content });
      for (const c of m.toolCalls ?? []) {
        const part: GeminiPart = {
          functionCall: { id: c.id, name: c.name, args: c.args },
        };
        const sig = (c.meta as { thoughtSignature?: string } | undefined)
          ?.thoughtSignature;
        if (sig) part.thoughtSignature = sig;
        parts.push(part);
      }
      if (parts.length) out.push({ role: 'model', parts });
    } else {
      const part: GeminiPart = {
        functionResponse: {
          id: m.toolCallId,
          name: m.toolName ?? 'tool',
          response: parseJsonObject(m.content),
        },
      };
      const last = out[out.length - 1];
      if (last?.role === 'user' && last.parts.every((p) => p.functionResponse))
        last.parts.push(part);
      else out.push({ role: 'user', parts: [part] });
    }
  }
  return out;
}

export class GeminiLlmProvider implements LlmProvider {
  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly http: RetryOptions = {},
  ) {}

  async generate(req: LlmRequest): Promise<LlmResponse> {
    const body = {
      systemInstruction: { parts: [{ text: req.system }] },
      contents: toGeminiContents(req.messages),
      ...(req.tools.length
        ? {
            tools: [
              {
                functionDeclarations: req.tools.map((t) => ({
                  name: t.name,
                  description: t.description,
                  parameters: cleanSchema(t.parameters),
                })),
              },
            ],
          }
        : {}),
      generationConfig: { temperature: 0.3 },
    };
    const raw = (await postJson(
      `${BASE}/${encodeURIComponent(this.model)}:generateContent`,
      { 'x-goog-api-key': this.apiKey },
      body,
      this.http,
    )) as GeminiResponse;

    const parts = raw.candidates?.[0]?.content?.parts;
    if (!parts) throw new LlmError('LLM returned no candidates');

    const toolCalls: LlmToolCall[] = [];
    let text = '';
    for (const p of parts) {
      if (p.functionCall) {
        toolCalls.push({
          id: p.functionCall.id ?? `call_${toolCalls.length + 1}`,
          name: p.functionCall.name,
          args: p.functionCall.args ?? {},
          meta: p.thoughtSignature
            ? { thoughtSignature: p.thoughtSignature }
            : undefined,
        });
      } else if (p.text) {
        text += p.text;
      }
    }
    return {
      text: text || undefined,
      toolCalls: toolCalls.length ? toolCalls : undefined,
      usage: {
        inputTokens: raw.usageMetadata?.promptTokenCount,
        outputTokens: raw.usageMetadata?.candidatesTokenCount,
      },
    };
  }
}
