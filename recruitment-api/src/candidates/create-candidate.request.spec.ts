import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import {
  createValidationPipe,
  ValidationFailedException,
} from '../common/validation.js';
import { CreateCandidateRequest } from './create-candidate.request.js';

const valid = {
  firstName: 'Jan',
  lastName: 'Kowalski',
  email: 'jan.kowalski@example.com',
  phone: '+48 123 456 789',
  consentDate: '2026-01-15',
  jobOfferIds: [1],
};

function validate(body: unknown): Promise<CreateCandidateRequest> {
  return createValidationPipe().transform(body, {
    type: 'body',
    metatype: CreateCandidateRequest,
  }) as Promise<CreateCandidateRequest>;
}

async function invalidFields(body: unknown): Promise<string[]> {
  const error: unknown = await validate(body).catch((e: unknown) => e);
  return (error as ValidationFailedException).errors.map((e) => e.field).sort();
}

describe('CreateCandidateRequest', () => {
  it('reports all missing required fields at once', async () => {
    // Arrange
    const body = {};

    // Act
    const fields = await invalidFields(body);

    // Assert
    expect(fields).toEqual([
      'consentDate',
      'email',
      'firstName',
      'jobOfferIds',
      'lastName',
      'phone',
    ]);
  });

  it('trims text fields and lowercases the email', async () => {
    // Arrange
    const body = {
      ...valid,
      firstName: '  Zoë ',
      lastName: '\tŁącki\n',
      email: ' Jan.Kowalski@Example.COM ',
      phone: ' 123 456 789 ',
    };

    // Act
    const request = await validate(body);

    // Assert
    expect(request).toMatchObject({
      firstName: 'Zoë',
      lastName: 'Łącki',
      email: 'jan.kowalski@example.com',
      phone: '123 456 789',
    });
  });

  it('removes repeated job offer identifiers', async () => {
    // Arrange
    const body = { ...valid, jobOfferIds: [6, 1, 6, 1] };

    // Act
    const request = await validate(body);

    // Assert
    expect(request.jobOfferIds).toEqual([6, 1]);
  });

  it('drops unknown fields', async () => {
    // Arrange
    const body = { ...valid, id: 99, createdAt: '2000-01-01' };

    // Act
    const request = await validate(body);

    // Assert
    expect(request).not.toHaveProperty('id');
    expect(request).not.toHaveProperty('createdAt');
  });

  it.each([
    { field: 'firstName', value: 'a'.repeat(100) },
    { field: 'recruiterNotes', value: 'paired surrogates \u{1F600}' },
    { field: 'lastName', value: 'a' },
    { field: 'phone', value: '1234567' },
    { field: 'phone', value: '+(12) 345-678-901-234-5' },
    { field: 'yearsOfExperience', value: 0 },
    { field: 'yearsOfExperience', value: 60 },
    { field: 'yearsOfExperience', value: null },
    { field: 'recruiterNotes', value: 'a'.repeat(5000) },
    { field: 'recruiterNotes', value: '' },
    { field: 'recruiterNotes', value: null },
    { field: 'status', value: 'in_progress' },
    { field: 'status', value: null },
  ])('accepts $field equal to $value', async ({ field, value }) => {
    // Arrange
    const body = { ...valid, [field]: value };

    // Act
    const result = validate(body);

    // Assert
    await expect(result).resolves.toBeInstanceOf(CreateCandidateRequest);
  });

  it.each([
    { field: 'firstName', value: '   ' },
    { field: 'firstName', value: null },
    { field: 'firstName', value: 5 },
    { field: 'firstName', value: 'a'.repeat(101) },
    { field: 'firstName', value: 'Ja\u0000n' },
    { field: 'lastName', value: '' },
    { field: 'lastName', value: ['Kowalski'] },
    { field: 'email', value: 'jan.kowalski' },
    { field: 'email', value: 'jan@localhost' },
    { field: 'email', value: 'jan kowalski@example.com' },
    { field: 'email', value: `${'a'.repeat(65)}@example.com` },
    { field: 'phone', value: '123456' },
    { field: 'phone', value: '1234567890123456' },
    { field: 'phone', value: '123456789a' },
    { field: 'phone', value: '+ - ( )' },
    { field: 'phone', value: 123456789 },
    { field: 'consentDate', value: '2999-01-01' },
    { field: 'jobOfferIds', value: [] },
    { field: 'jobOfferIds', value: 1 },
    { field: 'jobOfferIds', value: ['1'] },
    { field: 'jobOfferIds', value: [0] },
    { field: 'jobOfferIds', value: [1.5] },
    { field: 'jobOfferIds', value: [null] },
    { field: 'jobOfferIds', value: [2_147_483_648] },
    { field: 'yearsOfExperience', value: -1 },
    { field: 'yearsOfExperience', value: 61 },
    { field: 'yearsOfExperience', value: 1.5 },
    { field: 'yearsOfExperience', value: '5' },
    { field: 'recruiterNotes', value: 'a'.repeat(5001) },
    { field: 'recruiterNotes', value: 'a\u0000' },
    { field: 'recruiterNotes', value: 7 },
    { field: 'status', value: 'hired' },
    { field: 'status', value: '' },
    // Lone surrogates: not valid Unicode text.
    { field: 'firstName', value: 'Jan\ud800' },
    { field: 'lastName', value: '\udc00' },
    { field: 'email', value: 'a\ud800@example.com' },
    { field: 'recruiterNotes', value: 'note \ud800' },
  ])('rejects $field equal to $value', async ({ field, value }) => {
    // Arrange
    const body = { ...valid, [field]: value };

    // Act
    const fields = await invalidFields(body);

    // Assert
    expect(fields).toEqual([field]);
  });
});
