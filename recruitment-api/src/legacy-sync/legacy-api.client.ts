import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Environment } from '../config/environment.js';
import type { SynchronizedCandidate } from './candidate-synchronizer.js';

export const LEGACY_API_TIMEOUT_MS = 3_000;

/**
 * - synced: the candidate exists in the Legacy API.
 * - retry: a temporary failure.
 * - refused: the API key was not accepted.
 * - rejected: the same data would be rejected again.
 */
export type LegacyResult =
  | { outcome: 'synced' }
  | { outcome: 'retry' | 'refused' | 'rejected'; reason: string };

// FR-2.3 of the PRD.
function interpretStatus(status: number): LegacyResult {
  const reason = `HTTP ${status}`;
  if (status === 201 || status === 409) {
    return { outcome: 'synced' };
  }
  if (status === 403) {
    return { outcome: 'refused', reason };
  }
  if (status >= 400 && status < 500) {
    return { outcome: 'rejected', reason };
  }
  return { outcome: 'retry', reason };
}

@Injectable()
export class LegacyApiClient {
  private readonly url: string;
  private readonly apiKey: string;

  constructor(config: ConfigService<Environment, true>) {
    const base = config.get('LEGACY_API_URL', { infer: true });
    this.url = `${base.replace(/\/+$/, '')}/candidates`;
    this.apiKey = config.get('LEGACY_API_KEY', { infer: true });
  }

  async addCandidate({
    firstName,
    lastName,
    email,
  }: SynchronizedCandidate): Promise<LegacyResult> {
    try {
      const response = await fetch(this.url, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': this.apiKey,
        },
        body: JSON.stringify({ firstName, lastName, email }),
        // A redirect would pass the API key on to another address.
        redirect: 'manual',
        signal: AbortSignal.timeout(LEGACY_API_TIMEOUT_MS),
      });
      // The body is not needed. Cancelling it releases the connection.
      await response.body?.cancel();
      return interpretStatus(response.status);
    } catch (error) {
      const timedOut = (error as Error).name === 'TimeoutError';
      return { outcome: 'retry', reason: timedOut ? 'timeout' : 'no response' };
    }
  }
}
