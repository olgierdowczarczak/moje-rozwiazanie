import {
  Injectable,
  Logger,
  type OnApplicationBootstrap,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTask, type ScheduledTask } from 'node-cron';
import type { Environment } from '../config/environment.js';
import { LegacySyncService } from './legacy-sync.service.js';

// Every 15 seconds.
const FAST_RETRY_CRON = '*/15 * * * * *';

@Injectable()
export class LegacySyncScheduler
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(LegacySyncScheduler.name);
  private tasks: ScheduledTask[] = [];

  constructor(
    private readonly sync: LegacySyncService,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    this.tasks = [
      this.createJob('fast-retry', FAST_RETRY_CRON, () =>
        this.sync.retryPending(),
      ),
      this.createJob(
        'failed-retry',
        this.config.get('LEGACY_RETRY_FAILED_CRON', { infer: true }),
        () => this.sync.retryFailed(),
      ),
    ];
    for (const task of this.tasks) {
      await task.start();
    }
  }

  async onModuleDestroy(): Promise<void> {
    for (const task of this.tasks) {
      await task.destroy();
    }
  }

  private createJob(
    name: string,
    expression: string,
    job: () => Promise<void>,
  ): ScheduledTask {
    const run = async () => {
      try {
        await job();
      } catch (error) {
        this.logger.error({ err: error, job: name, msg: 'Job failed' });
      }
    };
    // noOverlap: a run is skipped while the previous one is in progress
    // (FR-2.11). The library's own messages go to the application log.
    return createTask(expression, run, {
      name,
      noOverlap: true,
      logger: {
        info: (message) => this.logger.log(message),
        warn: (message) => this.logger.warn(message),
        debug: (message) => this.logger.debug(String(message)),
        error: (message, error) =>
          this.logger.error({
            err: error ?? message,
            job: name,
            msg: 'Scheduler error',
          }),
      },
    });
  }
}
