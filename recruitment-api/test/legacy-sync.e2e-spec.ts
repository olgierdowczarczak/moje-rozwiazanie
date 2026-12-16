import { setTimeout } from 'node:timers/promises';
import request from 'supertest';
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import type { PrismaService } from '../src/database/prisma.service.js';
import type { Prisma } from '../src/generated/prisma/client.js';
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

  const storeCandidate = (
    sync: Prisma.LegacySyncCreateWithoutCandidateInput = {},
    email = 'jan.kowalski@example.com',
  ) =>
    database.client.candidate.create({
      data: {
        firstName: 'Jan',
        lastName: 'Kowalski',
        email,
        phone: '123456789',
        consentDate: new Date('2026-01-15'),
        legacySync: { create: sync },
      },
    });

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

  describe('fast retries', () => {
    const retryPending = () =>
      application.get(LegacySyncService).retryPending();

    afterEach(() => {
      vi.useRealTimers();
    });

    it.each<{ behaviour: LegacyBehaviour }>([
      { behaviour: 504 },
      { behaviour: 'hang' },
    ])(
      'sends a candidate again after $behaviour and marks it synced',
      async ({ behaviour }) => {
        // Arrange
        legacyApi.behaviour = behaviour;
        await addCandidate();
        legacyApi.behaviour = 201;
        vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 31_000 });

        // Act
        await retryPending();

        // Assert
        expect(legacyApi.requests).toHaveLength(2);
        expect(await syncRow()).toMatchObject({
          status: 'synced',
          attempts: 2,
          lastError: null,
          nextAttemptAt: null,
          leaseExpiresAt: null,
        });
      },
    );

    it('waits until the next attempt is due', async () => {
      // Arrange
      await storeCandidate({
        attempts: 1,
        nextAttemptAt: new Date(Date.now() + 5_000),
      });

      // Act
      await retryPending();

      // Assert
      expect(legacyApi.requests).toHaveLength(0);
    });

    it.each([
      { attempts: 1, seconds: 60 },
      { attempts: 2, seconds: 120 },
      { attempts: 6, seconds: 1920 },
      { attempts: 7, seconds: 3600 },
      { attempts: 8, seconds: 3600 },
    ])(
      'waits $seconds s after $attempts earlier attempts and another error',
      async ({ attempts, seconds }) => {
        // Arrange
        legacyApi.behaviour = 504;
        await storeCandidate({ attempts });
        vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 1_000 });

        // Act
        await retryPending();

        // Assert
        const row = await syncRow();
        expect(row.nextAttemptAt!.getTime() - Date.now()).toBe(seconds * 1000);
      },
    );

    it('marks the candidate failed after the tenth attempt', async () => {
      // Arrange
      legacyApi.behaviour = 504;
      await storeCandidate({ attempts: 9 });

      // Act
      await retryPending();

      // Assert
      expect(await syncRow()).toMatchObject({
        status: 'failed',
        attempts: 10,
        lastError: 'HTTP 504',
        permanentlyRejected: false,
        nextAttemptAt: null,
      });
      expect(application.logs()).toContain('Legacy synchronisation failed');
    });

    it('sends nothing more for a candidate that used all attempts', async () => {
      // Arrange
      legacyApi.behaviour = 504;
      await storeCandidate({ attempts: 9 });
      await retryPending();
      vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });

      // Act
      await retryPending();

      // Assert
      expect(legacyApi.requests).toHaveLength(1);
    });

    it.each<{ behaviour: LegacyBehaviour; permanentlyRejected: boolean }>([
      { behaviour: 400, permanentlyRejected: true },
      { behaviour: 403, permanentlyRejected: false },
    ])(
      'stops fast retries after $behaviour',
      async ({ behaviour, permanentlyRejected }) => {
        // Arrange
        legacyApi.behaviour = behaviour;
        await storeCandidate({ attempts: 1 });

        // Act
        await retryPending();

        // Assert
        expect(await syncRow()).toMatchObject({
          status: 'failed',
          permanentlyRejected,
          nextAttemptAt: null,
        });
      },
    );

    it('resumes a candidate left pending before a restart', async () => {
      // Arrange
      await storeCandidate({
        leaseExpiresAt: new Date(Date.now() - 1_000),
      });
      const restarted = await startTestApplication(database.url, legacyApi.url);

      // Act
      await restarted.get(LegacySyncService).retryPending();

      // Assert
      await restarted.close();
      expect(legacyApi.requests).toHaveLength(1);
      expect(await syncRow()).toMatchObject({ status: 'synced' });
    });

    it('leaves a reserved candidate alone', async () => {
      // Arrange
      await storeCandidate({ leaseExpiresAt: new Date(Date.now() + 60_000) });

      // Act
      await retryPending();

      // Assert
      expect(legacyApi.requests).toHaveLength(0);
    });

    it('sends each candidate once when two runs overlap', async () => {
      // Arrange
      await storeCandidate({}, 'first@example.com');
      await storeCandidate({}, 'second@example.com');

      // Act
      await Promise.all([retryPending(), retryPending()]);

      // Assert
      expect(legacyApi.requests).toHaveLength(2);
    });

    it('continues with the next candidate when a result cannot be saved', async () => {
      // Arrange
      await database.client.$executeRawUnsafe(
        'ALTER TABLE "LegacySync" ADD CONSTRAINT reject_first CHECK ("candidate_id" <> 1 OR status <> \'synced\')',
      );
      await storeCandidate({}, 'first@example.com');
      await storeCandidate({}, 'second@example.com');

      // Act
      await retryPending();

      // Assert
      await database.client.$executeRawUnsafe(
        'ALTER TABLE "LegacySync" DROP CONSTRAINT reject_first',
      );
      expect(legacyApi.requests).toHaveLength(2);
      expect(
        await database.client.legacySync.findMany({
          orderBy: { candidateId: 'asc' },
          select: { status: true, attempts: true },
        }),
      ).toEqual([
        { status: 'pending', attempts: 0 },
        { status: 'synced', attempts: 1 },
      ]);
      expect(application.logs()).toContain(
        'Legacy synchronisation was interrupted',
      );
      expect(application.logs()).not.toContain('first@example.com');
    });

    it('finishes the current candidate and no other when the application stops', async () => {
      // Arrange
      await storeCandidate({}, 'first@example.com');
      await storeCandidate({}, 'second@example.com');
      const stopped = await startTestApplication(database.url, legacyApi.url);
      let syncedWhenClosed: Promise<number> | undefined;
      legacyApi.onRequest = async () => {
        syncedWhenClosed = stopped.close().then(() =>
          database.client.legacySync.count({
            where: { status: 'synced', leaseExpiresAt: null },
          }),
        );
        await setTimeout(200);
      };

      // Act
      await stopped.get(LegacySyncService).retryPending();

      // Assert
      expect(await syncedWhenClosed).toBe(1);
      expect(legacyApi.requests).toHaveLength(1);
    });
  });

  describe('shutdown', () => {
    it('saves the result of a first attempt before closing', async () => {
      // Arrange
      const candidate = await storeCandidate();
      const stopped = await startTestApplication(database.url, legacyApi.url);
      let syncedWhenClosed: Promise<number> | undefined;
      legacyApi.onRequest = async () => {
        syncedWhenClosed = stopped
          .close()
          .then(() =>
            database.client.legacySync.count({ where: { status: 'synced' } }),
          );
        await setTimeout(200);
      };

      // Act
      await stopped.get(LegacySyncService).synchronize(candidate);

      // Assert
      expect(await syncedWhenClosed).toBe(1);
    });
  });

  describe('retry of failed candidates', () => {
    const retryFailed = () => application.get(LegacySyncService).retryFailed();

    const failed = {
      status: 'failed',
      attempts: 10,
      lastError: 'HTTP 504',
      nextAttemptAt: null,
    } as const;

    it.each([
      { after: 'all fast attempts', sync: failed },
      {
        after: 'a refused key',
        sync: { ...failed, attempts: 1, lastError: 'HTTP 403' },
      },
    ])('marks a candidate failed after $after as synced', async ({ sync }) => {
      // Arrange
      await storeCandidate(sync);

      // Act
      await retryFailed();

      // Assert
      expect(await syncRow()).toMatchObject({
        status: 'synced',
        lastError: null,
      });
    });

    it.each<{ behaviour: LegacyBehaviour }>([
      { behaviour: 504 },
      { behaviour: 403 },
      { behaviour: 'disconnect' },
    ])(
      'keeps a candidate failed after $behaviour for the next run',
      async ({ behaviour }) => {
        // Arrange
        legacyApi.behaviour = behaviour;
        await storeCandidate(failed);
        await retryFailed();

        // Act
        await retryFailed();

        // Assert
        expect(legacyApi.requests).toHaveLength(2);
        expect(await syncRow()).toMatchObject({
          status: 'failed',
          attempts: 12,
          nextAttemptAt: null,
          leaseExpiresAt: null,
        });
        expect(application.logs()).not.toContain(
          'Legacy synchronisation failed',
        );
      },
    );

    it('does not send a permanently rejected candidate', async () => {
      // Arrange
      await storeCandidate({ ...failed, permanentlyRejected: true });

      // Act
      await retryFailed();

      // Assert
      expect(legacyApi.requests).toHaveLength(0);
    });

    it('stops sending a candidate once it is rejected with 400', async () => {
      // Arrange
      legacyApi.behaviour = 400;
      await storeCandidate(failed);
      await retryFailed();

      // Act
      await retryFailed();

      // Assert
      expect(legacyApi.requests).toHaveLength(1);
      expect(application.logs()).toContain('Legacy synchronisation failed');
    });

    it('logs how many candidates were synced and how many still fail', async () => {
      // Arrange
      await storeCandidate(failed, 'first@example.com');
      await storeCandidate(failed, 'second@example.com');
      await storeCandidate(failed, 'third@example.com');
      legacyApi.onRequest = () => {
        legacyApi.behaviour = legacyApi.requests.length === 1 ? 201 : 504;
        return Promise.resolve();
      };

      // Act
      await retryFailed();

      // Assert
      expect(application.logs()).toContain('"synced":1,"failed":2');
      expect(application.logs()).not.toContain('@example.com');
    });

    it('sends a candidate once when two runs overlap', async () => {
      // Arrange
      await storeCandidate(failed);

      // Act
      await Promise.all([retryFailed(), retryFailed()]);

      // Assert
      expect(legacyApi.requests).toHaveLength(1);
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
