import {
  BadRequestException,
  Injectable,
  type PipeTransform,
} from '@nestjs/common';
import {
  createValidationPipe,
  ValidationFailedException,
  type FieldError,
} from '../common/validation.js';
import { CandidatesService } from './candidates.service.js';
import { CreateCandidateRequest } from './create-candidate.request.js';

// A valid request nests two levels: the object and the list of job offers.
const MAX_DEPTH = 10;

// Walks level by level: the transformation is recursive and overflows the stack
// on a deeply nested value.
function isTooDeep(value: unknown): boolean {
  let level: unknown[] = [value];
  for (let depth = 0; depth <= MAX_DEPTH; depth += 1) {
    level = level.flatMap((item): unknown[] =>
      typeof item === 'object' && item !== null ? Object.values(item) : [],
    );
    if (level.length === 0) {
      return false;
    }
  }
  return true;
}

// Validates the request data and the job offers, so that one response lists
// all errors (FR-1.1).
@Injectable()
export class CreateCandidatePipe implements PipeTransform {
  private readonly validation = createValidationPipe();

  constructor(private readonly candidates: CandidatesService) {}

  async transform(body: unknown): Promise<CreateCandidateRequest> {
    // A list or a missing body is reported as an object without fields.
    const data =
      typeof body === 'object' && body !== null && !Array.isArray(body)
        ? (body as Record<string, unknown>)
        : {};
    if (isTooDeep(data)) {
      throw new BadRequestException('Request body is nested too deeply');
    }
    let request: CreateCandidateRequest | undefined;
    const errors: FieldError[] = [];

    try {
      request = (await this.validation.transform(data, {
        type: 'body',
        metatype: CreateCandidateRequest,
      })) as CreateCandidateRequest;
    } catch (error) {
      if (!(error instanceof ValidationFailedException)) {
        throw error;
      }
      errors.push(...error.errors);
    }

    // Without an error of its own the list holds valid identifiers.
    if (!errors.some(({ field }) => field === 'jobOfferIds')) {
      const ids = [...new Set(data.jobOfferIds as number[])];
      const missing = await this.candidates.findMissingJobOfferIds(ids);
      if (missing.length > 0) {
        errors.push({
          field: 'jobOfferIds',
          message: `Job offers do not exist: ${missing.join(', ')}`,
        });
      }
    }

    if (errors.length > 0) {
      throw new ValidationFailedException(errors);
    }
    return request!;
  }
}
