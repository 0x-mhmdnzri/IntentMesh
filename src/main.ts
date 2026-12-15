import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { loadConfig } from './config.js';
import { ApiModule, configureApi } from './bootstrap/api.module.js';

const config = loadConfig();
const app = await NestFactory.create<NestExpressApplication>(ApiModule.forRoot(config), { bodyParser: false });
configureApi(app);
await app.listen(config.PORT);
