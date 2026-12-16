import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  API_KEY,
  LEGACY_API_KEY,
  startTestApplication,
  type TestApplication,
} from './support/application.js';

const candidate = {
  lastName: 'Kowalski',
  email: 'jan.kowalski@example.com',
  phone: '+48 123 456 789',
  recruiterNotes: 'confidential remark',
};

const secrets = [API_KEY, ...Object.values(candidate)];

describe('security', () => {
  let application: TestApplication;

  beforeAll(async () => {
    application = await startTestApplication();
  });

  beforeEach(() => {
    application.clearLogs();
  });

  afterAll(async () => {
    await application?.close();
  });

  describe('API key', () => {
    it('allows a request with the configured key', async () => {
      // Arrange
      const call = request(application.server)
        .post('/probe')
        .set('x-api-key', API_KEY);

      // Act
      const response = await call.send(candidate);

      // Assert
      expect(response.status).toBe(201);
    });

    it.each([
      { name: 'a wrong key', key: 'wrong-key' },
      { name: 'the Legacy API key', key: LEGACY_API_KEY },
      { name: 'an empty key', key: '' },
    ])('rejects $name', async ({ key }) => {
      // Arrange
      const call = request(application.server)
        .post('/probe')
        .set('x-api-key', key);

      // Act
      const response = await call.send(candidate);

      // Assert
      expect(response.status).toBe(401);
      expect(response.body).toEqual({ message: 'Invalid or missing API key' });
    });

    it('rejects a key passed in the query string', async () => {
      // Arrange
      const path = `/probe?x-api-key=${API_KEY}`;

      // Act
      const response = await request(application.server)
        .post(path)
        .send(candidate);

      // Assert
      expect(response.status).toBe(401);
    });

    it('checks the key before the request data', async () => {
      // Arrange
      const data = {};

      // Act
      const response = await request(application.server)
        .post('/probe')
        .send(data);

      // Assert
      expect(response.status).toBe(401);
    });
  });

  describe('candidate endpoints', () => {
    it.each([
      { name: 'without a key', headers: {} },
      { name: 'with a wrong key', headers: { 'x-api-key': 'wrong-key' } },
    ])('rejects adding a candidate $name', async ({ headers }) => {
      // Arrange
      const call = request(application.server).post('/candidates').set(headers);

      // Act
      const response = await call.send(candidate);

      // Assert
      expect(response.status).toBe(401);
    });

    it.each([
      { name: 'without a key', headers: {} },
      { name: 'with a wrong key', headers: { 'x-api-key': 'wrong-key' } },
    ])('rejects listing candidates $name', async ({ headers }) => {
      // Arrange
      const call = request(application.server).get('/candidates').set(headers);

      // Act
      const response = await call;

      // Assert
      expect(response.status).toBe(401);
    });
  });

  describe('documentation', () => {
    it.each(['/docs', '/docs/swagger-ui-bundle.js', '/docs-json'])(
      'serves %s without a key',
      async (path) => {
        // Arrange
        const call = request(application.server).get(path);

        // Act
        const response = await call;

        // Assert
        expect(response.status).toBe(200);
      },
    );

    it('declares the key header for all operations', async () => {
      // Arrange
      const path = '/docs-json';

      // Act
      const response = await request(application.server).get(path);

      // Assert
      expect(response.body).toMatchObject({
        info: { title: 'Recruitment API' },
        components: {
          securitySchemes: {
            'x-api-key': { type: 'apiKey', in: 'header', name: 'x-api-key' },
          },
        },
        security: [{ 'x-api-key': [] }],
      });
    });
  });

  describe('request logs', () => {
    it('records the method, the path without query and the status', async () => {
      // Arrange
      const call = request(application.server)
        .post(`/probe?email=${candidate.email}`)
        .set('x-api-key', API_KEY);

      // Act
      await call.send(candidate);

      // Assert
      expect(JSON.parse(application.logs())).toMatchObject({
        req: { method: 'POST', path: '/probe' },
        res: { statusCode: 201 },
      });
    });

    it.each([
      {
        name: 'a successful request',
        send: () =>
          request(application.server)
            .post('/probe')
            .set('x-api-key', API_KEY)
            .send(candidate),
      },
      {
        name: 'invalid data',
        send: () =>
          request(application.server)
            .post('/probe')
            .set('x-api-key', API_KEY)
            .send({ ...candidate, lastName: '' }),
      },
      {
        name: 'invalid JSON',
        send: () =>
          request(application.server)
            .post('/probe')
            .set('x-api-key', API_KEY)
            .set('content-type', 'application/json')
            .send(`{"email": ${candidate.email}}`),
      },
      {
        name: 'a rejected key',
        send: () =>
          request(application.server)
            .post('/probe')
            .set('x-api-key', `${API_KEY}-wrong`)
            .send(candidate),
      },
      {
        name: 'an unexpected error',
        send: () =>
          request(application.server)
            .get('/probe/failure')
            .set('x-api-key', API_KEY),
      },
    ])('contain no key or candidate data after $name', async ({ send }) => {
      // Arrange
      const call = () => send();

      // Act
      await call();

      // Assert
      expect(application.logs()).toContain('"/probe');
      for (const secret of secrets) {
        expect(application.logs()).not.toContain(secret);
      }
    });

    it.each([
      { name: 'invalid JSON', body: '{"email":', status: 400 },
      {
        name: 'a body that is too large',
        body: ' '.repeat(200_000),
        status: 413,
      },
    ])('records a request with $name once', async ({ body, status }) => {
      // Arrange
      const call = request(application.server)
        .post('/probe?trace=1')
        .set('x-api-key', API_KEY)
        .set('content-type', 'application/json');

      // Act
      await call.send(body);

      // Assert
      expect(JSON.parse(application.logs())).toMatchObject({
        method: 'POST',
        path: '/probe',
        statusCode: status,
      });
    });

    it('records the error type in the request line of a failure', async () => {
      // Arrange
      const call = request(application.server)
        .get('/probe/failure')
        .set('x-api-key', API_KEY);

      // Act
      await call;

      // Assert
      expect(application.logs()).toContain('"err":{"name":"Error"');
    });

    it('records the type and the stack of an unexpected error', async () => {
      // Arrange
      const call = request(application.server)
        .get('/probe/failure')
        .set('x-api-key', API_KEY);

      // Act
      await call;

      // Assert
      expect(application.logs()).toContain('"msg":"Request failed"');
      expect(application.logs()).toContain('"name":"Error"');
      expect(application.logs()).toContain('probe.controller.ts');
    });
  });
});
