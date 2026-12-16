import { describe, expect, it } from 'vitest';
import { validateEnvironment } from './environment.js';

const validVariables = {
  DATABASE_URL: 'postgresql://user:secret@localhost:5432/recruitment',
  API_KEY: 'new-api-key',
  LEGACY_API_URL: 'http://localhost:4040',
  LEGACY_API_KEY: 'legacy-api-key',
};

const requiredNames = Object.keys(validVariables);

describe('validateEnvironment', () => {
  it('applies default values when optional variables are absent', () => {
    // Arrange
    const variables = { ...validVariables };

    // Act
    const environment = validateEnvironment(variables);

    // Assert
    expect(environment).toMatchObject({
      PORT: 3000,
      RATE_LIMIT_PER_MINUTE: 100,
      LEGACY_RETRY_FAILED_CRON: '0 * * * *',
    });
  });

  it('drops variables that are not declared', () => {
    // Arrange
    const variables = { ...validVariables, UNRELATED: 'value' };

    // Act
    const environment = validateEnvironment(variables);

    // Assert
    expect(environment).not.toHaveProperty('UNRELATED');
  });

  it.each(requiredNames)('requires %s when it is absent', (name) => {
    // Arrange
    const variables = { ...validVariables, [name]: undefined };

    // Act
    const act = () => validateEnvironment(variables);

    // Assert
    expect(act).toThrow(`${name} is required`);
  });

  it.each(requiredNames)('requires %s when it is blank', (name) => {
    // Arrange
    const variables = { ...validVariables, [name]: '   ' };

    // Act
    const act = () => validateEnvironment(variables);

    // Assert
    expect(act).toThrow(`${name} is required`);
  });

  it('names every missing variable at once', () => {
    // Arrange
    const variables = {};

    // Act
    const act = () => validateEnvironment(variables);

    // Assert
    expect(act).toThrow(
      new RegExp(requiredNames.map((name) => `(?=.*${name})`).join('')),
    );
  });

  it.each(['1', '65535'])('accepts PORT %s as a number', (port) => {
    // Arrange
    const variables = { ...validVariables, PORT: port };

    // Act
    const environment = validateEnvironment(variables);

    // Assert
    expect(environment.PORT).toBe(Number(port));
  });

  it.each(['0', '65536', '-1', '3000.5', 'abc'])('rejects PORT %s', (port) => {
    // Arrange
    const variables = { ...validVariables, PORT: port };

    // Act
    const act = () => validateEnvironment(variables);

    // Assert
    expect(act).toThrow('PORT must be an integer from 1 to 65535');
  });

  it('accepts RATE_LIMIT_PER_MINUTE as a number', () => {
    // Arrange
    const variables = { ...validVariables, RATE_LIMIT_PER_MINUTE: '1' };

    // Act
    const environment = validateEnvironment(variables);

    // Assert
    expect(environment.RATE_LIMIT_PER_MINUTE).toBe(1);
  });

  it.each(['0', '-1', '1.5', 'abc', ''])(
    'rejects RATE_LIMIT_PER_MINUTE "%s"',
    (limit) => {
      // Arrange
      const variables = { ...validVariables, RATE_LIMIT_PER_MINUTE: limit };

      // Act
      const act = () => validateEnvironment(variables);

      // Assert
      expect(act).toThrow('RATE_LIMIT_PER_MINUTE');
    },
  );

  it.each([
    ['DATABASE_URL', 'localhost:5432'],
    ['DATABASE_URL', 'mysql://localhost/recruitment'],
    ['LEGACY_API_URL', 'localhost:4040'],
    ['LEGACY_API_URL', 'ftp://localhost'],
    ['LEGACY_API_URL', 'not a url'],
    ['API_KEY', 'key with spaces'],
    ['API_KEY', 'klucz-ąę'],
    ['LEGACY_API_KEY', ' padded-key '],
    ['LEGACY_RETRY_FAILED_CRON', 'every hour'],
    ['LEGACY_RETRY_FAILED_CRON', '61 * * * *'],
  ])('rejects invalid %s "%s"', (name, value) => {
    // Arrange
    const variables = { ...validVariables, [name]: value };

    // Act
    const act = () => validateEnvironment(variables);

    // Assert
    expect(act).toThrow(name);
  });

  it('accepts a Docker Compose host name in LEGACY_API_URL', () => {
    // Arrange
    const variables = {
      ...validVariables,
      LEGACY_API_URL: 'http://legacy-api:4040',
    };

    // Act
    const environment = validateEnvironment(variables);

    // Assert
    expect(environment.LEGACY_API_URL).toBe('http://legacy-api:4040');
  });

  it('rejects identical keys for both APIs', () => {
    // Arrange
    const variables = {
      ...validVariables,
      API_KEY: validVariables.LEGACY_API_KEY,
    };

    // Act
    const act = () => validateEnvironment(variables);

    // Assert
    expect(act).toThrow('API_KEY must differ from LEGACY_API_KEY');
  });

  it('does not include values in the error message', () => {
    // Arrange
    const variables = {
      ...validVariables,
      DATABASE_URL: 'mysql://user:top-secret@localhost/recruitment',
    };

    // Act
    const act = () => validateEnvironment(variables);

    // Assert
    expect(act).toThrow(
      expect.objectContaining({
        message: expect.not.stringContaining('top-secret') as string,
      }),
    );
  });
});
