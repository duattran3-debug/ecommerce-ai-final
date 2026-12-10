import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CartModule } from '../cart/cart.module';
import { CatalogModule } from '../catalog/catalog.module';
import { AiChatService } from './ai-chat.service';
import { AiController } from './ai.controller';
import { createLlmProvider } from './llm/llm.factory';
import { LLM_PROVIDER } from './llm/llm.types';
import { AI_RATE_COUNTER, RedisRateCounter } from './rate-limit/rate-counter';
import { ToolRegistry } from './tools/tool-registry';

@Module({
  imports: [CatalogModule, CartModule],
  controllers: [AiController],
  providers: [
    {
      provide: LLM_PROVIDER,
      inject: [ConfigService],
      useFactory: createLlmProvider,
    },
    {
      provide: AI_RATE_COUNTER,
      inject: [ConfigService],
      useFactory: (c: ConfigService) =>
        new RedisRateCounter(c.getOrThrow<string>('REDIS_URL')),
    },
    ToolRegistry,
    AiChatService,
  ],
  exports: [LLM_PROVIDER, ToolRegistry, AiChatService],
})
export class AiModule {}
