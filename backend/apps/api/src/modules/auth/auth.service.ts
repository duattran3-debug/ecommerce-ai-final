import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService, JwtSignOptions } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { createHash, randomUUID, timingSafeEqual } from 'crypto';
import { AppException } from '../../common/errors/app.exception';
import { JwtPayload, UserRole } from '../../common/types/auth.types';
import { PrismaService } from '../../prisma/prisma.service';
import { PUBLIC_USER_SELECT } from '../users/user.select';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';
import { RegisterDto } from './dto/register.dto';

export const BCRYPT_COST = 10;
export const REFRESH_TTL = '7d';

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

// A refresh token is high-entropy, so a fast SHA-256 is right (bcrypt would also truncate a JWT at 72 bytes).
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');
const safeEqual = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

@Injectable()
export class AuthService {
  // Compared against when the email is unknown, so "no such user" costs the same time as "wrong password".
  private static dummyHash?: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(dto: RegisterDto) {
    const exists = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });
    if (exists)
      throw new AppException(409, 'EMAIL_TAKEN', 'Email is already registered');

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_COST);
    // role is ALWAYS customer; the empty cart is created in the same write.
    return this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        fullName: dto.fullName,
        phone: dto.phone ?? null,
        role: 'customer',
        cart: { create: {} },
      },
      select: PUBLIC_USER_SELECT,
    });
  }

  async login(dto: LoginDto): Promise<AuthTokens> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    AuthService.dummyHash ??= await bcrypt.hash('dummy-password', BCRYPT_COST);
    const ok = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? AuthService.dummyHash,
    );
    if (!user || !ok)
      throw new AppException(
        401,
        'INVALID_CREDENTIALS',
        'Email or password is incorrect',
      );
    // Checked only after the password is right, so a stranger cannot probe which accounts are locked.
    if (user.status !== 'active')
      throw new AppException(403, 'ACCOUNT_LOCKED', 'This account is locked');
    return this.issueTokens(user.id, user.role as UserRole);
  }

  async refresh(dto: RefreshDto): Promise<AuthTokens> {
    const invalid = () =>
      new AppException(
        401,
        'INVALID_REFRESH_TOKEN',
        'Refresh token is invalid or expired',
      );
    let payload: JwtPayload;
    try {
      payload = await this.jwt.verifyAsync<JwtPayload>(dto.refreshToken);
    } catch {
      throw invalid();
    }
    if (payload.typ !== 'refresh') throw invalid();

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
    });
    // Only the latest refresh token is valid (rotation): an old or stolen-and-replaced one fails here.
    if (
      !user?.refreshTokenHash ||
      !safeEqual(sha256(dto.refreshToken), user.refreshTokenHash)
    )
      throw invalid();
    if (user.status !== 'active')
      throw new AppException(403, 'ACCOUNT_LOCKED', 'This account is locked');

    // Role and status are re-read from the DB, so demotions and locks take effect at the next refresh.
    return this.issueTokens(user.id, user.role as UserRole);
  }

  async logout(userId: string): Promise<void> {
    await this.prisma.user.updateMany({
      where: { id: userId },
      data: { refreshTokenHash: null },
    });
  }

  async issueTokens(userId: string, role: UserRole): Promise<AuthTokens> {
    const accessPayload: JwtPayload = { sub: userId, role, typ: 'access' };
    const refreshPayload: JwtPayload = {
      sub: userId,
      typ: 'refresh',
      jti: randomUUID(),
    };
    const accessToken = await this.jwt.signAsync(accessPayload, {
      expiresIn: this.config.getOrThrow<string>(
        'JWT_EXPIRES_IN',
      ) as JwtSignOptions['expiresIn'],
    });
    const refreshToken = await this.jwt.signAsync(refreshPayload, {
      expiresIn: REFRESH_TTL as JwtSignOptions['expiresIn'],
    });
    await this.prisma.user.update({
      where: { id: userId },
      data: { refreshTokenHash: sha256(refreshToken) },
    });
    return { accessToken, refreshToken };
  }
}
