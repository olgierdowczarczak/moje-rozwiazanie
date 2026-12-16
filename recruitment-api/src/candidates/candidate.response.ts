import { ApiProperty } from '@nestjs/swagger';
import type { Prisma } from '../generated/prisma/client.js';
import {
  CandidateStatus,
  LegacySyncStatus,
} from '../generated/prisma/enums.js';

// The relations that a candidate response needs.
export const candidateRelations = {
  jobOffers: {
    select: { jobOffer: { select: { id: true, title: true } } },
    orderBy: { jobOfferId: 'asc' },
  },
  legacySync: { select: { status: true } },
} satisfies Prisma.CandidateInclude;

type CandidateRecord = Prisma.CandidateGetPayload<{
  include: typeof candidateRelations;
}>;

export class JobOfferResponse {
  @ApiProperty({ type: 'integer', example: 1 })
  id: number;

  @ApiProperty({ example: 'Software Engineer' })
  title: string;
}

export class CandidateResponse {
  @ApiProperty({ type: 'integer', example: 1 })
  id: number;

  @ApiProperty({ example: 'Jan' })
  firstName: string;

  @ApiProperty({ example: 'Kowalski' })
  lastName: string;

  @ApiProperty({ example: 'jan.kowalski@example.com' })
  email: string;

  @ApiProperty({ example: '+48 123 456 789' })
  phone: string;

  @ApiProperty({ example: '2026-12-15', format: 'date' })
  consentDate: string;

  @ApiProperty({ example: 5, type: 'integer', nullable: true })
  yearsOfExperience: number | null;

  @ApiProperty({
    example: 'Available from February',
    type: String,
    nullable: true,
  })
  recruiterNotes: string | null;

  @ApiProperty({ enum: CandidateStatus, example: CandidateStatus.new })
  status: CandidateStatus;

  @ApiProperty({ type: [JobOfferResponse] })
  jobOffers: JobOfferResponse[];

  @ApiProperty({ enum: LegacySyncStatus, example: LegacySyncStatus.pending })
  legacySyncStatus: LegacySyncStatus;

  @ApiProperty({ example: '2026-12-16T10:00:00.000Z', format: 'date-time' })
  createdAt: string;
}

export class PaginationResponse {
  @ApiProperty({ type: 'integer', example: 1 })
  page: number;

  @ApiProperty({ type: 'integer', example: 20 })
  limit: number;

  @ApiProperty({ type: 'integer', example: 1000 })
  total: number;

  @ApiProperty({ type: 'integer', example: 50 })
  totalPages: number;
}

export class CandidateListResponse {
  @ApiProperty({ type: [CandidateResponse] })
  data: CandidateResponse[];

  @ApiProperty({ type: PaginationResponse })
  pagination: PaginationResponse;
}

export function toCandidateResponse(
  candidate: CandidateRecord,
): CandidateResponse {
  const { consentDate, createdAt, jobOffers, legacySync, ...fields } =
    candidate;
  return {
    ...fields,
    consentDate: consentDate.toISOString().slice(0, 10),
    jobOffers: jobOffers.map(({ jobOffer }) => jobOffer),
    // The row is created in the same transaction as the candidate.
    legacySyncStatus: legacySync!.status,
    createdAt: createdAt.toISOString(),
  };
}
