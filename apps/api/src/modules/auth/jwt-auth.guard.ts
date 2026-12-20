import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { verifyAccessJwt, type AccessTokenPayload } from './token.util';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: AccessTokenPayload;
    }>();

    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'AUTH_TOKEN_MISSING',
        message: 'Missing Bearer access token',
      });
    }

    const token = authHeader.slice(7).trim();
    const secret =
      this.config.get<string>('JWT_ACCESS_SECRET') ??
      'dev_access_secret_replace_with_32_plus_chars';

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
