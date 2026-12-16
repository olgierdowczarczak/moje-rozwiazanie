import { createHash, timingSafeEqual } from 'node:crypto';
import {
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import type { Environment } from '../config/environment.js';

export const API_KEY_HEADER = 'x-api-key';

// Digests have equal length, which timingSafeEqual requires.
const digest = (value: string) => createHash('sha256').update(value).digest();

@Injectable()
export class ApiKeyGuard implements CanActivate {
  private readonly expected: Buffer;

  constructor(config: ConfigService<Environment, true>) {
    this.expected = digest(config.get('API_KEY', { infer: true }));
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    const provided = request.headers[API_KEY_HEADER];
    if (
      typeof provided !== 'string' ||
      !timingSafeEqual(digest(provided), this.expected)
    ) {
      throw new UnauthorizedException('Invalid or missing API key');
    }
    return true;
  }
}
