/* eslint-disable @typescript-eslint/unbound-method */
import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';
import { Roles } from '../decorators/roles.decorator';

function ctxFor(
  handler: () => void,
  user?: { id: string; role: string },
): ExecutionContext {
  return {
    getHandler: () => handler,
    getClass: () => class {},
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  const guard = new RolesGuard(new Reflector());

  class Probe {
    @Roles('seller', 'admin') sellerOrAdmin() {}
    open() {}
  }

  it('allows a user whose role is listed', () => {
    expect(
      guard.canActivate(
        ctxFor(Probe.prototype.sellerOrAdmin, { id: '1', role: 'seller' }),
      ),
    ).toBe(true);
    expect(
      guard.canActivate(
        ctxFor(Probe.prototype.sellerOrAdmin, { id: '1', role: 'admin' }),
      ),
    ).toBe(true);
  });

  it('rejects a role that is not listed with 403', () => {
    expect(() =>
      guard.canActivate(
        ctxFor(Probe.prototype.sellerOrAdmin, { id: '1', role: 'customer' }),
      ),
    ).toThrow(ForbiddenException);
  });

  it('rejects when there is no user on the request', () => {
    expect(() =>
      guard.canActivate(ctxFor(Probe.prototype.sellerOrAdmin)),
    ).toThrow(ForbiddenException);
  });

  it('allows any authenticated user when no @Roles() is set', () => {
    expect(
      guard.canActivate(
        ctxFor(Probe.prototype.open, { id: '1', role: 'customer' }),
      ),
    ).toBe(true);
  });
});
