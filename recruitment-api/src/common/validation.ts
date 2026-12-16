import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { ValidationError } from 'class-validator';

export interface FieldError {
  field: string;
  message: string;
}

export class ValidationFailedException extends BadRequestException {
  constructor(readonly errors: FieldError[]) {
    super('Validation failed');
  }
}

// One entry for each invalid field; nested fields are joined with a dot.
function toFieldErrors(errors: ValidationError[], parent = ''): FieldError[] {
  return errors.flatMap(({ property, constraints, children }) => {
    const field = `${parent}${property}`;
    const [message] = Object.values(constraints ?? {});
    return [
      ...(message ? [{ field, message }] : []),
      ...toFieldErrors(children ?? [], `${field}.`),
    ];
  });
}

export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    // Drops fields that the request class does not declare.
    whitelist: true,
    exceptionFactory: (errors) =>
      new ValidationFailedException(toFieldErrors(errors)),
  });
}
