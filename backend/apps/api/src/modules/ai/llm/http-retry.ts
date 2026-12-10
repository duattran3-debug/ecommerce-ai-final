import { LLM_MAX_RETRIES, LLM_TIMEOUT_MS, LlmError } from './llm.types';

export interface RetryOptions {
  timeoutMs?: number;
  retries?: number;
  backoffMs?: number;
  fetchFn?: typeof fetch; // injectable for tests
  sleep?: (ms: number) => Promise<void>;
}

const retryable = (status: number) => status === 429 || status >= 500;

/** POST JSON with a hard timeout; retries (default once, with backoff) on network error, timeout, 429 and 5xx. */
export async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  opts: RetryOptions = {},
): Promise<unknown> {
  const {
    timeoutMs = LLM_TIMEOUT_MS,
    retries = LLM_MAX_RETRIES,
    backoffMs = 500,
    fetchFn = fetch,
    sleep = (ms) => new Promise((r) => setTimeout(r, ms)),
  } = opts;

  let lastError: LlmError = new LlmError('LLM request failed');
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) await sleep(backoffMs * 2 ** (attempt - 1));
    try {
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (res.ok) return (await res.json()) as unknown;
      lastError = new LlmError(`LLM HTTP ${res.status}`, res.status);
      if (!retryable(res.status)) throw lastError; // 4xx (bad key, bad request): retrying cannot help
    } catch (e) {
      if (e instanceof LlmError) {
        if (!retryable(e.status ?? 500)) throw e;
        lastError = e;
      } else {
        lastError = new LlmError(
          `LLM network error or timeout: ${(e as Error).message}`,
        );
      }
    }
  }
  throw lastError;
}
