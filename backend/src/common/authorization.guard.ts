import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { SessionService } from '../modules/auth/session.service';
import { ContextRequest, ROUTE_CREDENTIAL, RouteCredential } from './http';
import { authenticatedContext, ProtectedPolicy, PROTECTED_POLICY, requireBusinessOnboarding, requirePermissions } from './authorization-policy';

export function bearerToken(headers: string[], authorization: unknown) {
  let count = 0;
  for (let i = 0; i < headers.length; i += 2) {
    if (headers[i].toLowerCase() === 'authorization') count++;
  }
  if (count > 1 || typeof authorization !== 'string' || authorization.length > 4096) throw new UnauthorizedException();
  const match = /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(authorization);
  if (!match || match[0] !== authorization) throw new UnauthorizedException();
  return match[1];
}

function credential(reflector: Reflector, context: ExecutionContext) {
  const mode = reflector.getAllAndOverride<RouteCredential>(ROUTE_CREDENTIAL, [context.getHandler(), context.getClass()]);
  if (mode !== undefined && mode !== 'public' && mode !== 'email-token' && mode !== 'refresh-cookie') {
    throw new UnauthorizedException();
  }
  if (mode && reflector.getAllAndOverride(PROTECTED_POLICY, [context.getHandler(), context.getClass()])) {
    throw new ForbiddenException();
  }
  return mode;
}

@Injectable()
export class AccessJwtGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly sessions: SessionService) {}

  async canActivate(context: ExecutionContext) {
    if (credential(this.reflector, context)) return true;
    const request = context.switchToHttp().getRequest<ContextRequest>();
    const token = bearerToken(request.rawHeaders, request.headers.authorization);
    const principal = await this.sessions.validateAccess(token);
    Object.defineProperty(request.pointpal, 'actor', {
      value: authenticatedContext(principal, request.pointpal.correlationId),
      enumerable: true, writable: false, configurable: false,
    });
    return true;
  }
}

@Injectable()
export class AuthorizationGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext) {
    if (credential(this.reflector, context)) return true;
    const actor = context.switchToHttp().getRequest<ContextRequest>().pointpal.actor;
    if (!actor) throw new UnauthorizedException();
    const policy = this.reflector.getAllAndOverride<ProtectedPolicy>(PROTECTED_POLICY, [context.getHandler(), context.getClass()]);
    requirePermissions(actor, policy);
    if (policy?.scope === 'business') requireBusinessOnboarding(actor);
    return true;
  }
}
