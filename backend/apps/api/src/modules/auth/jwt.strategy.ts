import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthUser, JwtPayload } from '../../common/types/auth.types';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  // Role comes from the SIGNED token, never from the request body. Refresh tokens are not accepted here.
  validate(payload: JwtPayload): AuthUser {
    if (payload.typ !== 'access' || !payload.role)
      throw new UnauthorizedException();
    return { id: payload.sub, role: payload.role };
  }
}
