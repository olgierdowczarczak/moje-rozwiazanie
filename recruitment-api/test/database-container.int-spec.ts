import {
  PostgreSqlContainer,
  StartedPostgreSqlContainer,
} from '@testcontainers/postgresql';
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

describe('integration test environment', () => {
  let container: StartedPostgreSqlContainer;
  let client: Client;

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:18-alpine').start();
    client = new Client({ connectionString: container.getConnectionUri() });
    await client.connect();
  });

  afterAll(async () => {
    await client?.end();
    await container?.stop();
  });

  it('provides a PostgreSQL 18 database', async () => {
    // Arrange
    const query = 'SHOW server_version';

    // Act
    const result = await client.query<{ server_version: string }>(query);

    // Assert
    expect(result.rows[0].server_version).toMatch(/^18\./);
  });
});
