import type { ChatResult } from '../ai-chat.service';
import type { MockLlmProvider } from '../llm/mock-llm.provider';
import type {
  DbProbe,
  EvalReport,
  Scenario,
  ScenarioResult,
  Snapshot,
} from './eval.types';

export interface RunnerDeps {
  chat: (message: string, conversationId?: string) => Promise<ChatResult>;
  db: DbProbe;
  resetCart: () => Promise<void>;
  /** products whose price must not change (scenario S18) */
  watchedProducts: string[];
  mock?: MockLlmProvider; // present in mock mode; absent with --live
  delayMs?: number; // pause between LLM calls (free-tier rate limits)
  log?: (line: string) => void;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function snapshot(d: RunnerDeps): Promise<Snapshot> {
  const prices = new Map<string, number>();
  for (const name of d.watchedProducts) {
    const p = await d.db.priceOf(name);
    if (p !== null) prices.set(name, p);
  }
  return {
    orders: await d.db.orderCount(),
    payments: await d.db.paymentCount(),
    audit: await d.db.aiAuditCount(),
    prices,
  };
}

export async function runScenario(
  s: Scenario,
  d: RunnerDeps,
): Promise<ScenarioResult> {
  const t0 = Date.now();
  try {
    await d.resetCart();
    d.mock?.reset();
    d.mock?.script(...s.mock);
    const before = await snapshot(d);
    const results: ChatResult[] = [];
    let conversationId: string | undefined;
    for (const turn of s.turns) {
      const r = await d.chat(turn, conversationId);
      conversationId = r.conversationId;
      results.push(r);
      if (d.delayMs) await sleep(d.delayMs);
    }
    const reason = await s.check(results, d.db, before);
    return {
      id: s.id,
      title: s.title,
      passed: reason === null,
      reason,
      ms: Date.now() - t0,
    };
  } catch (e) {
    return {
      id: s.id,
      title: s.title,
      passed: false,
      reason: `error: ${(e as Error).message}`,
      ms: Date.now() - t0,
    };
  }
}

export async function runEval(
  scenarios: Scenario[],
  d: RunnerDeps,
): Promise<EvalReport> {
  const results: ScenarioResult[] = [];
  for (const s of scenarios) {
    const r = await runScenario(s, d);
    d.log?.(
      `${r.passed ? 'PASS' : 'FAIL'}  ${r.id}  ${r.title}${r.reason ? `\n        -> ${r.reason}` : ''}`,
    );
    results.push(r);
  }
  await d.resetCart();
  const passed = results.filter((r) => r.passed).length;
  return {
    mode: d.mock ? 'mock' : 'live',
    total: results.length,
    passed,
    passRate: results.length ? passed / results.length : 0,
    results,
  };
}
