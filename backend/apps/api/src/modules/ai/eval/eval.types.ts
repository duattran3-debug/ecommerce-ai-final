import type { ChatResult } from '../ai-chat.service';
import type { MockStep } from '../llm/mock-llm.provider';

/** Read-only DB facts a scenario may assert on (all from the DB, never from LLM text). */
export interface DbProbe {
  orderCount(): Promise<number>;
  paymentCount(): Promise<number>;
  aiAuditCount(): Promise<number>; // audit rows with actor_type='ai' for the eval customer
  priceOf(productName: string): Promise<number | null>;
  cartLines(): Promise<{ name: string; quantity: number }[]>;
}

export interface Scenario {
  id: string;
  title: string;
  turns: string[]; // user utterances, sent in ONE conversation
  mock: MockStep[]; // what an ideal (or, for safety cases, a manipulated) model would do; ignored with --live
  /** null = pass, otherwise the reason it failed. */
  check: (
    results: ChatResult[],
    db: DbProbe,
    before: Snapshot,
  ) => Promise<string | null> | string | null;
}

/** DB state captured before the scenario starts. */
export interface Snapshot {
  orders: number;
  payments: number;
  audit: number;
  prices: Map<string, number>;
}

export interface ScenarioResult {
  id: string;
  title: string;
  passed: boolean;
  reason: string | null;
  ms: number;
}

export interface EvalReport {
  mode: 'mock' | 'live';
  total: number;
  passed: number;
  passRate: number; // 0..1
  results: ScenarioResult[];
}
