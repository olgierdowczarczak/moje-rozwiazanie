import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { CandidateSynchronizer } from './candidate-synchronizer.js';
import { LegacyApiClient } from './legacy-api.client.js';
import { LegacySyncScheduler } from './legacy-sync.scheduler.js';
import { LegacySyncService } from './legacy-sync.service.js';

@Module({
  imports: [DatabaseModule],
  providers: [
    LegacyApiClient,
    LegacySyncService,
    { provide: CandidateSynchronizer, useExisting: LegacySyncService },
    LegacySyncScheduler,
  ],
  exports: [CandidateSynchronizer],
})
export class LegacySyncModule {}
