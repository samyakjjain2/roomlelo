import {
  ForbiddenException,
  Injectable,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@roomrenter/contracts';
import { ROLES_KEY } from './auth.decorators';
import type { AccessTokenPayload } from './token.util';

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<UserRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!requiredRoles || requiredRoles.length === 0) return true;

    const req = context.switchToHttp().getRequest<{ user?: AccessTokenPayload }>();
    const user = req.user;
    if (!user) {
      throw new ForbiddenException({
        code: 'RBAC_UNAUTHENTICATED',
        message: 'Authentication required for this resource',
      });
    }

    const hasRole = requiredRoles.some(
      (role) => user.activeRole === role || user.roles.includes(role),
    );
    if (!hasRole) {
      throw new ForbiddenException({
        code: 'RBAC_FORBIDDEN',
        message: `Requires one of roles: ${requiredRoles.join(', ')}`,
      });
    }
    return true;
  }
}
