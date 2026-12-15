import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { loadConfig } from './config.js';
import { WorkerModule } from './modules.js';
import { WorkerRunner } from './worker-runner.js';

const app = await NestFactory.createApplicationContext(WorkerModule.forRoot(loadConfig()));
app.enableShutdownHooks();
await app.get(WorkerRunner).start();
