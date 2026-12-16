import {
  Controller,
  Get,
  HttpStatus,
  Logger,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiSecurity,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Response } from 'express';
import { describeError } from '../common/error-description.js';
import { ErrorResponse } from '../common/error.response.js';
import { Public } from '../common/public.decorator.js';
import { PrismaService } from '../database/prisma.service.js';
import { HealthResponse } from './health.response.js';

// An unreachable database must not leave the check without an answer.
const DATABASE_TIMEOUT_MS = 2_000;

const UNAVAILABLE = 'Database unavailable';

// The Legacy API is not checked: the application works without it.
@ApiTags('health')
// Overrides the document-wide API key requirement.
@ApiSecurity({})
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  private readonly logger = new Logger(HealthController.name);

  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @ApiOperation({ summary: 'Check the application and its database' })
  @ApiOkResponse({ type: HealthResponse })
  @ApiServiceUnavailableResponse({
    type: ErrorResponse,
    description: UNAVAILABLE,
    example: { message: UNAVAILABLE },
  })
  async check(
    @Res({ passthrough: true }) response: Response,
  ): Promise<HealthResponse | ErrorResponse> {
    try {
      await this.queryDatabase();
      return { status: 'ok' };
    } catch (error) {
      this.logger.warn({ msg: UNAVAILABLE, error: describeError(error) });
      // A thrown 5xx would reach the client as an internal server error.
      response.status(HttpStatus.SERVICE_UNAVAILABLE);
      return { message: UNAVAILABLE };
    }
  }

  private async queryDatabase(): Promise<void> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(
        () => reject(new ServiceUnavailableException(UNAVAILABLE)),
        DATABASE_TIMEOUT_MS,
      );
    });
    try {
      await Promise.race([this.prisma.$queryRaw`SELECT 1`, timeout]);
    } finally {
      clearTimeout(timer);
    }
  }
}
