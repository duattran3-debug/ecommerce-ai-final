import { INestApplication, ValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { RealtimeIoAdapter } from './modules/realtime/realtime.adapter';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

export const BODY_LIMIT = '100kb';

// Shared by main.ts and e2e tests so tests run against the real configuration.
export function configureApp(app: INestApplication, corsOrigin: string): void {
  app.setGlobalPrefix('api/v1');
  const express = app as NestExpressApplication;
  express.useBodyParser('json', { limit: BODY_LIMIT }); // explicit 100kb cap (rawBody for the payment HMAC is kept)
  express.useBodyParser('urlencoded', { limit: BODY_LIMIT, extended: true });
  app.use(helmet());
  app.enableCors({
    origin: corsOrigin.split(',').map((o) => o.trim()),
    credentials: true,
  });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useWebSocketAdapter(new RealtimeIoAdapter(app, corsOrigin));
  app.enableShutdownHooks();

  const doc = new DocumentBuilder()
    .setTitle('E-commerce AI API')
    .setDescription(
      'Multi-vendor e-commerce backend with AI shopping assistant',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  // /docs sits outside the api/v1 prefix on purpose.
  SwaggerModule.setup('docs', app, SwaggerModule.createDocument(app, doc));
}
