import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  startTestApplication,
  type TestApplication,
} from './support/application.js';
import { startTestDatabase, type TestDatabase } from './support/database.js';

describe('health', () => {
  let database: TestDatabase;
  let application: TestApplication;

  beforeAll(async () => {
    database = await startTestDatabase();
    application = await startTestApplication(
      database.url,
      undefined,
      // One request a minute, to show that the check is not limited.
      '1',
    );
  });

  afterAll(async () => {
    await application?.close();
  });

  it('reports success without an API key', async () => {
    // Arrange
    const call = request(application.server).get('/health');

    // Act
    const response = await call;

    // Assert
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });

  it('is not rate limited', async () => {
    // Arrange
    await request(application.server).get('/health');
    await request(application.server).get('/health');

    // Act
    const response = await request(application.server).get('/health');

    // Assert
    expect(response.status).toBe(200);
  });

  it('is documented as an operation without a key', async () => {
    // Arrange
    const path = '/docs-json';

    // Act
    const response = await request(application.server).get(path);

    // Assert
    expect(response.body).toMatchObject({
      paths: { '/health': { get: { security: [{}] } } },
    });
  });

  // Last in the file: the database stays stopped.
  it('reports that the database is unavailable', async () => {
    // Arrange
    await database.stop();

    // Act
    const response = await request(application.server).get('/health');

    // Assert
    expect(response.status).toBe(503);
    expect(response.body).toEqual({ message: 'Database unavailable' });
  });
});
