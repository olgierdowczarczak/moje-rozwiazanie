import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { LegacySyncStatus } from '../generated/prisma/enums.js';
import {
  CandidateSynchronizer,
  type SynchronizedCandidate,
} from './candidate-synchronizer.js';
import {
  LEGACY_API_TIMEOUT_MS,
  LegacyApiClient,
  type LegacyResult,
} from './legacy-api.client.js';

// Longer than a request to the Legacy API, so that a reservation in use does
// not expire.
const LEASE_MS = LEGACY_API_TIMEOUT_MS + 7_000;
const FIRST_RETRY_DELAY_MS = 30_000;

function stateAfterFirstAttempt(result: LegacyResult) {
  if (result.outcome === 'synced') {
    return {
      status: LegacySyncStatus.synced,
      lastError: null,
      nextAttemptAt: null,
    };
  }
  const retried = result.outcome === 'retry';
  return {
    status: retried ? LegacySyncStatus.pending : LegacySyncStatus.failed,
    lastError: result.reason,
    permanentlyRejected: result.outcome === 'rejected',
    nextAttemptAt: retried ? new Date(Date.now() + FIRST_RETRY_DELAY_MS) : null,
  };
}

@Injectable()
export class LegacySyncService extends CandidateSynchronizer {
  private readonly logger = new Logger(LegacySyncService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly legacyApi: LegacyApiClient,
  ) {
    super();
  }

  async synchronize(
    candidate: SynchronizedCandidate,
  ): Promise<LegacySyncStatus> {
    try {
      if (!(await this.reserveFirstAttempt(candidate.id))) {
        return await this.storedStatus(candidate.id);
      }
      const result = await this.legacyApi.addCandidate(candidate);
      return await this.record(candidate.id, result);
    } catch (error) {
      // The candidate is already stored, so the request must not fail. The row
      // stays pending and the reservation expires.
      this.logger.error({
        err: error,
        candidateId: candidate.id,
        msg: 'Legacy synchronisation was interrupted',
      });
      return LegacySyncStatus.pending;
    }
  }

  private async storedStatus(candidateId: number): Promise<LegacySyncStatus> {
    const { status } = await this.prisma.legacySync.findUniqueOrThrow({
      where: { candidateId },
    });
    return status;
  }

  // A single conditional update: only one caller can reserve a candidate.
  private async reserveFirstAttempt(candidateId: number): Promise<boolean> {
    const now = new Date();
    const { count } = await this.prisma.legacySync.updateMany({
      where: {
        candidateId,
        status: LegacySyncStatus.pending,
        attempts: 0,
        OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lt: now } }],
      },
      data: { leaseExpiresAt: new Date(now.getTime() + LEASE_MS) },
    });
    return count === 1;
  }

  private async record(
    candidateId: number,
    result: LegacyResult,
  ): Promise<LegacySyncStatus> {
    const state = stateAfterFirstAttempt(result);
    await this.prisma.legacySync.update({
      where: { candidateId },
      data: { ...state, attempts: { increment: 1 }, leaseExpiresAt: null },
    });
    if (state.status === LegacySyncStatus.failed) {
      this.logger.error({
        candidateId,
        reason: state.lastError,
        msg: 'Legacy synchronisation failed',
      });
    }
    return state.status;
  }
}
