import { toGeminiContents, GeminiLlmProvider } from './gemini-llm.provider';
import { postJson } from './http-retry';
import { LlmError } from './llm.types';
import { MockLlmProvider } from './mock-llm.provider';

const res = (status: number, body: unknown = {}) =>
  ({ ok: status < 400, status, json: () => Promise.resolve(body) }) as Response;
const noSleep = () => Promise.resolve();

describe('MockLlmProvider', () => {
  it('plays scripted steps in order, then a default text reply; errors reject', async () => {
    const m = new MockLlmProvider().script(
      { toolCalls: [{ id: '1', name: 'get_cart', args: {} }] },
      new Error('boom'),
    );
    expect(
      (await m.generate({ system: '', messages: [], tools: [] })).toolCalls?.[0]
        .name,
    ).toBe('get_cart');
    await expect(
      m.generate({ system: '', messages: [], tools: [] }),
    ).rejects.toThrow('boom');
    expect(
      (await m.generate({ system: '', messages: [], tools: [] })).text,
    ).toBeDefined();
    expect(m.requests).toHaveLength(3);
  });
});

describe('postJson (timeout / retry)', () => {
  it('retries once on 503 then succeeds', async () => {
    const f = jest
      .fn()
      .mockResolvedValueOnce(res(503))
      .mockResolvedValueOnce(res(200, { ok: 1 }));
    await expect(
      postJson('u', {}, {}, { fetchFn: f, sleep: noSleep }),
    ).resolves.toEqual({ ok: 1 });
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('retries once on 429, then gives up with LlmError', async () => {
    const f = jest.fn().mockResolvedValue(res(429));
    await expect(
      postJson('u', {}, {}, { fetchFn: f, sleep: noSleep }),
    ).rejects.toBeInstanceOf(LlmError);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it('does not retry a 400/401', async () => {
    const f = jest.fn().mockResolvedValue(res(401));
    await expect(
      postJson('u', {}, {}, { fetchFn: f, sleep: noSleep }),
    ).rejects.toMatchObject({ status: 401 });
    expect(f).toHaveBeenCalledTimes(1);
  });
  it('a network error / timeout is retried once and becomes LlmError', async () => {
    const f = jest.fn().mockRejectedValue(new Error('timeout'));
    await expect(
      postJson('u', {}, {}, { fetchFn: f, sleep: noSleep }),
    ).rejects.toBeInstanceOf(LlmError);
    expect(f).toHaveBeenCalledTimes(2);
  });
});

describe('Gemini mapping', () => {
  it('maps messages, groups tool results into one user turn', () => {
    const c = toGeminiContents([
      { role: 'user', content: 'tìm vợt' },
      {
        role: 'assistant',
        content: '',
        toolCalls: [
          { id: 'a', name: 'search_products', args: { query: 'vợt' } },
          { id: 'b', name: 'get_cart', args: {} },
        ],
      },
      {
        role: 'tool',
        content: '{"items":[]}',
        toolCallId: 'a',
        toolName: 'search_products',
      },
      { role: 'tool', content: 'plain', toolCallId: 'b', toolName: 'get_cart' },
    ]);
    expect(c.map((x) => x.role)).toEqual(['user', 'model', 'user']);
    expect(c[2].parts).toHaveLength(2);
    expect(c[2].parts[1].functionResponse?.response).toEqual({
      result: 'plain',
    });
  });

  it('sends key in header, strips additionalProperties, parses functionCall + usage', async () => {
    const f = jest.fn().mockResolvedValue(
      res(200, {
        candidates: [
          {
            content: {
              parts: [
                {
                  functionCall: { name: 'get_cart', args: {} },
                  thoughtSignature: 'sig',
                },
              ],
            },
          },
        ],
        usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 2 },
      }),
    );
    const p = new GeminiLlmProvider('KEY', 'model-x', {
      fetchFn: f,
      sleep: noSleep,
    });
    const out = await p.generate({
      system: 'sys',
      messages: [{ role: 'user', content: 'hi' }],
      tools: [
        {
          name: 'get_cart',
          description: 'd',
          parameters: {
            type: 'object',
            additionalProperties: false,
            properties: {},
          },
        },
      ],
    });
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/models/model-x:generateContent');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(
      'KEY',
    );
    expect(url).not.toContain('KEY');
    expect(init.body as string).not.toContain('additionalProperties');
    expect(out.toolCalls?.[0]).toMatchObject({
      id: 'call_1',
      name: 'get_cart',
      meta: { thoughtSignature: 'sig' },
    });
    expect(out.usage).toEqual({ inputTokens: 5, outputTokens: 2 });
  });

  it('no candidates -> LlmError', async () => {
    const p = new GeminiLlmProvider('K', 'm', {
      fetchFn: jest.fn().mockResolvedValue(res(200, {})),
      sleep: noSleep,
    });
    await expect(
      p.generate({ system: '', messages: [], tools: [] }),
    ).rejects.toBeInstanceOf(LlmError);
  });
});
