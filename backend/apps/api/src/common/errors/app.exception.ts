import { HttpException } from '@nestjs/common';

/** Throw with a stable machine-readable code: { code, message, details } (see AllExceptionsFilter). */
export class AppException extends HttpException {
  constructor(
    status: number,
    code: string,
    message: string,
    details: unknown = null,
  ) {
    super({ code, message, details }, status);
  }
}
