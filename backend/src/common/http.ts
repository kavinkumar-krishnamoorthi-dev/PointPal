import { createHash, randomUUID } from 'node:crypto';
import { HttpException, Injectable, Catch, ArgumentsHost, ExecutionContext, CanActivate, SetMetadata, Inject, ForbiddenException, Logger } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigType } from '@nestjs/config';
import { Request, Response, NextFunction } from 'express';
import { AuthenticatedContext, OnboardingRequiredException } from './authorization-policy';
import { pointpalConfig } from '../config/provider';
import { CallHandler, NestInterceptor } from '@nestjs/common';
import { DatabaseUnavailable, failureDiagnostics, requestDiagnostics, TransactionOutcome, WarningWindow } from './failure-diagnostics';
import { DatabaseLifecycle } from '../database/connection-lifecycle';

export type RouteCredential = 'public' | 'email-token' | 'refresh-cookie';
export const ROUTE_CREDENTIAL = Symbol('routeCredential');
export const Public = () => SetMetadata(ROUTE_CREDENTIAL, 'public');
export const EmailTokenAuthenticated = () => SetMetadata(ROUTE_CREDENTIAL, 'email-token');
export const CookieAuthenticated = () => SetMetadata(ROUTE_CREDENTIAL, 'refresh-cookie');
export const COOKIE_CSRF = Symbol('cookieCsrf');
export const CookieCsrf = () => SetMetadata(COOKIE_CSRF, true);

export interface RequestContext {
  correlationId: string;
  transaction?: TransactionOutcome;
  readonly startedAt?: number;
  readonly actor?: AuthenticatedContext;
}
export type ContextRequest = Request & { pointpal: RequestContext };

export function requestContext(req: ContextRequest, res: Response, next: NextFunction) {
  const diagnostic = { correlationId: randomUUID(), startedAt: performance.now(), transaction: 'not-applicable' as TransactionOutcome };
  req.pointpal = diagnostic;
  res.setHeader('X-Correlation-Id', req.pointpal.correlationId);
  requestDiagnostics.run(diagnostic, next);
}

// Only Express's registered template is eligible. Never substitute URL, path or params.
function template(req: ContextRequest) {
  const path = req.route?.path;
  return typeof path === 'string' && /^\/api\/v1\/[a-zA-Z0-9_:/-]{1,160}$/.test(path) ? path : 'unmatched';
}

@Injectable()
export class AvailabilityInterceptor implements NestInterceptor {
  constructor(private readonly database: DatabaseLifecycle) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    // Nest runs origin, bearer and policy guards before dispatching to interceptors.
    const route = template(context.switchToHttp().getRequest<ContextRequest>());
    if (!this.database.available && /^\/api\/v1\/(auth\/|audit\/?$|(?:customers|suppliers|purchases|supplier-payments|products|inventory|settings)(?:\/|$))/.test(route)) throw new DatabaseUnavailable();
    return next.handle();
  }
}

export function allowsCookieAction(origin: unknown, csrf: unknown, trustedOrigin: string) {
  return origin === trustedOrigin && csrf === '1';
}

@Injectable()
export class TrustedOriginGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, @Inject(pointpalConfig.KEY) private readonly config: ConfigType<typeof pointpalConfig>) {}
  canActivate(context: ExecutionContext) {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<RouteCredential>(ROUTE_CREDENTIAL, targets) !== 'refresh-cookie'
      && !this.reflector.getAllAndOverride<boolean>(COOKIE_CSRF, targets)) return true;
    const req = context.switchToHttp().getRequest<Request>();
    if (!allowsCookieAction(req.headers.origin, req.headers['x-pointpal-csrf'], this.config.trustedOrigin)) {
      throw new ForbiddenException();
    }
    return true;
  }
}

const sensitiveKey = /indicativepurchasecost|unitcost|averagecost|referencecost|deltavalue|valueafter|billnumber|valuationdifference|minor$|^reference$|^reason$|^value$|^note$|customer-duplicate|customer-receipt|supplier-duplicate|confirmation|phone|email|address|notes|^name$|^term$|cursor|payment|bank|upi|ifsc|holder|branch|accountnumber|instructions|ciphertext|nonce|keyring|^tag$|^kid$|grant|digest|idempotency|receipt|gstin|password|authorization|cookie|secret|token|credential|mongodb|smtp|sessionid|apikey|privatekey/i;
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === 'object') return Object.fromEntries(
    Object.entries(value).map(([key, field]) => [key, sensitiveKey.test(key) ? '[redacted]' : redact(field)]),
  );
  if (typeof value === 'string' && /(?:mongodb(?:\+srv)?:\/\/|bearer\s|[?&#](?:[^=&#]*token|secret|code)=|\$argon2|eyJ[A-Za-z0-9_-]+\.)/i.test(value)) return '[redacted]';
  return value;
}

export function throttleIdentity(value: string) {
  return createHash('sha256').update(value.trim().toLowerCase()).digest('hex');
}

const errors: Record<number, [string, string]> = {
  400: ['VALIDATION_ERROR', 'Invalid request'],
  401: ['UNAUTHORIZED', 'Authentication required'],
  403: ['FORBIDDEN', 'Access denied'],
  404: ['NOT_FOUND', 'Resource not found'],
  409: ['CONFLICT', 'Conflict'],
  413: ['PAYLOAD_TOO_LARGE', 'Request body exceeds the size limit'],
  415: ['UNSUPPORTED_MEDIA_TYPE', 'Unsupported media type'],
  422: ['BUSINESS_VALIDATION', 'Business validation failed'],
  429: ['RATE_LIMITED', 'Too many requests'],
  500: ['INTERNAL_ERROR', 'Internal server error'],
  503: ['DATABASE_NOT_READY', 'Database unavailable'],
};

const settingsErrors = {
  PASSWORD_VERIFICATION_FAILED: [403, 'Password verification failed'],
  RECENT_PASSWORD_REQUIRED: [403, 'Recent password verification required'],
  IDEMPOTENCY_CONFLICT: [409, 'Conflicting request'],
  PAYMENT_UNAVAILABLE: [503, 'Payment configuration unavailable'],
  STORAGE_UNAVAILABLE: [503, 'Private media unavailable'],
} as const;

export class SettingsError extends HttpException {
  constructor(readonly code: keyof typeof settingsErrors) {
    super(settingsErrors[code][1], settingsErrors[code][0]);
  }
}

export class CustomerConflict extends HttpException {
  constructor(readonly code:'STALE_VERSION'|'CUSTOMER_STATE_CONFLICT'|'DUPLICATE_REVIEW_REQUIRED'|'IDEMPOTENCY_CONFLICT') {
    super('Review this customer request',409);
  }
}

export class SupplierConflict extends HttpException {
  constructor(readonly code:'STALE_VERSION'|'SUPPLIER_STATE_CONFLICT'|'DUPLICATE_REVIEW_REQUIRED'|'IDEMPOTENCY_CONFLICT') {
    super('Review this supplier request',409);
  }
}

export class PurchaseConflict extends HttpException {
  constructor(readonly code:'STALE_VERSION'|'PURCHASE_STATE_CONFLICT'|'PURCHASE_DUPLICATE_BILL'|'PURCHASE_CONFIRMATION_REQUIRED'
    |'PURCHASE_HAS_PAYMENTS'|'PAYMENT_EXCEEDS_BALANCE'|'PAYMENT_REVERSED'|'IDEMPOTENCY_CONFLICT') {
    super('Review this purchase request',409);
  }
}

export class ProductConflict extends HttpException {
  constructor(readonly code:'STALE_VERSION'|'PRODUCT_STATE_CONFLICT'|'PRODUCT_SKU_EXISTS'|'PRODUCT_IN_USE'
    |'PRODUCT_HAS_STOCK'|'DUPLICATE_REVIEW_REQUIRED'|'IDEMPOTENCY_CONFLICT') {
    super('Review this product request',409);
  }
}

export class InventoryConflict extends HttpException {
  constructor(readonly code:'STALE_VERSION'|'STOCK_INSUFFICIENT'|'STOCK_ALREADY_OPENED'|'STOCK_NOT_RECORDED'|'STOCK_DATE_CONFLICT'
    |'STOCK_CONFIRMATION_REQUIRED'|'PRODUCT_STATE_CONFLICT'|'IDEMPOTENCY_CONFLICT') {
    super('Review this stock entry',409);
  }
}

export class DtoValidationError extends HttpException {
  constructor(readonly fields: { field: string; message: string }[], status = 400) { super('Invalid request', status); }
}

export function formatApiError(error: unknown, correlationId: string) {
  const parserLimit = error instanceof Error && 'type' in error && error.type === 'entity.too.large'
    && 'status' in error && error.status === 413;
  const status = error instanceof HttpException ? error.getStatus() : parserLimit ? 413 : 500;
  const [code, message] = error instanceof CustomerConflict ? [error.code,'Review this customer request']
    : error instanceof SupplierConflict ? [error.code,'Review this supplier request']
    : error instanceof PurchaseConflict ? [error.code,'Review this purchase request']
    : error instanceof ProductConflict ? [error.code,'Review this product request']
    : error instanceof InventoryConflict ? [error.code,'Review this stock entry']
    : error instanceof SettingsError ? [error.code, settingsErrors[error.code][1]]
    : error instanceof OnboardingRequiredException
    ? ['ONBOARDING_REQUIRED', 'Complete business onboarding to continue']
    : errors[status] ?? ['HTTP_ERROR', 'Request failed'];
  return { status, body: { code, message, correlationId, ...(error instanceof DtoValidationError ? { fieldErrors: error.fields } : {}) } };
}

@Catch()
export class ApiErrorFilter {
  private readonly logger = new Logger(ApiErrorFilter.name);
  private readonly readinessWarnings = new WarningWindow();
  constructor(private readonly database: DatabaseLifecycle) {}
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const req = http.getRequest<ContextRequest>();
    const details = failureDiagnostics(error);
    const unknownCommit = details.labels.includes('UnknownTransactionCommitResult');
    const transaction = unknownCommit ? 'unknown' : req.pointpal?.transaction ?? 'not-applicable';
    const unavailable = !(error instanceof HttpException) && details.unavailable && transaction !== 'unknown';
    const result = formatApiError(unavailable ? new HttpException('Database unavailable', 503) : error,
      req.pointpal?.correlationId ?? randomUUID());
    if (result.status >= 500) {
      const route = template(req);
      const method = /^(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)$/.test(req.method) ? req.method : 'other';
      const summary = route === '/api/v1/health/ready' ? this.readinessWarnings.record(details.category) : {};
      const start = req.pointpal?.startedAt;
      if (summary) this.logger.error(JSON.stringify({
        ...result.body, status: result.status, method, route, transaction,
        databaseAvailable: this.database.available, ...details, ...summary,
        durationMs: start === undefined ? undefined : Math.round(performance.now() - start),
      }));
    }
    http.getResponse<Response>().status(result.status).json(result.body);
  }
}
