import { describe, expect, it } from 'vitest';
import { createValidationPipe } from '../common/validation.js';
import { ListCandidatesQuery } from './list-candidates.query.js';

const parse = (query: object) =>
  createValidationPipe().transform(query, {
    type: 'query',
    metatype: ListCandidatesQuery,
  }) as Promise<ListCandidatesQuery>;

describe('ListCandidatesQuery', () => {
  it('uses the first page of 20 candidates by default', async () => {
    // Arrange
    const query = {};

    // Act
    const result = await parse(query);

    // Assert
    expect(result).toEqual({ page: 1, limit: 20 });
  });

  it('converts the parameters to numbers', async () => {
    // Arrange
    const query = { page: '3', limit: '100', jobOfferId: '6' };

    // Act
    const result = await parse(query);

    // Assert
    expect(result).toEqual({ page: 3, limit: 100, jobOfferId: 6 });
  });

  it.each(['page', 'jobOfferId'])(
    'caps a very large %s at the largest identifier',
    async (field) => {
      // Arrange
      const query = { [field]: '99999999999999999999' };

      // Act
      const result = await parse(query);

      // Assert
      expect(result).toMatchObject({ [field]: 2_147_483_647 });
    },
  );

  it.each([
    ['page', '0'],
    ['page', '-1'],
    ['page', '1.5'],
    ['page', '1e2'],
    ['page', ''],
    ['page', ' '],
    ['page', 'abc'],
    ['page', ['1', '2']],
    ['limit', '0'],
    ['limit', '101'],
    ['limit', '0x10'],
    ['limit', ''],
    ['jobOfferId', '0'],
    ['jobOfferId', ''],
    ['jobOfferId', 'abc'],
    ['jobOfferId', ['1', '6']],
  ])('rejects %s equal to %j', async (field, value) => {
    // Arrange
    const query = { [field]: value };

    // Act
    const result = parse(query);

    // Assert
    await expect(result).rejects.toMatchObject({ errors: [{ field }] });
  });
});
