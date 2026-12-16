import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { PrismaService } from '../src/database/prisma.service.js';
import type { LegacyApiClient } from '../src/legacy-sync/legacy-api.client.js';
import { LegacySyncService } from '../src/legacy-sync/legacy-sync.service.js';
import {
  API_KEY,
  LEGACY_API_KEY,
  startTestApplication,
  type TestApplication,
} from './support/application.js';
import { startTestDatabase, type TestDatabase } from './support/database.js';
import {
  startLegacyApiStub,
  type LegacyApiStub,
  type LegacyBehaviour,
} from './support/legacy-api.js';

const body = {
  firstName: 'Jan',
  lastName: 'Kowalski',
  email: 'Jan.Kowalski@example.com',
  phone: '+48 123 456 789',
  consentDate: '2026-01-15',
  jobOfferIds: [1],
  recruiterNotes: 'Confidential note',
};

describe('legacy synchronisation', () => {
  let database: TestDatabase;
  let legacyApi: LegacyApiStub;
  let application: TestApplication;

  const addCandidate = () =>
    request(application.server)
      .post('/candidates')
      .set('x-api-key', API_KEY)
      .send(body);

  const syncRow = () => database.client.legacySync.findFirstOrThrow();

  beforeAll(async () => {
    database = await startTestDatabase();
    legacyApi = await startLegacyApiStub();
    application = await startTestApplication(database.url, legacyApi.url);
  });

  beforeEach(async () => {
    await database.reset();
    legacyApi.reset();
    application.clearLogs();
  });

  afterAll(async () => {
    await application?.close();
    await legacyApi?.stop();
    await database?.stop();
  });

  describe('first attempt', () => {
    it('sends three fields and the key, then reports synced', async () => {
      // Arrange
      legacyApi.behaviour = 201;

      // Act
      const response = await addCandidate();

      // Assert
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ legacySyncStatus: 'synced' });
      expect(legacyApi.requests).toHaveLength(1);
      expect(legacyApi.requests[0].headers['x-api-key']).toBe(LEGACY_API_KEY);
      expect(legacyApi.requests[0].body).toEqual({
        firstName: 'Jan',
        lastName: 'Kowalski',
        email: 'jan.kowalski@example.com',
      });
    });

    it.each<{
      behaviour: LegacyBehaviour;
      status: string;
      lastError: string | null;
      permanentlyRejected: boolean;
    }>([
      {
        behaviour: 201,
        status: 'synced',
        lastError: null,
        permanentlyRejected: false,
      },
      {
        behaviour: 409,
        status: 'synced',
        lastError: null,
        permanentlyRejected: false,
      },
      {
        behaviour: 403,
        status: 'failed',
        lastError: 'HTTP 403',
        permanentlyRejected: false,
      },
      {
        behaviour: 400,
        status: 'failed',
        lastError: 'HTTP 400',
        permanentlyRejected: true,
      },
    ])(
      'records $status for $behaviour with no further attempt planned',
      async ({ behaviour, status, lastError, permanentlyRejected }) => {
        // Arrange
        legacyApi.behaviour = behaviour;

        // Act
        const response = await addCandidate();

        // Assert
        expect(response.status).toBe(201);
        expect(response.body).toMatchObject({ legacySyncStatus: status });
        expect(await syncRow()).toMatchObject({
          status,
          lastError,
          permanentlyRejected,
          attempts: 1,
          nextAttemptAt: null,
          leaseExpiresAt: null,
        });
      },
    );

    it.each<{ behaviour: LegacyBehaviour; lastError: string }>([
      { behaviour: 504, lastError: 'HTTP 504' },
      { behaviour: 500, lastError: 'HTTP 500' },
      { behaviour: 'hang', lastError: 'timeout' },
      { behaviour: 'disconnect', lastError: 'no response' },
    ])(
      'stays pending with a retry in 30 seconds after $lastError',
      async ({ behaviour, lastError }) => {
        // Arrange
        legacyApi.behaviour = behaviour;
        const startedAt = Date.now();

        // Act
        const response = await addCandidate();

        // Assert
        expect(response.status).toBe(201);
        expect(response.body).toMatchObject({ legacySyncStatus: 'pending' });
        const row = await syncRow();
        expect(row).toMatchObject({
          status: 'pending',
          attempts: 1,
          lastError,
          leaseExpiresAt: null,
        });
        const delay = row.nextAttemptAt!.getTime() - startedAt;
        expect(delay).toBeGreaterThanOrEqual(30_000);
        expect(delay).toBeLessThan(40_000);
      },
    );

    it('sends after the commit and holds a reservation meanwhile', async () => {
      // Arrange
      let seen: { leaseExpiresAt: Date | null } | undefined;
      legacyApi.onRequest = async () => {
        seen = await syncRow();
      };

      // Act
      await addCandidate();

      // Assert
      expect(seen?.leaseExpiresAt?.getTime()).toBeGreaterThan(Date.now());
    });

    it('answers 201 when the result cannot be saved', async () => {
      // Arrange
      await database.client.$executeRawUnsafe(
        'ALTER TABLE "LegacySync" ADD CONSTRAINT reject_sync CHECK (status <> \'synced\')',
      );

      // Act
      const response = await addCandidate();

      // Assert
      await database.client.$executeRawUnsafe(
        'ALTER TABLE "LegacySync" DROP CONSTRAINT reject_sync',
      );
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ legacySyncStatus: 'pending' });
      expect(await syncRow()).toMatchObject({ status: 'pending', attempts: 0 });
      expect(application.logs()).toContain(
        '"msg":"Legacy synchronisation was interrupted"',
      );
      expect(application.logs()).not.toContain('Error logged');
      expect(application.logs()).not.toContain('jan.kowalski');
    });
  });

  describe('reservation', () => {
    const synchronizeStored = async (sync: object) => {
      const candidate = await database.client.candidate.create({
        data: {
          firstName: 'Jan',
          lastName: 'Kowalski',
          email: 'jan.kowalski@example.com',
          phone: '123456789',
          consentDate: new Date('2026-01-15'),
          legacySync: { create: sync },
        },
      });
      let calls = 0;
      const service = new LegacySyncService(
        database.client as PrismaService,
        {
          addCandidate: () => {
            calls += 1;
            return Promise.resolve({ outcome: 'synced' });
          },
        } as unknown as LegacyApiClient,
      );
      return { candidate, service, calls: () => calls };
    };

    it.each([
      {
        name: 'another caller holds it',
        sync: { leaseExpiresAt: new Date(Date.now() + 60_000) },
      },
      { name: 'an attempt was already made', sync: { attempts: 1 } },
      { name: 'it is already synced', sync: { status: 'synced' } },
    ])('does not send a candidate when $name', async ({ sync }) => {
      // Arrange
      const { candidate, service, calls } = await synchronizeStored(sync);

      // Act
      await service.synchronize(candidate);

      // Assert
      expect(calls()).toBe(0);
    });

    it('reports the stored state of a candidate it cannot reserve', async () => {
      // Arrange
      const { candidate, service } = await synchronizeStored({
        status: 'synced',
      });

      // Act
      const status = await service.synchronize(candidate);

      // Assert
      expect(status).toBe('synced');
    });

    it('sends once when called twice at the same time', async () => {
      // Arrange
      const { candidate, service, calls } = await synchronizeStored({});

      // Act
      await Promise.all([
        service.synchronize(candidate),
        service.synchronize(candidate),
      ]);

      // Assert
      expect(calls()).toBe(1);
    });

    it('takes over an expired reservation', async () => {
      // Arrange
      const { candidate, service, calls } = await synchronizeStored({
        leaseExpiresAt: new Date(Date.now() - 1_000),
      });

      // Act
      await service.synchronize(candidate);

      // Assert
      expect(calls()).toBe(1);
    });
  });

  describe('logs', () => {
    it('name a failed candidate by id without personal data', async () => {
      // Arrange
      legacyApi.behaviour = 400;

      // Act
      await addCandidate();

      // Assert
      const logs = application.logs();
      expect(logs).toContain('Legacy synchronisation failed');
      expect(logs).toContain('"candidateId":1');
      expect(logs).toContain('HTTP 400');
      expect(logs).not.toMatch(/kowalski|123 456|Confidential/i);
      expect(logs).not.toContain(LEGACY_API_KEY);
    });
  });
});
