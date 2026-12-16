import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  API_KEY,
  startTestApplication,
  type TestApplication,
} from './support/application.js';
import { startTestDatabase, type TestDatabase } from './support/database.js';
import {
  startLegacyApiStub,
  type LegacyApiStub,
} from './support/legacy-api.js';

function buildCandidate(overrides: Record<string, unknown> = {}) {
  return {
    firstName: 'Jan',
    lastName: 'Kowalski',
    email: 'jan.kowalski@example.com',
    phone: '+48 123 456 789',
    consentDate: '2026-01-15',
    jobOfferIds: [1, 6],
    ...overrides,
  };
}

const noRows = { candidates: 0, links: 0, syncs: 0 };
const oneCandidate = { candidates: 1, links: 2, syncs: 1 };

describe('candidates', () => {
  let database: TestDatabase;
  let application: TestApplication;
  let legacyApi: LegacyApiStub;

  const addCandidate = (body: object) =>
    request(application.server)
      .post('/candidates')
      .set('x-api-key', API_KEY)
      .send(body);

  const storedRows = async () => ({
    candidates: await database.client.candidate.count(),
    links: await database.client.candidateJobOffer.count(),
    syncs: await database.client.legacySync.count(),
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

  describe('adding', () => {
    it('returns the stored candidate with status new', async () => {
      // Arrange
      const body = buildCandidate({
        yearsOfExperience: 5,
        recruiterNotes: 'Dostępny od lutego',
      });

      // Act
      const response = await addCandidate(body);

      // Assert
      expect(response.status).toBe(201);
      expect(response.body).toEqual({
        id: 1,
        firstName: 'Jan',
        lastName: 'Kowalski',
        email: 'jan.kowalski@example.com',
        phone: '+48 123 456 789',
        consentDate: '2026-01-15',
        yearsOfExperience: 5,
        recruiterNotes: 'Dostępny od lutego',
        status: 'new',
        jobOffers: [
          { id: 1, title: expect.any(String) as string },
          { id: 6, title: expect.any(String) as string },
        ],
        legacySyncStatus: 'synced',
        createdAt: expect.stringMatching(/^\d{4}-.+Z$/) as string,
      });
    });

    it('stores the candidate, both links and a synchronisation row', async () => {
      // Arrange
      const body = buildCandidate();

      // Act
      await addCandidate(body);

      // Assert
      expect(await storedRows()).toEqual(oneCandidate);
      expect(await database.client.legacySync.findFirst()).toMatchObject({
        status: 'synced',
        attempts: 1,
      });
    });

    it('returns null for optional fields that were not sent', async () => {
      // Arrange
      const body = buildCandidate();

      // Act
      const response = await addCandidate(body);

      // Assert
      expect(response.body).toMatchObject({
        yearsOfExperience: null,
        recruiterNotes: null,
      });
    });

    it('stores the requested status', async () => {
      // Arrange
      const body = buildCandidate({ status: 'accepted' });

      // Act
      const response = await addCandidate(body);

      // Assert
      expect(response.body).toMatchObject({ status: 'accepted' });
    });

    it('links a repeated job offer once', async () => {
      // Arrange
      const body = buildCandidate({ jobOfferIds: [2, 2] });

      // Act
      const response = await addCandidate(body);

      // Assert
      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({ jobOffers: [{ id: 2 }] });
    });
  });

  describe('rejected data', () => {
    it.each([
      'firstName',
      'lastName',
      'email',
      'phone',
      'consentDate',
      'jobOfferIds',
    ])('returns 400 and stores nothing without %s', async (field) => {
      // Arrange
      const body = buildCandidate({ [field]: undefined });

      // Act
      const response = await addCandidate(body);

      // Assert
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        message: 'Validation failed',
        errors: [{ field }],
      });
      expect(await storedRows()).toEqual(noRows);
      expect(legacyApi.requests).toEqual([]);
    });

    it('returns 400 for an empty list of job offers', async () => {
      // Arrange
      const body = buildCandidate({ jobOfferIds: [] });

      // Act
      const response = await addCandidate(body);

      // Assert
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        errors: [{ field: 'jobOfferIds' }],
      });
      expect(await storedRows()).toEqual(noRows);
      expect(legacyApi.requests).toEqual([]);
    });

    it('names the job offers that do not exist and stores nothing', async () => {
      // Arrange
      const body = buildCandidate({ jobOfferIds: [1, 998, 999] });

      // Act
      const response = await addCandidate(body);

      // Assert
      expect(response.status).toBe(400);
      expect(response.body).toEqual({
        message: 'Validation failed',
        errors: [
          {
            field: 'jobOfferIds',
            message: 'Job offers do not exist: 998, 999',
          },
        ],
      });
      expect(await storedRows()).toEqual(noRows);
      expect(legacyApi.requests).toEqual([]);
    });

    it.each([
      {
        name: 'a missing offer',
        ids: [1, 999],
        fields: ['email', 'jobOfferIds'],
      },
      { name: 'existing offers', ids: [1], fields: ['email'] },
    ])('reports field errors together with $name', async ({ ids, fields }) => {
      // Arrange
      const body = buildCandidate({ email: 'bad', jobOfferIds: ids });

      // Act
      const response = await addCandidate(body);

      // Assert
      const { errors } = response.body as { errors: { field: string }[] };
      expect(errors.map(({ field }) => field)).toEqual(fields);
    });

    it('returns 400 for an email that is not valid Unicode', async () => {
      // Arrange
      const body = buildCandidate({ email: 'a\ud800@example.com' });

      // Act
      const response = await addCandidate(body);

      // Assert
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({ errors: [{ field: 'email' }] });
    });

    it('reports the required fields for a list of candidates', async () => {
      // Arrange
      const body = [buildCandidate()];

      // Act
      const response = await addCandidate(body);

      // Assert
      const { errors } = response.body as { errors: { field: string }[] };
      expect(errors).toHaveLength(6);
      expect(await storedRows()).toEqual(noRows);
    });

    it.each(['notes', 'recruiterNotes', 'jobOfferIds'])(
      'returns 400 when %s is nested too deeply',
      async (field) => {
        // Arrange
        const nested = `${'['.repeat(5000)}${']'.repeat(5000)}`;
        const body = JSON.stringify(
          buildCandidate({ [field]: 'NESTED' }),
        ).replace('"NESTED"', nested);
        const call = request(application.server)
          .post('/candidates')
          .set('x-api-key', API_KEY)
          .set('content-type', 'application/json');

        // Act
        const response = await call.send(body);

        // Assert
        expect(response.status).toBe(400);
        expect(response.body).toEqual({
          message: 'Request body is nested too deeply',
        });
        expect(await storedRows()).toEqual(noRows);
      },
    );

    it.each([
      { name: 'an empty list', type: 'application/json', body: '[]' },
      { name: 'a list of objects', type: 'application/json', body: '[{}]' },
      { name: 'plain text', type: 'text/plain', body: 'Jan' },
      { name: 'empty', type: 'application/json', body: '' },
    ])('returns 400 for a body that is $name', async ({ type, body }) => {
      // Arrange
      const call = request(application.server)
        .post('/candidates')
        .set('x-api-key', API_KEY)
        .set('content-type', type);

      // Act
      const response = await call.send(body);

      // Assert
      expect(response.status).toBe(400);
      expect(await storedRows()).toEqual(noRows);
    });
  });

  describe('listing', () => {
    const listCandidates = (query = '') =>
      request(application.server)
        .get(`/candidates${query}`)
        .set('x-api-key', API_KEY);

    // Inserts candidates directly, so that the creation time can be chosen.
    const storeCandidates = async (
      count: number,
      {
        jobOfferIds = [1],
        createdAt = new Date('2026-01-15T10:00:00.000Z'),
        prefix = 'candidate',
      } = {},
    ) => {
      const stored = await database.client.candidate.createManyAndReturn({
        data: Array.from({ length: count }, (_, index) => ({
          firstName: 'Jan',
          lastName: 'Kowalski',
          email: `${prefix}-${index}@example.com`,
          phone: '+48 123 456 789',
          consentDate: new Date('2026-01-15'),
          createdAt,
        })),
        select: { id: true },
      });
      const ids = stored.map(({ id }) => id);
      await database.client.candidateJobOffer.createMany({
        data: ids.flatMap((candidateId) =>
          jobOfferIds.map((jobOfferId) => ({ candidateId, jobOfferId })),
        ),
      });
      await database.client.legacySync.createMany({
        data: ids.map((candidateId) => ({ candidateId })),
      });
      return ids;
    };

    const idsOf = (body: unknown) =>
      (body as { data: { id: number }[] }).data.map(({ id }) => id);

    it('returns an empty list when there are no candidates', async () => {
      // Act
      const response = await listCandidates();

      // Assert
      expect(response.status).toBe(200);
      expect(response.body).toEqual({
        data: [],
        pagination: { page: 1, limit: 20, total: 0, totalPages: 0 },
      });
    });

    it('returns each candidate as the creation response did', async () => {
      // Arrange
      const created = await addCandidate(
        buildCandidate({ yearsOfExperience: 5, recruiterNotes: 'Notatka' }),
      );

      // Act
      const response = await listCandidates();

      // Assert
      expect(response.body).toEqual({
        data: [created.body],
        pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
    });

    it('orders by creation time and then by id, both descending', async () => {
      // Arrange
      const [newest] = await storeCandidates(1, {
        createdAt: new Date('2026-03-01T00:00:00.000Z'),
        prefix: 'newest',
      });
      const [first, second] = await storeCandidates(2, { prefix: 'same' });
      const [oldest] = await storeCandidates(1, {
        createdAt: new Date('2025-01-01T00:00:00.000Z'),
        prefix: 'oldest',
      });

      // Act
      const response = await listCandidates();

      // Assert
      expect(idsOf(response.body)).toEqual([newest, second, first, oldest]);
    });

    it('returns 20 candidates on a page by default', async () => {
      // Arrange
      await storeCandidates(21);

      // Act
      const response = await listCandidates();

      // Assert
      expect(idsOf(response.body)).toHaveLength(20);
      expect(response.body).toMatchObject({
        pagination: { page: 1, limit: 20, total: 21, totalPages: 2 },
      });
    });

    it.each(['?page=3&limit=2', '?page=99999999999999999999&limit=100'])(
      'returns an empty page out of range for %s',
      async (query) => {
        // Arrange
        await storeCandidates(3);

        // Act
        const response = await listCandidates(query);

        // Assert
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({
          data: [],
          pagination: { total: 3 },
        });
      },
    );

    it('returns only the candidates of the job offer', async () => {
      // Arrange
      const matching = await storeCandidates(2, {
        jobOfferIds: [1, 6],
        prefix: 'matching',
      });
      await storeCandidates(1, { jobOfferIds: [2], prefix: 'other' });

      // Act
      const response = await listCandidates('?jobOfferId=6');

      // Assert
      expect(idsOf(response.body)).toEqual([...matching].reverse());
      expect(response.body).toMatchObject({ pagination: { total: 2 } });
    });

    it('lists a filtered candidate once with all job offers', async () => {
      // Arrange
      await storeCandidates(1, { jobOfferIds: [1, 6] });

      // Act
      const response = await listCandidates('?jobOfferId=1');

      // Assert
      expect(response.body).toMatchObject({
        data: [{ jobOffers: [{ id: 1 }, { id: 6 }] }],
        pagination: { total: 1 },
      });
      expect(idsOf(response.body)).toHaveLength(1);
    });

    it.each(['999', '99999999999999999999'])(
      'returns an empty list for the unknown job offer %s',
      async (jobOfferId) => {
        // Arrange
        await storeCandidates(1);

        // Act
        const response = await listCandidates(`?jobOfferId=${jobOfferId}`);

        // Assert
        expect(response.status).toBe(200);
        expect(response.body).toMatchObject({
          data: [],
          pagination: { total: 0, totalPages: 0 },
        });
      },
    );

    it('returns each of 1000 candidates of one offer exactly once', async () => {
      // Arrange
      const stored = await storeCandidates(1000);
      await storeCandidates(5, { jobOfferIds: [2], prefix: 'other' });
      const pages = Array.from({ length: 10 }, (_, index) => index + 1);

      // Act
      const responses = await Promise.all(
        pages.map((page) =>
          listCandidates(`?jobOfferId=1&limit=100&page=${page}`),
        ),
      );

      // Assert
      expect(responses.flatMap(({ body }) => idsOf(body))).toEqual(
        [...stored].reverse(),
      );
      expect(responses[0].body).toMatchObject({
        pagination: { total: 1000, totalPages: 10 },
      });
    });

    it('lists every invalid parameter', async () => {
      // Act
      const response = await listCandidates('?page=0&limit=101&jobOfferId=x');

      // Assert
      expect(response.status).toBe(400);
      expect(response.body).toMatchObject({
        message: 'Validation failed',
        errors: [
          { field: 'page' },
          { field: 'limit' },
          { field: 'jobOfferId' },
        ],
      });
    });

    it('ignores an unknown parameter', async () => {
      // Act
      const response = await listCandidates('?sort=email');

      // Assert
      expect(response.status).toBe(200);
    });

    it('describes the endpoint and its parameters', async () => {
      // Act
      const response = await request(application.server).get('/docs-json');

      // Assert
      const { paths } = response.body as {
        paths: Record<
          string,
          { get: { parameters: { name: string }[]; responses: object } }
        >;
      };
      const { parameters, responses } = paths['/candidates'].get;
      expect(parameters.map(({ name }) => name)).toEqual([
        'page',
        'limit',
        'jobOfferId',
      ]);
      expect(Object.keys(responses)).toEqual([
        '200',
        '400',
        '401',
        '429',
        '500',
      ]);
    });
  });

  describe('unique email', () => {
    it('returns 409 for the same email in another letter case', async () => {
      // Arrange
      await addCandidate(buildCandidate());
      const body = buildCandidate({ email: 'Jan.KOWALSKI@example.com' });

      // Act
      const response = await addCandidate(body);

      // Assert
      expect(response.status).toBe(409);
      expect(response.body).toEqual({
        message: 'A candidate with this email already exists',
      });
      expect(await storedRows()).toEqual(oneCandidate);
      expect(legacyApi.requests).toHaveLength(1);
    });

    it('accepts only one of two simultaneous requests', async () => {
      // Arrange
      const body = buildCandidate();

      // Act
      const responses = await Promise.all([
        addCandidate(body),
        addCandidate(body),
      ]);

      // Assert
      expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
      expect(await storedRows()).toEqual(oneCandidate);
      expect(legacyApi.requests).toHaveLength(1);
    });
  });

  describe('interrupted transaction', () => {
    it('stores nothing when the last write fails', async () => {
      // Arrange
      await database.client.$executeRawUnsafe(
        'ALTER TABLE "LegacySync" ADD CONSTRAINT reject_all CHECK (false)',
      );

      // Act
      const response = await addCandidate(buildCandidate());

      // Assert
      await database.client.$executeRawUnsafe(
        'ALTER TABLE "LegacySync" DROP CONSTRAINT reject_all',
      );
      expect(response.status).toBe(500);
      expect(response.body).toEqual({ message: 'Internal server error' });
      expect(await storedRows()).toEqual(noRows);
      expect(application.logs()).not.toContain('jan.kowalski');
      expect(application.logs()).not.toContain('Kowalski');
      expect(legacyApi.requests).toEqual([]);
    });
  });

  describe('documentation', () => {
    it('gives an example message for an error response', async () => {
      // Arrange
      const path = '/docs-json';

      // Act
      const response = await request(application.server).get(path);

      // Assert
      expect(response.body).toHaveProperty(
        [
          'paths',
          '/candidates',
          'post',
          'responses',
          '409',
          'content',
          'application/json',
          'example',
        ],
        { message: 'A candidate with this email already exists' },
      );
    });

    it('describes the endpoint with all response codes', async () => {
      // Arrange
      const path = '/docs-json';

      // Act
      const response = await request(application.server).get(path);

      // Assert
      const { paths } = response.body as {
        paths: Record<string, { post: { responses: object } }>;
      };
      expect(Object.keys(paths['/candidates'].post.responses).sort()).toEqual([
        '201',
        '400',
        '401',
        '409',
        '413',
        '415',
        '429',
        '500',
      ]);
    });
  });
});
