import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { RequestUser, Role } from '../../users/interfaces/user.interface';

interface JwtPayload {
  sub: string;
  email?: string;
  role?: string;
  roles?: string[];
}

const VALID_ROLES = new Set<Role>(['ADMIN', 'ORGANIZER', 'STUDENT']);

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(config: ConfigService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_ACCESS_SECRET'),
      algorithms: ['HS256'],
    });
  }

  async validate(payload: JwtPayload): Promise<RequestUser> {
    const rawRole = (payload.role ?? payload.roles?.[0] ?? '').toUpperCase();
    if (!VALID_ROLES.has(rawRole as Role)) {
      throw new UnauthorizedException('Invalid role in token payload');
    }

    return {
      id: payload.sub,
      role: rawRole as Role,
    };
  }
}
