import { execSync } from 'node:child_process';
import { resolve } from 'node:path';
import { PrismaPg } from '@prisma/adapter-pg';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { PrismaClient } from '../../src/generated/prisma/client.js';

const projectRoot = resolve(import.meta.dirname, '..', '..');

export interface TestDatabase {
  url: string;
  client: PrismaClient;
  migrate(): void;
  /** Removes candidates and their related rows. Seed data stays. */
  reset(): Promise<void>;
  stop(): Promise<void>;
}

export function runPrisma(command: string, url: string): void {
  execSync(`npx prisma ${command}`, {
    cwd: projectRoot,
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}

export async function startTestDatabase(): Promise<TestDatabase> {
  const container = await new PostgreSqlContainer('postgres:18-alpine').start();
  const url = container.getConnectionUri();
  const migrate = () => runPrisma('migrate deploy', url);
  migrate();
  const client = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url }),
  });

  return {
    url,
    client,
    migrate,
    async reset() {
      await client.$executeRaw`TRUNCATE "Candidate" RESTART IDENTITY CASCADE`;
    },
    async stop() {
      await client.$disconnect();
      await container.stop();
    },
  };
}
