import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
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
// Fast retries (FR-2.4, FR-2.5). The limit includes the first attempt.
const MAX_FAST_ATTEMPTS = 10;
const FIRST_RETRY_DELAY_MS = 30_000;
const MAX_RETRY_DELAY_MS = 60 * 60_000;

// State of a row when it was selected for an attempt.
interface SyncState {
  status: LegacySyncStatus;
  attempts: number;
}

function stateAfterAttempt(result: LegacyResult, previous: SyncState) {
  if (result.outcome === 'synced') {
    return {
      status: LegacySyncStatus.synced,
      lastError: null,
      permanentlyRejected: false,
      nextAttemptAt: null,
    };
  }
  const attempts = previous.attempts + 1;
  const retried =
    result.outcome === 'retry' &&
    previous.status === LegacySyncStatus.pending &&
    attempts < MAX_FAST_ATTEMPTS;
  const delay = Math.min(
    FIRST_RETRY_DELAY_MS * 2 ** (attempts - 1),
    MAX_RETRY_DELAY_MS,
  );
  return {
    status: retried ? LegacySyncStatus.pending : LegacySyncStatus.failed,
    lastError: result.reason,
    permanentlyRejected: result.outcome === 'rejected',
    nextAttemptAt: retried ? new Date(Date.now() + delay) : null,
  };
}

function isNotReserved(now: Date): Prisma.LegacySyncWhereInput {
  return { OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lt: now } }] };
}

@Injectable()
export class LegacySyncService
  extends CandidateSynchronizer
  implements OnModuleDestroy
{
  private readonly logger = new Logger(LegacySyncService.name);
  private readonly runs = new Set<Promise<unknown>>();
  private stopping = false;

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
      const status = await this.track(
        this.attempt(candidate, {
          status: LegacySyncStatus.pending,
          attempts: 0,
        }),
      );
      return status ?? (await this.storedStatus(candidate.id));
    } catch (error) {
      // The candidate is already stored, so the request must not fail. The row
      // stays pending and the reservation expires.
      this.logInterrupted(error, candidate.id);
      return LegacySyncStatus.pending;
    }
  }

  /** Sends the pending candidates whose next attempt is due. */
  async retryPending(): Promise<void> {
    await this.track(
      this.sendAll({
        status: LegacySyncStatus.pending,
        nextAttemptAt: { lte: new Date() },
      }),
    );
  }

  /** Sends the failed candidates again, except the permanently rejected ones. */
  async retryFailed(): Promise<void> {
    const { synced, failed } = await this.track(
      this.sendAll({
        status: LegacySyncStatus.failed,
        permanentlyRejected: false,
      }),
    );
    this.logger.log({
      synced,
      failed,
      msg: 'Retry of failed candidates finished',
    });
  }

  // Attempts in progress are saved before the database closes. A running job
  // starts no further candidate.
  async onModuleDestroy(): Promise<void> {
    this.stopping = true;
    await Promise.allSettled(this.runs);
  }

  private async track<T>(run: Promise<T>): Promise<T> {
    this.runs.add(run);
    try {
      return await run;
    } finally {
      this.runs.delete(run);
    }
  }

  // One candidate at a time, to spare the old system.
  private async sendAll(where: Prisma.LegacySyncWhereInput) {
    const rows = await this.prisma.legacySync.findMany({
      where: { ...where, ...isNotReserved(new Date()) },
      orderBy: [{ nextAttemptAt: 'asc' }, { candidateId: 'asc' }],
      select: {
        status: true,
        attempts: true,
        candidate: {
          select: { id: true, firstName: true, lastName: true, email: true },
        },
      },
    });

    const totals = { synced: 0, failed: 0 };
    for (const { candidate, ...state } of rows) {
      if (this.stopping) {
        break;
      }
      try {
        const status = await this.attempt(candidate, state);
        if (status === LegacySyncStatus.synced) {
          totals.synced += 1;
        } else if (status === LegacySyncStatus.failed) {
          totals.failed += 1;
        }
      } catch (error) {
        this.logInterrupted(error, candidate.id);
        if (state.status === LegacySyncStatus.failed) {
          totals.failed += 1;
        }
      }
    }
    return totals;
  }

  // Returns undefined when the candidate could not be reserved.
  private async attempt(
    candidate: SynchronizedCandidate,
    previous: SyncState,
  ): Promise<LegacySyncStatus | undefined> {
    if (!(await this.reserve(candidate.id, previous))) {
      return undefined;
    }
    const result = await this.legacyApi.addCandidate(candidate);
    return this.record(candidate.id, previous, result);
  }

  // A single conditional update: only one caller can reserve a candidate. The
  // number of attempts must be unchanged since the row was selected.
  private async reserve(
    candidateId: number,
    { status, attempts }: SyncState,
  ): Promise<boolean> {
    const now = new Date();
    const { count } = await this.prisma.legacySync.updateMany({
      where: { candidateId, status, attempts, ...isNotReserved(now) },
      data: { leaseExpiresAt: new Date(now.getTime() + LEASE_MS) },
    });
    return count === 1;
  }

  private async record(
    candidateId: number,
    previous: SyncState,
    result: LegacyResult,
  ): Promise<LegacySyncStatus> {
    const state = stateAfterAttempt(result, previous);
    await this.prisma.legacySync.update({
      where: { candidateId },
      data: { ...state, attempts: { increment: 1 }, leaseExpiresAt: null },
    });
    // FR-2.9. A candidate that stays failed is only counted in the summary,
    // unless it is now rejected for good.
    if (
      state.status === LegacySyncStatus.failed &&
      (previous.status !== LegacySyncStatus.failed || state.permanentlyRejected)
    ) {
      this.logger.error({
        candidateId,
        reason: state.lastError,
        msg: 'Legacy synchronisation failed',
      });
    }
    return state.status;
  }

  private async storedStatus(candidateId: number): Promise<LegacySyncStatus> {
    const { status } = await this.prisma.legacySync.findUniqueOrThrow({
      where: { candidateId },
    });
    return status;
  }

  private logInterrupted(error: unknown, candidateId: number): void {
    this.logger.error({
      err: error,
      candidateId,
      msg: 'Legacy synchronisation was interrupted',
    });
  }
}
