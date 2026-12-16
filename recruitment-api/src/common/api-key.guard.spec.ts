import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { ApiKeyGuard } from './api-key.guard.js';
import { Public } from './public.decorator.js';

const guard = new ApiKeyGuard(
  new ConfigService({ API_KEY: 'new-api-key' }),
  new Reflector(),
);

class ProtectedRoutes {
  handle() {}
}

@Public()
class PublicRoutes {
  handle() {}
}

function contextWith(
  headers: Record<string, string>,
  controller: typeof ProtectedRoutes = ProtectedRoutes,
): ExecutionContext {
  return {
    getClass: () => controller,
    getHandler: () => describe,
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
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

  it('accepts a public route without the header', () => {
    // Arrange
    const context = contextWith({}, PublicRoutes);

    // Act
    const allowed = guard.canActivate(context);

    // Assert
    expect(allowed).toBe(true);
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
