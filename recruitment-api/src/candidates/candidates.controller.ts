import { Body, Controller, Post } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiInternalServerErrorResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import { BadRequestResponse, ErrorResponse } from '../common/error.response.js';
import { CandidateResponse } from './candidate.response.js';
import { CandidatesService } from './candidates.service.js';
import { CreateCandidatePipe } from './create-candidate.pipe.js';
import { CreateCandidateRequest } from './create-candidate.request.js';

@ApiTags('candidates')
@Controller('candidates')
export class CandidatesController {
  constructor(private readonly candidates: CandidatesService) {}

  @Post()
  @ApiOperation({ summary: 'Add a candidate with at least one job offer' })
  @ApiBody({ type: CreateCandidateRequest })
  @ApiCreatedResponse({ type: CandidateResponse })
  @ApiBadRequestResponse({
    type: BadRequestResponse,
    description: 'Invalid data, unknown job offer or unreadable body',
  })
  @ApiUnauthorizedResponse({
    type: ErrorResponse,
    description: 'Invalid or missing API key',
    example: { message: 'Invalid or missing API key' },
  })
  @ApiConflictResponse({
    type: ErrorResponse,
    description: 'A candidate with this email already exists',
    example: { message: 'A candidate with this email already exists' },
  })
  @ApiPayloadTooLargeResponse({
    type: ErrorResponse,
    description: 'The request body is too large',
    example: { message: 'request entity too large' },
  })
  @ApiUnsupportedMediaTypeResponse({
    type: ErrorResponse,
    description: 'Unsupported character set or content encoding',
    example: { message: 'unsupported charset "LATIN1"' },
  })
  @ApiInternalServerErrorResponse({
    type: ErrorResponse,
    description: 'Unexpected error',
    example: { message: 'Internal server error' },
  })
  // The declared type keeps the global validation pipe out: this pipe also
  // checks the job offers.
  create(@Body(CreateCandidatePipe) body: object): Promise<CandidateResponse> {
    return this.candidates.create(body as CreateCandidateRequest);
  }
}
