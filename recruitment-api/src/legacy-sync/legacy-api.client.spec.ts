import type { ConfigService } from '@nestjs/config';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  startLegacyApiStub,
  type LegacyApiStub,
} from '../../test/support/legacy-api.js';
import type { Environment } from '../config/environment.js';
import { LegacyApiClient } from './legacy-api.client.js';

const candidate = {
  id: 7,
  firstName: 'Jan',
  lastName: 'Kowalski',
  email: 'jan.kowalski@example.com',
};

function buildClient(url: string): LegacyApiClient {
  const variables: Record<string, string> = {
    LEGACY_API_URL: url,
    LEGACY_API_KEY: 'legacy-key',
  };
  return new LegacyApiClient({
    get: (name: string) => variables[name],
  } as unknown as ConfigService<Environment, true>);
}

describe('LegacyApiClient', () => {
  let legacyApi: LegacyApiStub;

  beforeAll(async () => {
    legacyApi = await startLegacyApiStub();
  });

  beforeEach(() => {
    legacyApi.reset();
  });

  afterAll(async () => {
    await legacyApi?.stop();
  });

  it('sends only the name and email with the API key', async () => {
    // Arrange
    const client = buildClient(legacyApi.url);

    // Act
    await client.addCandidate(candidate);

    // Assert
    expect(legacyApi.requests).toMatchObject([
      {
        method: 'POST',
        path: '/candidates',
        headers: {
          'x-api-key': 'legacy-key',
          'content-type': 'application/json',
        },
      },
    ]);
    expect(legacyApi.requests[0].body).toEqual({
      firstName: 'Jan',
      lastName: 'Kowalski',
      email: 'jan.kowalski@example.com',
    });
  });

  it('keeps the path of the configured address', async () => {
    // Arrange
    const client = buildClient(`${legacyApi.url}/api/`);

    // Act
    await client.addCandidate(candidate);

    // Assert
    expect(legacyApi.requests).toMatchObject([{ path: '/api/candidates' }]);
  });

  it.each([
    { status: 201, outcome: 'synced' },
    { status: 409, outcome: 'synced' },
    { status: 403, outcome: 'refused' },
    { status: 400, outcome: 'rejected' },
    { status: 401, outcome: 'rejected' },
    { status: 499, outcome: 'rejected' },
    { status: 500, outcome: 'retry' },
    { status: 504, outcome: 'retry' },
    { status: 200, outcome: 'retry' },
    { status: 307, outcome: 'retry' },
  ])('reports $outcome for HTTP $status', async ({ status, outcome }) => {
    // Arrange
    legacyApi.behaviour = status;
    const client = buildClient(legacyApi.url);

    // Act
    const result = await client.addCandidate(candidate);

    // Assert
    expect(result.outcome).toBe(outcome);
    expect(legacyApi.requests).toHaveLength(1);
  });

  it('gives up after 3 seconds without an answer', async () => {
    // Arrange
    legacyApi.behaviour = 'hang';
    const client = buildClient(legacyApi.url);
    const startedAt = Date.now();

    // Act
    const result = await client.addCandidate(candidate);

    // Assert
    expect(result).toEqual({ outcome: 'retry', reason: 'timeout' });
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(2_900);
  });

  it('reports retry when the connection is closed', async () => {
    // Arrange
    legacyApi.behaviour = 'disconnect';
    const client = buildClient(legacyApi.url);

    // Act
    const result = await client.addCandidate(candidate);

    // Assert
    expect(result).toEqual({ outcome: 'retry', reason: 'no response' });
  });

  it('reports retry when nothing listens at the address', async () => {
    // Arrange
    const stopped = await startLegacyApiStub();
    await stopped.stop();
    const client = buildClient(stopped.url);

    // Act
    const result = await client.addCandidate(candidate);

    // Assert
    expect(result).toEqual({ outcome: 'retry', reason: 'no response' });
  });
});
