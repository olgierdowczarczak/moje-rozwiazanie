import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayNotEmpty,
  IsArray,
  isEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateBy,
  type ValidationOptions,
} from 'class-validator';
import { CandidateStatus } from '../generated/prisma/enums.js';
import { IsConsentDate } from './consent-date.js';

// The largest value of a PostgreSQL integer column.
export const MAX_ID = 2_147_483_647;

// Each field has one message, whichever of its rules fails.
const firstName = {
  message: 'firstName must be a text of 1 to 100 characters',
};
const lastName = { message: 'lastName must be a text of 1 to 100 characters' };
const email = { message: 'Invalid email format' };
const phone = {
  message:
    'phone must contain 7 to 15 digits; spaces, +, - and brackets are allowed',
};
const consentDate = {
  message: 'consentDate must be a date (YYYY-MM-DD) that is not in the future',
};
const jobOfferIds = {
  message: 'jobOfferIds must be a non-empty list of job offer identifiers',
};
const jobOfferId = { ...jobOfferIds, each: true };
const yearsOfExperience = {
  message: 'yearsOfExperience must be an integer from 0 to 60',
};
const recruiterNotes = {
  message: 'recruiterNotes must be a text of at most 5000 characters',
};
const status = {
  message: `status must be one of: ${Object.values(CandidateStatus).join(', ')}`,
};

function trim({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

function trimAndLowercase({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim().toLowerCase() : value;
}

function unique({ value }: { value: unknown }): unknown {
  return Array.isArray(value) ? [...new Set<unknown>(value)] : value;
}

// PostgreSQL text cannot hold the NUL character, and a lone surrogate is not
// valid Unicode.
function isStorableText(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    !value.includes('\u0000') &&
    !/\p{Surrogate}/u.test(value)
  );
}

function IsStorableText(options: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    { name: 'isStorableText', validator: { validate: isStorableText } },
    options,
  );
}

// The email check throws on a lone surrogate, so the text is checked first.
function IsStorableEmail(options: ValidationOptions): PropertyDecorator {
  return ValidateBy(
    {
      name: 'isStorableEmail',
      validator: {
        validate: (value) => isStorableText(value) && isEmail(value),
      },
    },
    options,
  );
}

export class CreateCandidateRequest {
  @ApiProperty({ example: 'Jan', minLength: 1, maxLength: 100 })
  @Transform(trim)
  @IsString(firstName)
  @MinLength(1, firstName)
  @MaxLength(100, firstName)
  @IsStorableText(firstName)
  firstName: string;

  @ApiProperty({ example: 'Kowalski', minLength: 1, maxLength: 100 })
  @Transform(trim)
  @IsString(lastName)
  @MinLength(1, lastName)
  @MaxLength(100, lastName)
  @IsStorableText(lastName)
  lastName: string;

  @ApiProperty({ example: 'jan.kowalski@example.com', format: 'email' })
  @Transform(trimAndLowercase)
  @IsStorableEmail(email)
  email: string;

  @ApiProperty({ example: '+48 123 456 789' })
  @Transform(trim)
  // Allowed characters only, with 7 to 15 digits among them.
  @Matches(/^(?=(?:[+() -]*\d){7,15}[+() -]*$)[\d+() -]+$/, phone)
  phone: string;

  @ApiProperty({ example: '2026-12-15', format: 'date' })
  @IsConsentDate(consentDate)
  consentDate: string;

  @ApiProperty({
    example: [1, 6],
    type: 'array',
    items: { type: 'integer', minimum: 1, maximum: MAX_ID },
    minItems: 1,
  })
  @Transform(unique)
  @IsArray(jobOfferIds)
  @ArrayNotEmpty(jobOfferIds)
  @IsInt(jobOfferId)
  @Min(1, jobOfferId)
  @Max(MAX_ID, jobOfferId)
  jobOfferIds: number[];

  @ApiPropertyOptional({
    example: 5,
    type: 'integer',
    nullable: true,
    minimum: 0,
    maximum: 60,
  })
  @IsOptional()
  @IsInt(yearsOfExperience)
  @Min(0, yearsOfExperience)
  @Max(60, yearsOfExperience)
  yearsOfExperience?: number | null;

  @ApiPropertyOptional({
    example: 'Available from February',
    type: String,
    nullable: true,
    maxLength: 5000,
  })
  @IsOptional()
  @IsString(recruiterNotes)
  @MaxLength(5000, recruiterNotes)
  @IsStorableText(recruiterNotes)
  recruiterNotes?: string | null;

  @ApiPropertyOptional({
    enum: CandidateStatus,
    default: CandidateStatus.new,
    nullable: true,
  })
  @IsOptional()
  @IsEnum(CandidateStatus, status)
  status?: CandidateStatus | null;
}
