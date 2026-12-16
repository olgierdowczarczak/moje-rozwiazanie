import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { describe, expect, it } from 'vitest';
import { ApiKeyGuard } from './api-key.guard.js';

const guard = new ApiKeyGuard(new ConfigService({ API_KEY: 'new-api-key' }));

function contextWith(headers: Record<string, string>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as ExecutionContext;
}

describe('ApiKeyGuard', () => {
  it('accepts the configured key', () => {
    // Arrange
    const context = contextWith({ 'x-api-key': 'new-api-key' });

    // Act
    const allowed = guard.canActivate(context);

    // Assert
    expect(allowed).toBe(true);
  });

  it.each([
    '',
    'NEW-API-KEY',
    'new-api-ke',
    'new-api-key2',
    'new-api-key, new-api-key',
  ])('rejects the key "%s"', (key) => {
    // Arrange
    const context = contextWith({ 'x-api-key': key });

    // Act
    const act = () => guard.canActivate(context);

    // Assert
    expect(act).toThrow(UnauthorizedException);
  });

  it('rejects a request without the header', () => {
    // Arrange
    const context = contextWith({});

    // Act
    const act = () => guard.canActivate(context);

    // Assert
    expect(act).toThrow(UnauthorizedException);
  });
});
