import { describe, expect, it } from 'vitest';
import { describeError } from './error-description.js';

describe('describeError', () => {
  it('keeps the name, the code and the stack frames', () => {
    // Arrange
    const error = Object.assign(new TypeError('failed'), { code: 'P2002' });

    // Act
    const description = describeError(error);

    // Assert
    expect(description).toMatchObject({ name: 'TypeError', code: 'P2002' });
    expect(description.stack[0]).toMatch(/^at /);
  });

  it('omits every line of the message', () => {
    // Arrange
    const error = new Error('jan@example.com\nnotes: confidential');

    // Act
    const description = describeError(error);

    // Assert
    expect(JSON.stringify(description)).not.toMatch(/jan@|confidential/);
  });

  it('omits a message line that looks like a stack frame', () => {
    // Arrange
    const error = new Error('bad value\n    at jan@example.com');

    // Act
    const description = describeError(error);

    // Assert
    expect(JSON.stringify(description)).not.toContain('jan@');
    expect(description.stack[0]).toMatch(/^at /);
  });

  it.each(['jan@example.com', { email: 'jan@example.com' }, null, undefined])(
    'omits the content of the thrown value %o',
    (value) => {
      // Arrange
      const thrown: unknown = value;

      // Act
      const description = describeError(thrown);

      // Assert
      expect(description).toEqual({ name: typeof value, stack: [] });
    },
  );
});
