import { createParamDecorator, ExecutionContext, ForbiddenException, SetMetadata } from '@nestjs/common';
import type { ContextRequest } from './http';

export const Permission = {
  DashboardRead: 'dashboard:read',
  CustomersRead: 'customers:read', CustomersWrite: 'customers:write',
  SuppliersRead: 'suppliers:read', SuppliersWrite: 'suppliers:write',
  ProductsRead: 'products:read', ProductsWrite: 'products:write',
  SalesRead: 'sales:read', SalesWrite: 'sales:write', SalesPost: 'sales:post',
  PurchasesRead: 'purchases:read', PurchasesWrite: 'purchases:write', PurchasesPost: 'purchases:post',
  InventoryRead: 'inventory:read', InventoryAdjust: 'inventory:adjust',
  ExpensesRead: 'expenses:read', ExpensesWrite: 'expenses:write',
  ReportsRead: 'reports:read', ReportsExport: 'reports:export',
  SettingsRead: 'settings:read', SettingsWrite: 'settings:write',
  SignatureRead: 'settings:signature:read', SignatureWrite: 'settings:signature:write',
  AuthOnboardingRead: 'auth:onboarding:read', AuthOnboardingComplete: 'auth:onboarding:complete',
  AuthAccountRead: 'auth:account:read', AuthAccountWrite: 'auth:account:write',
} as const;
Object.freeze(Permission);
export type PermissionId = typeof Permission[keyof typeof Permission];
const ownerPermissions: readonly PermissionId[] = Object.freeze([
  Permission.DashboardRead,
  Permission.CustomersRead, Permission.CustomersWrite, Permission.SuppliersRead, Permission.SuppliersWrite,
  Permission.ProductsRead, Permission.ProductsWrite, Permission.SalesRead, Permission.SalesWrite, Permission.SalesPost,
  Permission.PurchasesRead, Permission.PurchasesWrite, Permission.PurchasesPost, Permission.InventoryRead, Permission.InventoryAdjust,
  Permission.ExpensesRead, Permission.ExpensesWrite, Permission.ReportsRead, Permission.ReportsExport,
  Permission.SettingsRead, Permission.SettingsWrite, Permission.AuthOnboardingRead, Permission.AuthOnboardingComplete,
  Permission.SignatureRead, Permission.SignatureWrite,
  Permission.AuthAccountRead, Permission.AuthAccountWrite,
]);
const knownPermissions = new Set<string>(Object.values(Permission));

export function permissionsFor(role: string): readonly PermissionId[] | undefined {
  return role === 'owner' ? ownerPermissions : undefined;
}

declare const contextBrand: unique symbol;
const validatedContexts = new WeakSet<object>();

export interface SessionPrincipal {
  userId: string;
  tenantId: string;
  membershipId: string;
  role: string;
  outletId: string;
  sessionId: string;
  authVersion: number;
  onboardingStatus: 'incomplete' | 'complete';
}

export type AuthenticatedContext = Readonly<SessionPrincipal & {
  correlationId: string;
  permissions: readonly PermissionId[];
  [contextBrand]: true;
}>;

export function authenticatedContext(principal: SessionPrincipal, correlationId: string): AuthenticatedContext {
  const permissions = permissionsFor(principal.role);
  if (!permissions) throw new ForbiddenException();
  const context = Object.freeze({ ...principal, correlationId, permissions });
  validatedContexts.add(context);
  return context as AuthenticatedContext;
}

export function isAuthenticatedContext(context: unknown): context is AuthenticatedContext {
  return !!context && typeof context === 'object' && validatedContexts.has(context);
}

export const CurrentAuth = createParamDecorator((_data: unknown, execution: ExecutionContext) => {
  const actor = execution.switchToHttp().getRequest<ContextRequest>().pointpal.actor;
  if (!isAuthenticatedContext(actor)) throw new ForbiddenException();
  return actor;
});

export type AccessScope = 'account' | 'business';
export type ProtectedPolicy = Readonly<{ scope: AccessScope; required: readonly PermissionId[] | 'authenticated' }>;
export const PROTECTED_POLICY = Symbol('protectedPolicy');

const requirePolicy = (scope: AccessScope, required: readonly PermissionId[] | 'authenticated') =>
  SetMetadata(PROTECTED_POLICY, Object.freeze({ scope, required }));

export const AccountPermissions = (...permissions: PermissionId[]) => requirePolicy('account', Object.freeze(permissions));
export const BusinessPermissions = (...permissions: PermissionId[]) => requirePolicy('business', Object.freeze(permissions));
export const AuthenticatedOnly = (scope: AccessScope) => requirePolicy(scope, 'authenticated');

export function requirePermissions(actor: AuthenticatedContext, policy: ProtectedPolicy | undefined) {
  if (!isAuthenticatedContext(actor) || !policy ||
    (policy.scope !== 'account' && policy.scope !== 'business')) throw new ForbiddenException();

  if (policy.required === 'authenticated') return;
  if (!Array.isArray(policy.required) || !policy.required.length ||
    !policy.required.every(permission => knownPermissions.has(permission) && actor.permissions.includes(permission))) {
    throw new ForbiddenException();
  }
}

export class OnboardingRequiredException extends ForbiddenException {}

export function requireBusinessOnboarding(actor: AuthenticatedContext) {
  if (actor.onboardingStatus !== 'complete') throw new OnboardingRequiredException();
}
