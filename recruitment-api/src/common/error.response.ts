import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

// Describes the error body in the API documentation.
class FieldErrorResponse {
  @ApiProperty({ example: 'email' })
  field: string;

  @ApiProperty({ example: 'Invalid email format' })
  message: string;
}

export class ErrorResponse {
  @ApiProperty()
  message: string;
}

export class BadRequestResponse extends ErrorResponse {
  @ApiPropertyOptional({
    type: [FieldErrorResponse],
    description: 'Present only for validation errors',
  })
  errors?: FieldErrorResponse[];
}
