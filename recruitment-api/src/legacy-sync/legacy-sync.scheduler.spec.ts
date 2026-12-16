import { Logger } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Environment } from '../config/environment.js';
import { LegacySyncScheduler } from './legacy-sync.scheduler.js';
import type { LegacySyncService } from './legacy-sync.service.js';

describe('LegacySyncScheduler', () => {
  const retryPending = vi.fn<() => Promise<void>>();
  const retryFailed = vi.fn<() => Promise<void>>();
  let scheduler: LegacySyncScheduler;

  beforeEach(async () => {
    vi.useFakeTimers({ now: new Date('2026-01-15T10:00:01.000Z') });
    retryPending.mockReset().mockResolvedValue();
    retryFailed.mockReset().mockResolvedValue();
    scheduler = new LegacySyncScheduler(
      { retryPending, retryFailed } as unknown as LegacySyncService,
      { get: () => '*/1 * * * *' } as unknown as ConfigService<
        Environment,
        true
      >,
    );
    await scheduler.onApplicationBootstrap();
  });

  afterEach(async () => {
    await scheduler.onModuleDestroy();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('runs the fast retry every 15 seconds', async () => {
    // Act
    await vi.advanceTimersByTimeAsync(45_000);

    // Assert
    expect(retryPending).toHaveBeenCalledTimes(3);
  });

  it('runs the retry of failed candidates on the configured schedule', async () => {
    // Act
    await vi.advanceTimersByTimeAsync(120_000);

    // Assert
    expect(retryFailed).toHaveBeenCalledTimes(2);
  });

  it('skips a run while the previous one is in progress', async () => {
    // Arrange
    retryPending.mockReturnValue(new Promise(() => {}));

    // Act
    await vi.advanceTimersByTimeAsync(60_000);

    // Assert
    expect(retryPending).toHaveBeenCalledTimes(1);
  });

  it('logs a failed run and keeps the schedule', async () => {
    // Arrange
    const logged = vi.spyOn(Logger.prototype, 'error').mockReturnValue();
    retryPending.mockRejectedValue(new Error('database is down'));

    // Act
    await vi.advanceTimersByTimeAsync(30_000);

    // Assert
    expect(retryPending).toHaveBeenCalledTimes(2);
    expect(logged).toHaveBeenCalledWith(
      expect.objectContaining({ job: 'fast-retry', msg: 'Job failed' }),
    );
  });

  it('runs nothing after the application stops', async () => {
    // Arrange
    await scheduler.onModuleDestroy();

    // Act
    await vi.advanceTimersByTimeAsync(120_000);

    // Assert
    expect(retryPending).not.toHaveBeenCalled();
    expect(retryFailed).not.toHaveBeenCalled();
  });
});
