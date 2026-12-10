import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  MomoNotification,
  verifyMomoNotificationSignature,
} from './momo-signature';

@Injectable()
export class MomoSignatureGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const enabled = this.config.get<string>('MOMO_ENABLED') === 'true';
    const request = context.switchToHttp().getRequest<{
      body?: Partial<MomoNotification>;
    }>();
    const body = request.body;
    if (
      !enabled ||
      !body ||
      typeof body.partnerCode !== 'string' ||
      typeof body.orderId !== 'string' ||
      typeof body.requestId !== 'string' ||
      typeof body.amount !== 'number' ||
      typeof body.orderInfo !== 'string' ||
      typeof body.orderType !== 'string' ||
      typeof body.transId !== 'number' ||
      typeof body.resultCode !== 'number' ||
      typeof body.message !== 'string' ||
      typeof body.payType !== 'string' ||
      typeof body.responseTime !== 'number' ||
      typeof body.extraData !== 'string' ||
      typeof body.signature !== 'string' ||
      body.partnerCode !== this.config.get<string>('MOMO_PARTNER_CODE')
    ) {
      throw new UnauthorizedException('Invalid MoMo notification');
    }

    const valid = verifyMomoNotificationSignature(
      this.config.getOrThrow<string>('MOMO_ACCESS_KEY'),
      this.config.getOrThrow<string>('MOMO_SECRET_KEY'),
      body as MomoNotification,
    );
    if (!valid) throw new UnauthorizedException('Invalid MoMo signature');
    return true;
  }
}
