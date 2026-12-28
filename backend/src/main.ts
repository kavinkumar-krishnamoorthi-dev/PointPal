import 'reflect-metadata';
import './config/runtime-env';
import { ValidationPipe, ValidationError, INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import swagger from 'swagger-ui-express';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { AppModule } from './app.module';
import { json, NextFunction, Request, Response } from 'express';
import { DtoValidationError, requestContext } from './common/http';
import { readConfig } from './config/config';

function invalidFields(errors: ValidationError[], prefix = ''): { field: string; message: string }[] {
  return errors.flatMap(error => {
    const field = prefix + error.property;
    return [
      ...(error.constraints ? [{ field, message: 'Invalid or unexpected value' }] : []),
      ...invalidFields(error.children ?? [], field + '.'),
    ];
  });
}

export function configureApp(app: INestApplication) {
  // Direct connections only until an explicit trusted proxy policy is deployed.
  app.getHttpAdapter().getInstance().disable('trust proxy');
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.setGlobalPrefix('api/v1');
  app.use((_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('X-Content-Type-Options', 'nosniff');
    response.setHeader('X-Frame-Options', 'DENY');
    response.setHeader('Referrer-Policy', 'no-referrer');
    next();
  });
  app.use(['/api/v1/auth', '/api/v1/audit'], (_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use(['/api/v1/settings','/api/v1/customers','/api/v1/suppliers','/api/v1/purchases','/api/v1/supplier-payments','/api/v1/products','/api/v1/inventory'], (_request: Request, response: Response, next: NextFunction) => {
    response.setHeader('Cache-Control', 'private, no-store');
    next();
  });
  app.use(requestContext);
  // A named jsonParser on a subpath prevents Nest registering its global body parser.
  const recordJson=json({limit:32768});
  app.use(['/api/v1/customers','/api/v1/suppliers','/api/v1/products','/api/v1/inventory'],(req:Request,res:Response,next:NextFunction)=>recordJson(req,res,next));
  const billJson=json({limit:65536});
  app.use(['/api/v1/purchases','/api/v1/supplier-payments'],(req:Request,res:Response,next:NextFunction)=>billJson(req,res,next));
  app.use(cookieParser());
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true, forbidNonWhitelisted: true, forbidUnknownValues: true, transform: true,
    validationError: { target: false, value: false },
    exceptionFactory: errors => new DtoValidationError(invalidFields(errors)),
  }));
}

async function bootstrap() {
  const config = readConfig(process.env);
  const levels = { error: ['error'], warn: ['error', 'warn'], info: ['error', 'warn', 'log'], debug: ['error', 'warn', 'log', 'debug'] } as const;
  const app = await NestFactory.create(AppModule, { abortOnError: false, logger: [...levels[config.logLevel as keyof typeof levels]] });
  configureApp(app);
  app.enableShutdownHooks();
  const spec = parse(readFileSync(resolve(__dirname, '../../docs/openapi.yaml'), 'utf8'), { maxAliasCount: -1 });
  app.use('/api/docs', swagger.serve, swagger.setup(spec, { swaggerOptions: { supportedSubmitMethods: [] } }));
  await app.listen(config.port, config.host);
}

if (require.main === module) {
  bootstrap().catch(error => {
    console.error('Startup failed', error instanceof Error && /^(Missing|Invalid|JWT and outbox|Local insecure|Frontend URL)/.test(error.message) ? error.message : 'Backend initialization failed');
    process.exitCode = 1;
  });
}
