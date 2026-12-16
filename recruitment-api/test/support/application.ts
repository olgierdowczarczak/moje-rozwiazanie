import type { Server } from 'node:http';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { vi } from 'vitest';
import { configureApp } from '../../src/app.setup.js';
import { LOG_DESTINATION } from '../../src/common/logging.js';
import { ProbeController } from './probe.controller.js';

export const API_KEY = 'test-api-key';
export const LEGACY_API_KEY = 'test-legacy-api-key';

// The logger keeps the destination of the first application of a test file, so
// all applications of the file share one buffer.
let lines = '';

export interface TestApplication {
  server: Server;
  get<T>(type: Type<T>): T;
  /** Everything logged since the last clearLogs call. */
  logs(): string;
  clearLogs(): void;
  close(): Promise<void>;
}

// Tests that run no query need no database: the first query opens the connection.
export async function startTestApplication(
  databaseUrl = 'postgresql://user:secret@localhost:5432/recruitment',
  // fetch refuses port 1, so no test reaches a real Legacy API.
  legacyApiUrl = 'http://127.0.0.1:1',
  // High, so that only the rate limit tests reach it.
  rateLimit = '100000',
): Promise<TestApplication> {
  vi.stubEnv('DATABASE_URL', databaseUrl);
  vi.stubEnv('API_KEY', API_KEY);
  vi.stubEnv('LEGACY_API_URL', legacyApiUrl);
  vi.stubEnv('LEGACY_API_KEY', LEGACY_API_KEY);
  vi.stubEnv('RATE_LIMIT_PER_MINUTE', rateLimit);
  // The configuration is validated when the module is imported.
  const { AppModule } = await import('../../src/app.module.js');

  const { LegacySyncScheduler } =
    await import('../../src/legacy-sync/legacy-sync.scheduler.js');

  const module = await Test.createTestingModule({
    imports: [AppModule],
    controllers: [ProbeController],
  })
    .overrideProvider(LOG_DESTINATION)
    .useValue({ write: (line: string) => (lines += line) })
    // Tests call the jobs directly instead of waiting for the schedule.
    .overrideProvider(LegacySyncScheduler)
    .useValue({})
    .compile();
  const app: INestApplication<Server> = module.createNestApplication({
    bufferLogs: true,
  });
  configureApp(app);
  await app.init();

  return {
    server: app.getHttpServer(),
    get: (type) => app.get(type),
    logs: () => lines,
    clearLogs: () => (lines = ''),
    async close() {
      await app.close();
      vi.unstubAllEnvs();
    },
  };
}
