import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash } from 'crypto';
import { AuthService } from './auth.service';

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

describe('AuthService', () => {
  let user: {
    findUnique: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    updateMany: jest.Mock;
  };
  let service: AuthService;
  let jwt: JwtService;
  let goodHash: string;

  beforeAll(async () => {
    goodHash = await bcrypt.hash('correct-password', 10);
  });

  beforeEach(() => {
    user = {
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    };
    jwt = new JwtService({ secret: 'test-secret' });
    const config = { getOrThrow: () => '15m' } as unknown as ConfigService;
    service = new AuthService({ user } as never, jwt, config);
  });

  const dbUser = (over: Record<string, unknown> = {}) => ({
    id: 'u1',
    email: 'a@b.test',
    passwordHash: goodHash,
    role: 'customer',
    status: 'active',
    refreshTokenHash: null,
    ...over,
  });

  describe('register', () => {
    it('rejects a duplicate email with 409 EMAIL_TAKEN', async () => {
      user.findUnique.mockResolvedValue({ id: 'x' });
      await expect(
        service.register({
          email: 'a@b.test',
          password: 'password1',
          fullName: 'A',
        }),
      ).rejects.toMatchObject({
        status: 409,
        response: { code: 'EMAIL_TAKEN' },
      });
      expect(user.create).not.toHaveBeenCalled();
    });

    it('always creates a customer with a hashed password and an empty cart', async () => {
      user.findUnique.mockResolvedValue(null);
      user.create.mockResolvedValue({ id: 'u1' });
      await service.register({
        email: 'a@b.test',
        password: 'password1',
        fullName: 'A',
      });
      const { data } = user.create.mock.calls[0][0] as {
        data: Record<string, unknown>;
      };
      expect(data.role).toBe('customer');
      expect(data.cart).toEqual({ create: {} });
      expect(data.passwordHash).not.toBe('password1');
      expect(
        await bcrypt.compare('password1', data.passwordHash as string),
      ).toBe(true);
    });
  });

  describe('login', () => {
    it('unknown email -> 401 INVALID_CREDENTIALS', async () => {
      user.findUnique.mockResolvedValue(null);
      await expect(
        service.login({ email: 'no@b.test', password: 'whatever1' }),
      ).rejects.toMatchObject({
        status: 401,
        response: { code: 'INVALID_CREDENTIALS' },
      });
    });

    it('wrong password -> 401 (same error as unknown email)', async () => {
      user.findUnique.mockResolvedValue(dbUser());
      await expect(
        service.login({ email: 'a@b.test', password: 'wrong-password' }),
      ).rejects.toMatchObject({
        status: 401,
        response: { code: 'INVALID_CREDENTIALS' },
      });
    });

    it('locked account with the right password -> 403 ACCOUNT_LOCKED', async () => {
      user.findUnique.mockResolvedValue(dbUser({ status: 'locked' }));
      await expect(
        service.login({ email: 'a@b.test', password: 'correct-password' }),
      ).rejects.toMatchObject({
        status: 403,
        response: { code: 'ACCOUNT_LOCKED' },
      });
    });

    it('locked account with a WRONG password still says 401 (does not reveal the lock)', async () => {
      user.findUnique.mockResolvedValue(dbUser({ status: 'locked' }));
      await expect(
        service.login({ email: 'a@b.test', password: 'wrong-password' }),
      ).rejects.toMatchObject({ status: 401 });
    });

    it('success returns tokens and stores only a HASH of the refresh token', async () => {
      user.findUnique.mockResolvedValue(dbUser());
      const tokens = await service.login({
        email: 'a@b.test',
        password: 'correct-password',
      });
      expect(jwt.decode(tokens.accessToken)).toMatchObject({
        sub: 'u1',
        role: 'customer',
        typ: 'access',
      });
      expect(jwt.decode(tokens.refreshToken)).toMatchObject({
        sub: 'u1',
        typ: 'refresh',
      });
      const stored = (
        user.update.mock.calls[0][0] as { data: { refreshTokenHash: string } }
      ).data.refreshTokenHash;
      expect(stored).toBe(sha256(tokens.refreshToken));
      expect(stored).not.toBe(tokens.refreshToken);
    });
  });

  describe('refresh', () => {
    it('rejects an access token used as a refresh token', async () => {
      const access = await jwt.signAsync({
        sub: 'u1',
        role: 'customer',
        typ: 'access',
      });
      await expect(
        service.refresh({ refreshToken: access }),
      ).rejects.toMatchObject({ status: 401 });
    });

    it('rejects garbage', async () => {
      await expect(
        service.refresh({ refreshToken: 'a.b.c' }),
      ).rejects.toMatchObject({ status: 401 });
    });

    it('rejects a token that is not the latest stored one', async () => {
      const t = await jwt.signAsync({ sub: 'u1', typ: 'refresh', jti: '1' });
      user.findUnique.mockResolvedValue(
        dbUser({ refreshTokenHash: sha256('some-other-token') }),
      );
      await expect(service.refresh({ refreshToken: t })).rejects.toMatchObject({
        status: 401,
      });
    });

    it('rotates: valid token -> new pair with the role re-read from the DB', async () => {
      const t = await jwt.signAsync({ sub: 'u1', typ: 'refresh', jti: '1' });
      user.findUnique.mockResolvedValue(
        dbUser({ role: 'seller', refreshTokenHash: sha256(t) }),
      );
      const next = await service.refresh({ refreshToken: t });
      expect(jwt.decode(next.accessToken)).toMatchObject({ role: 'seller' });
      expect(next.refreshToken).not.toBe(t);
    });

    it('locked user -> 403 ACCOUNT_LOCKED', async () => {
      const t = await jwt.signAsync({ sub: 'u1', typ: 'refresh', jti: '1' });
      user.findUnique.mockResolvedValue(
        dbUser({ status: 'locked', refreshTokenHash: sha256(t) }),
      );
      await expect(service.refresh({ refreshToken: t })).rejects.toMatchObject({
        status: 403,
        response: { code: 'ACCOUNT_LOCKED' },
      });
    });
  });

  it('logout clears the stored refresh token hash', async () => {
    await service.logout('u1');
    expect(user.updateMany).toHaveBeenCalledWith({
      where: { id: 'u1' },
      data: { refreshTokenHash: null },
    });
  });
});
