import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

export interface ErrorBody {
  code: string;
  message: string;
  details: unknown;
}

const STATUS_CODES: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'TOO_MANY_REQUESTS',
  503: 'SERVICE_UNAVAILABLE',
};

// Prisma errors are matched by shape, not instanceof, so this file does not
// depend on the generated client.
interface PrismaKnownError {
  name: string;
  code: string;
  meta?: unknown;
}

function isPrismaKnownError(e: unknown): e is PrismaKnownError {
  return (
    typeof e === 'object' &&
    e !== null &&
    (e as { name?: string }).name === 'PrismaClientKnownRequestError' &&
    typeof (e as { code?: unknown }).code === 'string'
  );
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.toResponse(exception);
    res.status(status).json(body);
  }

  private toResponse(exception: unknown): { status: number; body: ErrorBody } {
    if (isPrismaKnownError(exception)) {
      if (exception.code === 'P2002') {
        return this.build(
          409,
          'CONFLICT',
          'Resource already exists',
          exception.meta,
        );
      }
      if (exception.code === 'P2025') {
        return this.build(404, 'NOT_FOUND', 'Resource not found', null);
      }
    }

    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const raw = exception.getResponse();
      if (typeof raw === 'string') {
        return this.build(status, STATUS_CODES[status] ?? 'ERROR', raw, null);
      }
      const obj = raw as {
        code?: string;
        message?: string | string[];
        details?: unknown;
      };
      // ValidationPipe gives message: string[] -> use it as details.
      if (Array.isArray(obj.message)) {
        return this.build(
          status,
          'VALIDATION_ERROR',
          'Validation failed',
          obj.message,
        );
      }
      return this.build(
        status,
        obj.code ?? STATUS_CODES[status] ?? 'ERROR',
        obj.message ?? exception.message,
        obj.details ?? null,
      );
    }

    // Errors raised by Express body-parser (before Nest wraps anything): too large / malformed JSON are client errors.
    const parserType = (exception as { type?: unknown } | null)?.type;
    if (parserType === 'entity.too.large') {
      return this.build(
        413,
        'PAYLOAD_TOO_LARGE',
        'Request body is too large',
        null,
      );
    }
    if (
      parserType === 'entity.parse.failed' ||
      parserType === 'encoding.unsupported'
    ) {
      return this.build(400, 'BAD_REQUEST', 'Malformed request body', null);
    }

    this.logger.error(
      exception instanceof Error
        ? (exception.stack ?? exception.message)
        : String(exception),
    );
    return this.build(
      HttpStatus.INTERNAL_SERVER_ERROR,
      'INTERNAL_ERROR',
      'Internal server error',
      null,
    );
  }

  private build(
    status: number,
    code: string,
    message: string,
    details: unknown,
  ) {
    return { status, body: { code, message, details: details ?? null } };
  }
}
