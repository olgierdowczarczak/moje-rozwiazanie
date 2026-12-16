import { execSync, spawn, type ChildProcess } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

const projectRoot = resolve(import.meta.dirname, '..');
const entryPoint = join(projectRoot, 'dist', 'main.js');

const validVariables = {
  DATABASE_URL: 'postgresql://user:secret@localhost:5432/recruitment',
  API_KEY: 'new-api-key',
  LEGACY_API_URL: 'http://localhost:4040',
  LEGACY_API_KEY: 'legacy-api-key',
};

async function findFreePort(): Promise<number> {
  const server = createServer().listen(0);
  await once(server, 'listening');
  const { port } = server.address() as AddressInfo;
  server.close();
  return port;
}

describe('application startup', () => {
  // An empty working directory keeps a local .env file out of the test.
  let workingDirectory: string;
  let application: ChildProcess | undefined;

  function startApplication(variables: Record<string, string>) {
    const child = spawn(process.execPath, [entryPoint], {
      cwd: workingDirectory,
      env: variables,
    });
    let output = '';
    const collect = (chunk: Buffer) => (output += chunk.toString());
    child.stdout.on('data', collect);
    child.stderr.on('data', collect);
    application = child;
    return { child, output: () => output };
  }

  beforeAll(async () => {
    execSync('npm run build', { cwd: projectRoot, stdio: 'pipe' });
    workingDirectory = await mkdtemp(join(tmpdir(), 'recruitment-api-'));
  });

  afterEach(() => {
    application?.kill();
  });

  afterAll(async () => {
    await rm(workingDirectory, { recursive: true, force: true });
  });

  it('listens on the configured port when the configuration is valid', async () => {
    // Arrange
    const port = await findFreePort();
    const { output } = startApplication({
      ...validVariables,
      PORT: String(port),
    });
    await expect
      .poll(output, { timeout: 15_000 })
      .toContain('Nest application successfully started');

    // Act
    const response = await fetch(`http://127.0.0.1:${port}/`);

    // Assert
    expect(response.status).toBe(404);
  });

  it('serves the documentation from the built application', async () => {
    // Arrange
    const port = await findFreePort();
    const { output } = startApplication({
      ...validVariables,
      PORT: String(port),
    });
    await expect
      .poll(output, { timeout: 15_000 })
      .toContain('Nest application successfully started');

    // Act
    const response = await fetch(`http://127.0.0.1:${port}/docs`);

    // Assert
    expect(response.status).toBe(200);
  });

  it.each(Object.keys(validVariables))(
    'exits with an error naming %s when it is missing',
    async (name) => {
      // Arrange
      const variables: Record<string, string> = { ...validVariables };
      delete variables[name];

      // Act
      const { child, output } = startApplication(variables);
      const [exitCode] = (await once(child, 'close')) as [number | null];

      // Assert
      expect(exitCode).toBe(1);
      expect(output()).toContain(`${name} is required`);
    },
  );
});
