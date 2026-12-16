import { ConflictException, Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { Prisma } from '../generated/prisma/client.js';
import { CandidateSynchronizer } from '../legacy-sync/candidate-synchronizer.js';
import {
  candidateRelations,
  toCandidateResponse,
  type CandidateResponse,
} from './candidate.response.js';
import type { CreateCandidateRequest } from './create-candidate.request.js';

// The only unique value of a new candidate that a client provides is the email.
const UNIQUE_VIOLATION = 'P2002';

@Injectable()
export class CandidatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly synchronizer: CandidateSynchronizer,
  ) {}

  async create(request: CreateCandidateRequest): Promise<CandidateResponse> {
    const candidate = await this.store(request);
    // The first attempt follows the commit and never changes the outcome of
    // the request (FR-1.5, FR-1.6).
    const legacySyncStatus = await this.synchronizer.synchronize(candidate);
    return { ...candidate, legacySyncStatus };
  }

  private async store(
    request: CreateCandidateRequest,
  ): Promise<CandidateResponse> {
    const { jobOfferIds, consentDate, status, ...fields } = request;

    try {
      // Nested writes run in one transaction (FR-1.2).
      const candidate = await this.prisma.candidate.create({
        data: {
          ...fields,
          consentDate: new Date(consentDate),
          status: status ?? undefined,
          jobOffers: {
            create: jobOfferIds.map((jobOfferId) => ({ jobOfferId })),
          },
          legacySync: { create: {} },
        },
        include: candidateRelations,
      });
      return toCandidateResponse(candidate);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === UNIQUE_VIOLATION
      ) {
        throw new ConflictException(
          'A candidate with this email already exists',
        );
      }
      throw error;
    }
  }

  async findMissingJobOfferIds(ids: number[]): Promise<number[]> {
    const offers = await this.prisma.jobOffer.findMany({
      where: { id: { in: ids } },
      select: { id: true },
    });
    const existing = new Set(offers.map(({ id }) => id));
    return ids.filter((id) => !existing.has(id));
  }
}
