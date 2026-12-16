import { ValidateBy, type ValidationOptions } from 'class-validator';

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// The en-CA locale formats a date as YYYY-MM-DD.
const warsawDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Europe/Warsaw',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// An existing calendar date that is not later than today in Warsaw.
export function isConsentDate(value: unknown, now = new Date()): boolean {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) {
    return false;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(date.getTime()) &&
    // An overflow such as 30 February moves to the next month.
    date.toISOString().startsWith(value) &&
    // PostgreSQL has no year zero.
    !value.startsWith('0000') &&
    value <= warsawDate.format(now)
  );
}

export function IsConsentDate(options: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    { name: 'isConsentDate', validator: { validate: (v) => isConsentDate(v) } },
    options,
  );
}
