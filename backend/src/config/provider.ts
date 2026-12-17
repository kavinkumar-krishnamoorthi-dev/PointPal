import { registerAs } from '@nestjs/config';
import { readConfig } from './config';

export const pointpalConfig = registerAs('pointpal', () => readConfig(process.env));
