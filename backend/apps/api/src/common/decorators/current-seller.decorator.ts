import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { SellerContext } from '../types/seller.types';

export const CurrentSeller = createParamDecorator((_data: unknown, ctx: ExecutionContext): SellerContext => {
  const req = ctx.switchToHttp().getRequest<Request & { seller: SellerContext }>();
  return req.seller;
});
