import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AllowInactiveShop } from '../decorators/allow-inactive-shop.decorator';
import { SellerGuard } from './seller.guard';

class Probe {
  create() {}
  @AllowInactiveShop() viewOnly() {}
}

function ctxFor(handler: () => void, req: Record<string, unknown>): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

describe('SellerGuard', () => {
  const findUnique = jest.fn();
  const guard = new SellerGuard(new Reflector(), { sellerProfile: { findUnique } } as never);
  const shop = (status: string) => ({ id: 's1', userId: 'u1', shopName: 'Shop', province: 'Hà Nội', status });
  const user = { id: 'u1', role: 'seller' };

  beforeEach(() => findUnique.mockReset());

  it.each(['customer', 'admin'])('rejects role %s with 403 before touching the DB', async (role) => {
    await expect(guard.canActivate(ctxFor(Probe.prototype.create, { user: { id: 'u1', role } }))).rejects.toThrow(ForbiddenException);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it('rejects a seller token with no shop row: 403 SHOP_NOT_FOUND', async () => {
    findUnique.mockResolvedValue(null);
    await expect(guard.canActivate(ctxFor(Probe.prototype.create, { user }))).rejects.toMatchObject({
      status: 403,
      response: { code: 'SHOP_NOT_FOUND' },
    });
  });

  it.each(['pending', 'locked'])('a %s shop cannot use an active-only endpoint: 403 SHOP_NOT_ACTIVE', async (status) => {
    findUnique.mockResolvedValue(shop(status));
    await expect(guard.canActivate(ctxFor(Probe.prototype.create, { user }))).rejects.toMatchObject({
      status: 403,
      response: { code: 'SHOP_NOT_ACTIVE' },
    });
  });

  it('an active shop passes and is attached as req.seller', async () => {
    findUnique.mockResolvedValue(shop('active'));
    const req: Record<string, unknown> = { user };
    await expect(guard.canActivate(ctxFor(Probe.prototype.create, req))).resolves.toBe(true);
    expect(req.seller).toEqual({ id: 's1', userId: 'u1', shopName: 'Shop', province: 'Hà Nội', status: 'active' });
  });

  it('@AllowInactiveShop() lets a pending/locked shop through', async () => {
    findUnique.mockResolvedValue(shop('locked'));
    await expect(guard.canActivate(ctxFor(Probe.prototype.viewOnly, { user }))).resolves.toBe(true);
  });
});
