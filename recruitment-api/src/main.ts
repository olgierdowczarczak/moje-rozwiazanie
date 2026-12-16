import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import type { Environment } from './config/environment.js';

// Start-up messages are buffered until the application logger is set.
const app = await NestFactory.create(AppModule, { bufferLogs: true });
configureApp(app);
const config = app.get<ConfigService<Environment, true>>(ConfigService);

app.enableShutdownHooks();
await app.listen(config.get('PORT', { infer: true }));
