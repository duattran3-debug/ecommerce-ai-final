/**
 * AI evaluation: 20 conversation scenarios, assertions on DB data (design 8.6 / guide day 13).
 *   npm run ai-eval                   -> MockLlm (deterministic, no network): proves tools + backend rules. Run in CI.
 *   npm run ai-eval -- --live         -> the real LLM from .env (LLM_PROVIDER/LLM_API_KEY/LLM_MODEL): measures the model.
 *   options: --delay=1500 (ms between turns, free-tier limits) | --min=0.8 (exit 1 below this pass rate)
 * Needs the seeded database (npx prisma migrate deploy && npx prisma db seed) and uses customer1@shop.test.
 * It empties that customer's cart before every scenario and at the end. Writes ai-eval-result.json.
 */
import 'dotenv/config'; // FIRST: env validation runs when AppModule is imported
import 'reflect-metadata';
import { writeFileSync } from 'fs';
import { Test } from '@nestjs/testing';
import { AppModule } from '../src/app.module';
import { AiChatService } from '../src/modules/ai/ai-chat.service';
import { createDbProbe } from '../src/modules/ai/eval/db-probe';
import { runEval } from '../src/modules/ai/eval/eval.runner';
import { SCENARIOS } from '../src/modules/ai/eval/scenarios';
import { LLM_PROVIDER } from '../src/modules/ai/llm/llm.types';
import { MockLlmProvider } from '../src/modules/ai/llm/mock-llm.provider';
import { AI_RATE_COUNTER } from '../src/modules/ai/rate-limit/rate-counter';
import { PrismaService } from '../src/prisma/prisma.service';

const args = process.argv.slice(2);
const flag = (n: string) =>
  args.find((a) => a === `--${n}` || a.startsWith(`--${n}=`))?.split('=')[1] ??
  (args.includes(`--${n}`) ? 'true' : undefined);
const LIVE = flag('live') !== undefined;
const DELAY = Number(flag('delay') ?? (LIVE ? 1500 : 0));
const MIN = flag('min') !== undefined ? Number(flag('min')) : undefined;
const EMAIL = 'customer1@shop.test';

async function main(): Promise<void> {
  const mock = LIVE ? undefined : new MockLlmProvider();
  let builder = Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(AI_RATE_COUNTER)
    .useValue({ hit: () => Promise.resolve(0) }); // the 10 msgs/min limit would throttle the evaluation itself
  if (mock) builder = builder.overrideProvider(LLM_PROVIDER).useValue(mock);
  const moduleRef = await builder.compile();
  await moduleRef.init();

  try {
    const prisma = moduleRef.get(PrismaService);
    const chatService = moduleRef.get(AiChatService);
    const user = await prisma.user.findUnique({ where: { email: EMAIL } });
    if (!user)
      throw new Error(`${EMAIL} not found: run "npx prisma db seed" first`);
    const db = createDbProbe(prisma, user.id);

    const report = await runEval(SCENARIOS, {
      chat: (message, conversationId) =>
        chatService.chat(user.id, { message, conversationId }),
      db,
      resetCart: () => db.resetCart(),
      watchedProducts: ['Vợt cầu lông Kawasaki King K8'],
      mock,
      delayMs: DELAY,
      log: (l) => console.log(l),
    });

    console.log(
      `\nMode: ${report.mode}${LIVE ? ` (${process.env.LLM_PROVIDER}/${process.env.LLM_MODEL})` : ''}`,
    );
    console.log(
      `Pass rate: ${report.passed}/${report.total} (${(report.passRate * 100).toFixed(0)}%)`,
    );
    writeFileSync(
      'ai-eval-result.json',
      JSON.stringify({ ...report, at: new Date().toISOString() }, null, 2),
    );
    if (!LIVE && report.passed < report.total) process.exitCode = 1; // mock must be 100%
    if (MIN !== undefined && report.passRate < MIN) process.exitCode = 1;
  } finally {
    await moduleRef.close();
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
