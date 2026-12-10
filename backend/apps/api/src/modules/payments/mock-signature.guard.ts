import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { verifySignature } from './mock-signature';

/**
 * The callback has no user session: the HMAC of the raw body IS the authentication.
 * Runs as a guard, i.e. BEFORE body validation and before any DB access, so a forged request learns nothing.
 */
@Injectable()
export class MockSignatureGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<Request & { rawBody?: Buffer }>();
    const secret = this.config.getOrThrow<string>('PAYMENT_MOCK_SECRET');
    const header = req.headers['x-signature'];
    const signature = Array.isArray(header) ? header[0] : header;
    if (!req.rawBody || !verifySignature(req.rawBody, signature, secret)) {
      throw new UnauthorizedException('Invalid signature');
    }
    return true;
  }
}
