import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  resolveJwtAccessSecret,
  verifyAccessJwt,
  type AccessTokenPayload,
} from './token.util';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: AccessTokenPayload;
    }>();

    const authHeader = req.headers.authorization;
    const match = authHeader?.match(/^\s*Bearer\s+(\S+)\s*$/i);
    if (!match) {
      throw new UnauthorizedException({
        code: 'AUTH_TOKEN_MISSING',
        message: 'Missing Bearer access token',
      });
    }

    const token = match[1]!;
    const secret = resolveJwtAccessSecret(
      this.config.get<string>('JWT_ACCESS_SECRET'),
    );

    const payload = verifyAccessJwt(token, secret);
    if (!payload) {
      throw new UnauthorizedException({
        code: 'AUTH_TOKEN_INVALID',
        message: 'Access token is invalid or expired',
      });
    }

    req.user = payload;
    return true;
  }
}
