import { StoredMessage, toLlmHistory } from './ai-history';

const row = (
  role: StoredMessage['role'],
  content: string,
  extra: Partial<StoredMessage> = {},
): StoredMessage => ({
  id: `id-${content}`,
  role,
  content,
  toolName: null,
  toolArgs: null,
  ...extra,
});

describe('toLlmHistory', () => {
  it('expands a tool row into an assistant tool call + its result', () => {
    const out = toLlmHistory([
      row('user', 'u'),
      row('tool', '{"items":[]}', {
        toolName: 'search_products',
        toolArgs: { query: 'x' },
      }),
      row('assistant', 'a'),
    ]);
    expect(out.map((m) => m.role)).toEqual([
      'user',
      'assistant',
      'tool',
      'assistant',
    ]);
    expect(out[1].toolCalls).toEqual([
      { id: 'id-{"items":[]}', name: 'search_products', args: { query: 'x' } },
    ]);
    expect(out[2]).toMatchObject({
      toolName: 'search_products',
      toolCallId: out[1].toolCalls?.[0].id,
    });
  });
  it('drops leading non-user rows (the window may cut a turn in half)', () => {
    const out = toLlmHistory([
      row('assistant', 'a0'),
      row('tool', 't', { toolName: 'get_cart' }),
      row('user', 'u'),
      row('assistant', 'a'),
    ]);
    expect(out.map((m) => m.content)).toEqual(['u', 'a']);
  });
  it('is empty when there is no user message', () => {
    expect(toLlmHistory([row('assistant', 'a')])).toEqual([]);
  });
});
