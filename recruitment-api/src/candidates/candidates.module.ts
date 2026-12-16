import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { LegacySyncModule } from '../legacy-sync/legacy-sync.module.js';
import { CandidatesController } from './candidates.controller.js';
import { CandidatesService } from './candidates.service.js';

@Module({
  imports: [DatabaseModule, LegacySyncModule],
  controllers: [CandidatesController],
  providers: [CandidatesService],
})
export class CandidatesModule {}
