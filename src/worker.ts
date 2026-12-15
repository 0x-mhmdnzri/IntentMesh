import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { loadConfig } from './config.js';
import { WorkerModule } from './bootstrap/worker.module.js';
import { WorkerRunner } from './bootstrap/worker-runner.js';

const app = await NestFactory.createApplicationContext(WorkerModule.forRoot(loadConfig()));
app.enableShutdownHooks();
await app.get(WorkerRunner).start();
