import { LlmProvider, LlmRequest, LlmResponse } from './llm.types';

export type MockStep = LlmResponse | Error | ((req: LlmRequest) => LlmResponse);

/**
 * Deterministic provider for dev/CI (LLM_PROVIDER=mock). Tests push scripted steps; each generate() consumes one.
 * With an empty queue it returns a fixed Vietnamese reply and never calls tools.
 */
export class MockLlmProvider implements LlmProvider {
  private queue: MockStep[] = [];
  readonly requests: LlmRequest[] = [];

  script(...steps: MockStep[]): this {
    this.queue.push(...steps);
    return this;
  }

  reset(): void {
    this.queue = [];
    this.requests.length = 0;
  }

  generate(req: LlmRequest): Promise<LlmResponse> {
    this.requests.push({ ...req, messages: [...req.messages] }); // snapshot: callers keep appending to their array
    const step = this.queue.shift();
    if (step === undefined) {
      return Promise.resolve({
        text: 'Mình là trợ lý mua sắm (chế độ mô phỏng). Bạn muốn tìm sản phẩm gì?',
      });
    }
    if (step instanceof Error) return Promise.reject(step);
    return Promise.resolve(typeof step === 'function' ? step(req) : step);
  }
}
