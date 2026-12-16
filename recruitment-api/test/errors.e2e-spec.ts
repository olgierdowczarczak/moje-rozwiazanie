import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  API_KEY,
  startTestApplication,
  type TestApplication,
} from './support/application.js';

describe('error responses', () => {
  let application: TestApplication;

  const post = () =>
    request(application.server).post('/probe').set('x-api-key', API_KEY);
  const get = (path: string) =>
    request(application.server).get(path).set('x-api-key', API_KEY);

  beforeAll(async () => {
    application = await startTestApplication();
  });

  afterAll(async () => {
    await application?.close();
  });

  it('lists every invalid field at once', async () => {
    // Arrange
    const data = { lastName: '', email: 'not-an-email' };

    // Act
    const response = await post().send(data);

    // Assert
    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      message: 'Validation failed',
      errors: [
        { field: 'lastName', message: 'lastName should not be empty' },
        { field: 'email', message: 'email must be an email' },
      ],
    });
  });

  it('drops fields that are not declared', async () => {
    // Arrange
    const data = { lastName: 'Nowak', email: 'a@example.com', id: 7 };

    // Act
    const response = await post().send(data);

    // Assert
    expect(response.body).toEqual({
      received: { lastName: 'Nowak', email: 'a@example.com' },
    });
  });

  it.each(['{"lastName":', 'plain text', '"a string"'])(
    'reports the body %s as invalid JSON',
    async (body) => {
      // Arrange
      const call = post().set('content-type', 'application/json');

      // Act
      const response = await call.send(body);

      // Assert
      expect(response.status).toBe(400);
      expect(response.body).toEqual({ message: 'Invalid JSON' });
    },
  );

  it('uses the common format for a body that is too large', async () => {
    // Arrange
    const data = { lastName: 'a'.repeat(200_000) };

    // Act
    const response = await post().send(data);

    // Assert
    expect(response.status).toBe(413);
    expect(response.body).toEqual({ message: 'request entity too large' });
  });

  it('returns the message of a conflict', async () => {
    // Arrange
    const call = get('/probe/conflict');

    // Act
    const response = await call;

    // Assert
    expect(response.status).toBe(409);
    expect(response.body).toEqual({ message: 'Resource already exists' });
  });

  it('hides the details of an unexpected error', async () => {
    // Arrange
    const call = get('/probe/failure');

    // Act
    const response = await call;

    // Assert
    expect(response.status).toBe(500);
    expect(response.body).toEqual({ message: 'Internal server error' });
  });

  it('uses the common format for an unknown route', async () => {
    // Arrange
    const call = get('/unknown');

    // Act
    const response = await call;

    // Assert
    expect(response.status).toBe(404);
    expect(response.body).toEqual({ message: 'Cannot GET /unknown' });
  });
});
