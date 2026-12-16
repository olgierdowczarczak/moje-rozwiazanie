import { Logger } from '@nestjs/common';
import type { Response } from 'express';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../database/prisma.service.js';
import { HealthController } from './health.controller.js';

const unavailable = { message: 'Database unavailable' };

describe('HealthController', () => {
  const query = vi.fn<() => Promise<unknown>>();
  const status = vi.fn();
  const response = { status } as unknown as Response;
  const controller = new HealthController({
    $queryRaw: query,
  } as unknown as PrismaService);
  const warn = vi.fn();

  beforeEach(() => {
    vi.resetAllMocks();
    vi.useFakeTimers();
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(warn);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('reports success when the database answers', async () => {
    // Arrange
    query.mockResolvedValue([]);

    // Act
    const result = await controller.check(response);

    // Assert
    expect(result).toEqual({ status: 'ok' });
    expect(status).not.toHaveBeenCalled();
  });

  it('leaves no timer behind after an answer', async () => {
    // Arrange
    query.mockResolvedValue([]);

    // Act
    await controller.check(response);

    // Assert
    expect(vi.getTimerCount()).toBe(0);
  });

  it('answers 503 when the query fails', async () => {
    // Arrange
    query.mockRejectedValue(new Error('connection refused'));

    // Act
    const result = await controller.check(response);

    // Assert
    expect(result).toEqual(unavailable);
    expect(status).toHaveBeenCalledWith(503);
  });

  it('logs a failure without the error message', async () => {
    // Arrange
    query.mockRejectedValue(new Error('password top-secret rejected'));

    // Act
    await controller.check(response);

    // Assert
    expect(warn).toHaveBeenCalledOnce();
    expect(JSON.stringify(warn.mock.calls)).not.toContain('top-secret');
  });

  it('gives up on a database that does not answer', async () => {
    // Arrange
    query.mockReturnValue(new Promise(() => {}));

    // Act
    const result = controller.check(response);
    await vi.advanceTimersByTimeAsync(2_000);

    // Assert
    await expect(result).resolves.toEqual(unavailable);
  });
});
