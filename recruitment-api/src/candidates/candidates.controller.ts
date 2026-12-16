import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBody,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiInternalServerErrorResponse,
  ApiOkResponse,
  ApiOperation,
  ApiPayloadTooLargeResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnauthorizedResponse,
  ApiUnsupportedMediaTypeResponse,
} from '@nestjs/swagger';
import { BadRequestResponse, ErrorResponse } from '../common/error.response.js';
import {
  CandidateListResponse,
  CandidateResponse,
} from './candidate.response.js';
import { CandidatesService } from './candidates.service.js';
import { CreateCandidatePipe } from './create-candidate.pipe.js';
import { CreateCandidateRequest } from './create-candidate.request.js';
import { ListCandidatesQuery } from './list-candidates.query.js';

@ApiTags('candidates')
@ApiTooManyRequestsResponse({
  type: ErrorResponse,
  description: 'Request limit of the client address exceeded',
  example: { message: 'Too many requests' },
})
@Controller('candidates')
export class CandidatesController {
  constructor(private readonly candidates: CandidatesService) {}

  @Get()
  @ApiOperation({ summary: 'List candidates, newest first' })
  @ApiOkResponse({ type: CandidateListResponse })
  @ApiBadRequestResponse({
    type: BadRequestResponse,
    description: 'Invalid query parameter',
    example: {
      message: 'Validation failed',
      errors: [
        { field: 'limit', message: 'limit must be an integer from 1 to 100' },
      ],
    },
  })
  @ApiUnauthorizedResponse({
    type: ErrorResponse,
    description: 'Invalid or missing API key',
    example: { message: 'Invalid or missing API key' },
  })
  @ApiInternalServerErrorResponse({
    type: ErrorResponse,
    description: 'Unexpected error',
    example: { message: 'Internal server error' },
  })
  list(@Query() query: ListCandidatesQuery): Promise<CandidateListResponse> {
    return this.candidates.list(query);
  }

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
