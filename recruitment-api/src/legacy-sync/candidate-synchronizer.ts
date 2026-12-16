import type { LegacySyncStatus } from '../generated/prisma/enums.js';

export interface SynchronizedCandidate {
  id: number;
  firstName: string;
  lastName: string;
  email: string;
}

/** The only part of the Legacy API integration that other modules know. */
export abstract class CandidateSynchronizer {
  /**
   * Makes the first attempt to send a stored candidate. Resolves to the state
   * of the synchronisation and never rejects.
   */
  abstract synchronize(
    candidate: SynchronizedCandidate,
  ): Promise<LegacySyncStatus>;
}
