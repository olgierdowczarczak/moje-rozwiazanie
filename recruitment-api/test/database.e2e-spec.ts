import { ConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseModule } from '../src/database/database.module.js';
import { PrismaService } from '../src/database/prisma.service.js';
import {
  runPrisma,
  startTestDatabase,
  type TestDatabase,
} from './support/database.js';

function buildCandidate(email = 'jan.kowalski@example.com') {
  return {
    firstName: 'Jan',
    lastName: 'Kowalski',
    email,
    phone: '+48 123 456 789',
    consentDate: new Date('2026-12-15'),
  };
}

describe('database', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await startTestDatabase();
  });

  beforeEach(async () => {
    await database.reset();
  });

  afterAll(async () => {
    await database?.stop();
  });

  describe('server', () => {
    it('runs on PostgreSQL 18', async () => {
      // Arrange
      const readVersion = () =>
        database.client.$queryRaw<{ server_version: string }[]>`
          SHOW server_version
        `;

      // Act
      const [row] = await readVersion();

      // Assert
      expect(row.server_version).toMatch(/^18\./);
    });
  });

  describe('migrations', () => {
    it.each([
      { table: 'jobOffer', expected: 15 },
      { table: 'recruiter', expected: 5 },
    ] as const)(
      'seeds $expected rows of $table on an empty database',
      async ({ table, expected }) => {
        // Arrange
        const delegate = database.client[table] as {
          count(): Promise<number>;
        };

        // Act
        const count = await delegate.count();

        // Assert
        expect(count).toBe(expected);
      },
    );

    it('keeps non-ASCII characters of the seed data', async () => {
      // Arrange
      const email = 'katarzyna.wisniewska@example.com';

      // Act
      const recruiter = await database.client.recruiter.findUnique({
        where: { email },
      });

      // Assert
      expect(recruiter?.name).toBe('Katarzyna Wiśniewska');
    });

    it('does not duplicate seed data when run again', async () => {
      // Arrange
      const before = await database.client.jobOffer.count();

      // Act
      database.migrate();

      // Assert
      expect(await database.client.jobOffer.count()).toBe(before);
      expect(await database.client.recruiter.count()).toBe(5);
    });

    it('matches the Prisma schema', () => {
      // Arrange
      const command =
        'migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code';

      // Act
      const diff = () => runPrisma(command, database.url);

      // Assert
      expect(diff).not.toThrow();
    });
  });

  describe('constraints', () => {
    it('applies the default states to a new candidate', async () => {
      // Arrange
      const data = { ...buildCandidate(), legacySync: { create: {} } };

      // Act
      const candidate = await database.client.candidate.create({
        data,
        include: { legacySync: true },
      });

      // Assert
      expect(candidate.status).toBe('new');
      expect(candidate.legacySync).toMatchObject({
        status: 'pending',
        attempts: 0,
        permanentlyRejected: false,
        // Due at once, so an interrupted first attempt is retried (FR-2.6).
        nextAttemptAt: expect.any(Date) as Date,
        leaseExpiresAt: null,
      });
    });

    it('rejects a second candidate with the same email', async () => {
      // Arrange
      await database.client.candidate.create({ data: buildCandidate() });

      // Act
      const creation = database.client.candidate.create({
        data: buildCandidate(),
      });

      // Assert
      await expect(creation).rejects.toMatchObject({ code: 'P2002' });
    });

    it('accepts only one of two simultaneous inserts of an email', async () => {
      // Arrange
      const create = () =>
        database.client.candidate.create({ data: buildCandidate() });

      // Act
      const results = await Promise.allSettled([create(), create()]);

      // Assert
      expect(results.map((result) => result.status).sort()).toEqual([
        'fulfilled',
        'rejected',
      ]);
    });

    it.each(['Jan.Kowalski@example.com', 'Łukasz@example.com'])(
      'rejects %s because of the uppercase letter',
      async (email) => {
        // Arrange
        const data = buildCandidate(email);

        // Act
        const creation = database.client.candidate.create({ data });

        // Assert
        await expect(creation).rejects.toThrow(
          'Candidate_email_lowercase_check',
        );
      },
    );

    it('accepts a lowercase email with non-ASCII characters', async () => {
      // Arrange
      const data = buildCandidate('józef.łącki@example.com');

      // Act
      const candidate = await database.client.candidate.create({ data });

      // Assert
      expect(candidate.email).toBe('józef.łącki@example.com');
    });

    it('rejects the same job offer linked twice', async () => {
      // Arrange
      const data = {
        ...buildCandidate(),
        jobOffers: { create: [{ jobOfferId: 1 }, { jobOfferId: 1 }] },
      };

      // Act
      const creation = database.client.candidate.create({ data });

      // Assert
      await expect(creation).rejects.toMatchObject({ code: 'P2002' });
    });

    it('stores nothing when a linked job offer does not exist', async () => {
      // Arrange
      const data = {
        ...buildCandidate(),
        jobOffers: { create: [{ jobOfferId: 1 }, { jobOfferId: 999 }] },
      };

      // Act
      const creation = database.client.candidate.create({ data });

      // Assert
      await expect(creation).rejects.toMatchObject({ code: 'P2003' });
      expect(await database.client.candidate.count()).toBe(0);
    });

    it('rejects a second synchronisation row for a candidate', async () => {
      // Arrange
      const { id } = await database.client.candidate.create({
        data: { ...buildCandidate(), legacySync: { create: {} } },
      });

      // Act
      const creation = database.client.legacySync.create({
        data: { candidateId: id },
      });

      // Assert
      await expect(creation).rejects.toMatchObject({ code: 'P2002' });
    });

    it('rejects removal of a job offer that has candidates', async () => {
      // Arrange
      await database.client.candidate.create({
        data: {
          ...buildCandidate(),
          jobOffers: { create: { jobOfferId: 1 } },
        },
      });

      // Act
      const removal = database.client.jobOffer.delete({ where: { id: 1 } });

      // Assert
      await expect(removal).rejects.toMatchObject({ code: 'P2003' });
    });
  });

  describe('test cleanup', () => {
    it('removes candidates with related rows and keeps seed data', async () => {
      // Arrange
      await database.client.candidate.create({
        data: {
          ...buildCandidate(),
          jobOffers: { create: { jobOfferId: 1 } },
          legacySync: { create: {} },
        },
      });

      // Act
      await database.reset();

      // Assert
      expect(await database.client.candidate.count()).toBe(0);
      expect(await database.client.candidateJobOffer.count()).toBe(0);
      expect(await database.client.legacySync.count()).toBe(0);
      expect(await database.client.jobOffer.count()).toBe(15);
    });
  });

  describe('DatabaseModule', () => {
    it('provides a client connected to the configured database', async () => {
      // Arrange
      const module = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
          DatabaseModule,
        ],
      })
        .overrideProvider(ConfigService)
        .useValue({ get: () => database.url })
        .compile();

      // Act
      const count = await module.get(PrismaService).jobOffer.count();

      // Assert
      expect(count).toBe(15);
      await module.close();
    });
  });
});
