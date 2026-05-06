import { Injectable, CanActivate, ExecutionContext, UnauthorizedException, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ApiKeyService } from '../services/api-key.service';

/**
 * Decorator key for required permissions on a route.
 * Usage: @SetMetadata('requiredPermissions', ['verification:create'])
 */
export const PERMISSIONS_KEY = 'requiredPermissions';

/**
 * Map of route patterns to required permissions.
 * Used when permissions aren't set via @SetMetadata decorator.
 */
const ROUTE_PERMISSION_MAP: Record<string, string[]> = {
  'POST /verify': ['verification:create'],
  'POST /workflows/*/verify': ['verification:create'],
  'GET /verifications': ['verification:read'],
  'GET /verifications/*': ['verification:read'],
};

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(
    private readonly apiKeyService: ApiKeyService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const authHeader = request.headers.authorization;

    if (!authHeader) {
      throw new UnauthorizedException('API key required. Use Authorization: Bearer sk_xxx');
    }

    // Extract key from "Bearer sk_xxx" format
    const [type, key] = authHeader.split(' ');
    if (type !== 'Bearer' || !key) {
      throw new UnauthorizedException('Invalid authorization format. Use Authorization: Bearer sk_xxx');
    }

    const validation = await this.apiKeyService.validate(key);

    if (!validation.valid) {
      throw new UnauthorizedException('Invalid or revoked API key');
    }

    // Attach tenant context and key info to request
    request.tenantId = validation.tenantId;
    request.apiKeyId = validation.keyId;
    request.apiKeyEnvironment = validation.environment;
    request.apiKeyPermissions = validation.permissions;

    // Check permissions
    const requiredPermissions = this.getRequiredPermissions(context, request);
    if (requiredPermissions.length > 0 && validation.permissions) {
      const hasPermission = requiredPermissions.every(
        (perm) => validation.permissions!.includes(perm)
      );
      if (!hasPermission) {
        throw new ForbiddenException(
          `API key lacks required permissions: ${requiredPermissions.join(', ')}`
        );
      }
    }

    return true;
  }

  /**
   * Determine required permissions from decorator metadata or route mapping
   */
  private getRequiredPermissions(context: ExecutionContext, request: any): string[] {
    // First check decorator metadata
    const decoratorPerms = this.reflector.getAllAndOverride<string[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (decoratorPerms && decoratorPerms.length > 0) {
      return decoratorPerms;
    }

    // Fall back to route-based permission mapping
    const method = request.method;
    const path = request.route?.path || request.path || '';

    for (const [pattern, perms] of Object.entries(ROUTE_PERMISSION_MAP)) {
      const [routeMethod, routePath] = pattern.split(' ');
      if (method === routeMethod) {
        const regex = new RegExp('^' + routePath.replace(/\*/g, '[^/]+') + '$');
        if (regex.test(path)) {
          return perms;
        }
      }
    }

    return [];
  }
}
