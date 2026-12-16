import { ConfigService } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import type { Environment } from '../config/environment.js';

const WINDOW_MS = 60_000;

export const rateLimitModule = ThrottlerModule.forRootAsync({
  inject: [ConfigService],
  useFactory: (config: ConfigService<Environment, true>) => ({
    throttlers: [
      {
        ttl: WINDOW_MS,
        limit: config.get('RATE_LIMIT_PER_MINUTE', { infer: true }),
      },
    ],
    // One counter for each client address, shared by all routes.
    generateKey: (_context, tracker) => tracker,
    errorMessage: 'Too many requests',
  }),
});
