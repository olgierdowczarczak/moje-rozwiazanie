import { describe, expect, it } from 'vitest';
import { isConsentDate } from './consent-date.js';

describe('isConsentDate', () => {
  it.each(['2026-12-16', '2001-01-01', '2024-02-29'])('accepts %s', (value) => {
    // Arrange
    const now = new Date('2026-12-16T12:00:00Z');

    // Act
    const result = isConsentDate(value, now);

    // Assert
    expect(result).toBe(true);
  });

  it.each([
    '2026-12-17',
    '2026-02-29',
    '2026-02-30',
    '2026-13-01',
    '2026-00-10',
    '0000-01-01',
    '2026-12-1',
    '2026-12-15T10:00:00Z',
    ' 2026-12-15',
    '',
    20261215,
    null,
  ])('rejects %j', (value) => {
    // Arrange
    const now = new Date('2026-12-16T12:00:00Z');

    // Act
    const result = isConsentDate(value, now);

    // Assert
    expect(result).toBe(false);
  });

  // Warsaw is one hour ahead of UTC in winter and two in summer.
  it.each([
    { now: '2026-12-16T23:30:00Z', value: '2026-12-17', expected: true },
    { now: '2026-12-16T22:30:00Z', value: '2026-12-17', expected: false },
    { now: '2026-06-30T22:30:00Z', value: '2026-07-01', expected: true },
  ])('returns $expected for $value at $now', ({ now, value, expected }) => {
    // Arrange
    const moment = new Date(now);

    // Act
    const result = isConsentDate(value, moment);

    // Assert
    expect(result).toBe(expected);
  });
});
