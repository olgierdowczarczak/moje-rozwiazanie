import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard } from '@nestjs/throttler';
import { ApiExceptionFilter } from './api-exception.filter.js';
import { ApiKeyGuard } from './api-key.guard.js';
import { loggingModule } from './logging.js';
import { rateLimitModule } from './rate-limit.js';
import { createValidationPipe } from './validation.js';

// The guards cover every route of the application. Swagger UI is served
// outside the router and stays public.
@Module({
  imports: [loggingModule, rateLimitModule],
  providers: [
    // Before the key guard, so that attempts with a wrong key count too.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: ApiKeyGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
    { provide: APP_PIPE, useFactory: createValidationPipe },
  ],
})
export class CommonModule {}
