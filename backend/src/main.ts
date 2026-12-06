import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import swagger from 'swagger-ui-express';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
async function bootstrap() {
 const app = await NestFactory.create(AppModule);
 app.setGlobalPrefix('api/v1');
 const spec = parse(readFileSync(resolve(__dirname,'../../docs/openapi.yaml'),'utf8'),{ maxAliasCount: -1 });
 app.use('/api/docs',swagger.serve,swagger.setup(spec,{swaggerOptions:{supportedSubmitMethods:[]}}));
 await app.listen(Number(process.env.PORT || 3000),'127.0.0.1');
}
bootstrap().catch(e=>{console.error('Startup failed',e.message);process.exit(1)});
