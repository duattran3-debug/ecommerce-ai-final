/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-argument */
import { Controller, Get, INestApplication, Query } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { HttpException } from '@nestjs/common';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { PrismaService } from '../src/prisma/prisma.service';
import { PaginationDto } from '../src/common/dto/pagination.dto';

// Throwaway controller to exercise the global pipe/filter without business modules.
@Controller('_probe')
class ProbeController {
  @Get('page')
  page(@Query() q: PaginationDto) {
    return { page: q.page, limit: q.limit, skip: q.skip };
  }
  @Get('p2002')
  p2002() {
    throw Object.assign(new Error('dup'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2002',
    });
  }
  @Get('p2025')
  p2025() {
    throw Object.assign(new Error('nf'), {
      name: 'PrismaClientKnownRequestError',
      code: 'P2025',
    });
  }
  @Get('custom')
  custom() {
    throw new HttpException(
      { code: 'ACCOUNT_LOCKED', message: 'locked', details: null },
      403,
    );
  }
  @Get('boom')
  boom() {
    throw new Error('secret internals');
  }
}

describe('Day 1 skeleton (e2e)', () => {
  let app: INestApplication;
  let dbUp = true;

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: 'postgresql://x',
      REDIS_URL: 'redis://x',
      JWT_SECRET: 's',
      JWT_EXPIRES_IN: '15m',
      CORS_ORIGIN: 'http://localhost:5173',
      PAYMENT_MOCK_SECRET: 'p',
      LLM_PROVIDER: 'mock',
    });
    const mod = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [ProbeController],
    })
      .overrideProvider(PrismaService)
      .useValue({
        $queryRaw: () =>
          dbUp
            ? Promise.resolve([{ '?column?': 1 }])
            : Promise.reject(new Error('down')),
      })
      .compile();
    app = mod.createNestApplication({ rawBody: true });
    configureApp(app, 'http://localhost:5173');
    await app.init();
  });

  afterAll(() => app.close());

  it('GET /api/v1/health -> ok/up', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);
    expect(res.body).toEqual({ status: 'ok', db: 'up' });
  });

  it('health returns 503 DB_DOWN when the DB is unreachable', async () => {
    dbUp = false;
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(503);
    expect(res.body.code).toBe('DB_DOWN');
    dbUp = true;
  });

  it('serves Swagger UI at /docs and the JSON with bearer auth', async () => {
    await request(app.getHttpServer()).get('/docs').expect(200);
    const res = await request(app.getHttpServer())
      .get('/docs-json')
      .expect(200);
    expect(res.body.components.securitySchemes.bearer).toBeDefined();
    expect(res.body.paths['/api/v1/health']).toBeDefined();
  });

  it('sets helmet headers and CORS for the configured origin', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/health')
      .set('Origin', 'http://localhost:5173');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['access-control-allow-origin']).toBe(
      'http://localhost:5173',
    );
  });

  it('PaginationDto defaults, bounds and coercion', async () => {
    const ok = await request(app.getHttpServer())
      .get('/api/v1/_probe/page')
      .expect(200);
    expect(ok.body).toEqual({ page: 1, limit: 20, skip: 0 });
    const q = await request(app.getHttpServer())
      .get('/api/v1/_probe/page?page=3&limit=100')
      .expect(200);
    expect(q.body).toEqual({ page: 3, limit: 100, skip: 200 });
    const bad = await request(app.getHttpServer())
      .get('/api/v1/_probe/page?limit=101')
      .expect(400);
    expect(bad.body.code).toBe('VALIDATION_ERROR');
    expect(Array.isArray(bad.body.details)).toBe(true);
    await request(app.getHttpServer())
      .get('/api/v1/_probe/page?page=0')
      .expect(400);
    await request(app.getHttpServer())
      .get('/api/v1/_probe/page?foo=1')
      .expect(400); // forbidNonWhitelisted
  });

  it('filter maps errors to { code, message, details }', async () => {
    const s = request(app.getHttpServer());
    expect((await s.get('/api/v1/_probe/p2002')).status).toBe(409);
    expect((await s.get('/api/v1/_probe/p2025')).status).toBe(404);
    const custom = await s.get('/api/v1/_probe/custom').expect(403);
    expect(custom.body).toEqual({
      code: 'ACCOUNT_LOCKED',
      message: 'locked',
      details: null,
    });
    const nf = await s.get('/api/v1/nope').expect(404);
    expect(nf.body.code).toBe('NOT_FOUND');
    const boom = await s.get('/api/v1/_probe/boom').expect(500);
    expect(boom.body).toEqual({
      code: 'INTERNAL_ERROR',
      message: 'Internal server error',
      details: null,
    });
  });
});
