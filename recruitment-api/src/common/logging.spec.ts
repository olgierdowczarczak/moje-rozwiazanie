import { pino, type Logger } from 'pino';
import { describe, expect, it } from 'vitest';
import { loggerOptions } from './logging.js';

function createLogger() {
  let lines = '';
  const logger = pino(loggerOptions, {
    write: (line: string) => (lines += line),
  });
  return { logger, lines: () => lines };
}

const error = new Error('jan@example.com');

describe('logger options', () => {
  it.each([
    { name: 'the error alone', log: (logger: Logger) => logger.error(error) },
    {
      name: 'the error under err',
      log: (logger: Logger) => logger.error({ err: error }),
    },
    {
      name: 'the message as text',
      log: (logger: Logger) => logger.error({ err: error }, error.message),
    },
    {
      name: 'the stack as text',
      log: (logger: Logger) => logger.error({ err: error }, error.stack),
    },
  ])('omit the error message when logging $name', ({ log }) => {
    // Arrange
    const { logger, lines } = createLogger();

    // Act
    log(logger);

    // Assert
    expect(lines()).toContain('"msg":"Error logged"');
    expect(lines()).not.toContain('jan@');
  });

  it('keep a message given next to the error', () => {
    // Arrange
    const { logger, lines } = createLogger();

    // Act
    logger.error({ err: error, msg: 'Job was interrupted' });

    // Assert
    expect(lines().match(/"msg":"[^"]*"/g)).toEqual([
      '"msg":"Job was interrupted"',
    ]);
  });

  it('omit a message next to the error that repeats it', () => {
    // Arrange
    const { logger, lines } = createLogger();

    // Act
    logger.error({ err: error, msg: `Failed: ${error.message}` });

    // Assert
    expect(lines()).not.toContain('jan@');
  });

  it('keep a text that does not repeat the error message', () => {
    // Arrange
    const { logger, lines } = createLogger();

    // Act
    logger.error({ err: error }, 'request errored');

    // Assert
    expect(lines()).toContain('"msg":"request errored"');
  });
});
