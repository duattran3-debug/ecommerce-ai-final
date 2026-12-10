import { ConfigService } from '@nestjs/config';
import { GeminiLlmProvider } from './gemini-llm.provider';
import { LlmError, LlmProvider } from './llm.types';
import { MockLlmProvider } from './mock-llm.provider';

/** Chooses the provider from env LLM_PROVIDER. Only 'mock' and 'gemini' are implemented; env validation already guarantees key+model for real ones. */
export function createLlmProvider(config: ConfigService): LlmProvider {
  const kind = config.getOrThrow<string>('LLM_PROVIDER');
  if (kind === 'mock') return new MockLlmProvider();
  if (kind === 'gemini') {
    return new GeminiLlmProvider(
      config.getOrThrow<string>('LLM_API_KEY'),
      config.getOrThrow<string>('LLM_MODEL'),
    );
  }
  throw new LlmError(
    `LLM_PROVIDER=${kind} is not implemented yet (use mock or gemini)`,
  );
}
