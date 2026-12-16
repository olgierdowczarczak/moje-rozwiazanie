import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  API_KEY,
  startTestApplication,
  type TestApplication,
} from './support/application.js';

const LIMIT = 3;

describe('rate limit', () => {
  let application: TestApplication;

  const call = (key = API_KEY) =>
    request(application.server).get('/probe/conflict').set('x-api-key', key);

  async function useUpLimit(send = () => call()): Promise<void> {
    await send();
    await send();
    await send();
  }

  // A new application starts with empty counters.
  beforeEach(async () => {
    application = await startTestApplication(
      undefined,
      undefined,
      String(LIMIT),
    );
  });

  afterEach(async () => {
    vi.useRealTimers();
    await application?.close();
  });

  it('serves the last request within the limit', async () => {
    // Arrange
    await call();
    await call();

    // Act
    const response = await call();

    // Assert
    expect(response.status).toBe(409);
    expect(response.headers['x-ratelimit-remaining']).toBe('0');
  });

  it('rejects a request over the limit in the common error format', async () => {
    // Arrange
    await useUpLimit();

    // Act
    const response = await call();

    // Assert
    expect(response.status).toBe(429);
    expect(response.body).toEqual({ message: 'Too many requests' });
    expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts the requests of all routes together', async () => {
    // Arrange
    await useUpLimit();

    // Act
    const response = await request(application.server)
      .post('/probe')
      .set('x-api-key', API_KEY)
      .send({});

    // Assert
    expect(response.status).toBe(429);
  });

  it('counts requests with a wrong key', async () => {
    // Arrange
    await useUpLimit(() => call('wrong-key'));

    // Act
    const response = await call('wrong-key');

    // Assert
    expect(response.status).toBe(429);
  });

  it('ignores a client address given in a header', async () => {
    // Arrange
    await useUpLimit();

    // Act
    const response = await call().set('x-forwarded-for', '203.0.113.7');

    // Assert
    expect(response.status).toBe(429);
  });

  it('serves exactly the limit of parallel requests', async () => {
    // Arrange
    const calls = Array.from({ length: LIMIT + 2 }, () => call());

    // Act
    const responses = await Promise.all(calls);

    // Assert
    expect(responses.map(({ status }) => status).sort()).toEqual([
      409, 409, 409, 429, 429,
    ]);
  });

  it('serves requests again after one minute', async () => {
    // Arrange
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
    await useUpLimit();
    await call();
    await vi.advanceTimersByTimeAsync(61_000);

    // Act
    const response = await call();

    // Assert
    expect(response.status).toBe(409);
  });

  it('does not limit the documentation', async () => {
    // Arrange
    await useUpLimit();

    // Act
    const response = await request(application.server).get('/docs-json');

    // Assert
    expect(response.status).toBe(200);
  });

  it('records a rejected request without the key', async () => {
    // Arrange
    await useUpLimit();
    application.clearLogs();

    // Act
    await call();

    // Assert
    expect(application.logs()).toContain('"statusCode":429');
    expect(application.logs()).not.toContain(API_KEY);
  });
});
