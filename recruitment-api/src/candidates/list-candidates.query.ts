import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsInt, Max, Min, ValidateIf } from 'class-validator';
import { MAX_ID } from './create-candidate.request.js';

export const DEFAULT_PAGE_SIZE = 20;
const MAX_PAGE_SIZE = 100;

const page = { message: 'page must be a positive integer' };
const limit = {
  message: `limit must be an integer from 1 to ${MAX_PAGE_SIZE}`,
};
const jobOfferId = { message: 'jobOfferId must be a job offer identifier' };

// Query values arrive as text. Only plain digits become a number, so that
// values such as "", "1e2" or "0x10" are rejected. A larger number is capped:
// no page or job offer reaches the cap, so the list is empty (FR-3.4).
function toInteger({ value }: { value: unknown }): unknown {
  return typeof value === 'string' && /^\d+$/.test(value)
    ? Math.min(Number(value), MAX_ID)
    : value;
}

export class ListCandidatesQuery {
  @ApiPropertyOptional({ type: 'integer', minimum: 1, default: 1 })
  @Transform(toInteger)
  @IsInt(page)
  @Min(1, page)
  page: number = 1;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    maximum: MAX_PAGE_SIZE,
    default: DEFAULT_PAGE_SIZE,
  })
  @Transform(toInteger)
  @IsInt(limit)
  @Min(1, limit)
  @Max(MAX_PAGE_SIZE, limit)
  limit: number = DEFAULT_PAGE_SIZE;

  @ApiPropertyOptional({
    type: 'integer',
    minimum: 1,
    description: 'Returns only the candidates of this job offer',
  })
  @Transform(toInteger)
  // Optional means absent: an empty value is rejected.
  @ValidateIf((_, value) => value !== undefined)
  @IsInt(jobOfferId)
  @Min(1, jobOfferId)
  jobOfferId?: number;
}
