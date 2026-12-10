import { NestFactory } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { Logger } from '@nestjs/common';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  // rawBody: true keeps req.rawBody for the payment-callback HMAC (later day).
  const app = await NestFactory.create(AppModule, { rawBody: true });
  const config = app.get(ConfigService);
  configureApp(app, config.getOrThrow<string>('CORS_ORIGIN'));

  const port = config.get<number>('PORT', 3000);
  await app.listen(port);
  Logger.log(`API:  http://localhost:${port}/api/v1/health`, 'Bootstrap');
  Logger.log(`Docs: http://localhost:${port}/docs`, 'Bootstrap');
}
void bootstrap();
