import 'reflect-metadata';
import { plainToInstance, Type } from 'class-transformer';
import {
  IsInt,
  Matches,
  Max,
  Min,
  validateSync,
  ValidateBy,
  type ValidationError,
} from 'class-validator';
import { validate as isCronExpression } from 'node-cron';

// Keys are sent in HTTP headers: printable ASCII without whitespace.
const API_KEY_PATTERN = /^[\x21-\x7E]+$/;

const portMessage = { message: 'PORT must be an integer from 1 to 65535' };
const rateLimitMessage = {
  message: 'RATE_LIMIT_PER_MINUTE must be a positive integer',
};

function IsUrlWithProtocol(protocols: string[]): PropertyDecorator {
  return ValidateBy({
    name: 'isUrlWithProtocol',
    validator: {
      validate: (value) => {
        const url = typeof value === 'string' ? URL.parse(value) : null;
        return (
          url !== null && protocols.includes(url.protocol) && url.host !== ''
        );
      },
      defaultMessage: (args) =>
        `${args?.property} must be a URL starting with ${protocols.join('// or ')}//`,
    },
  });
}

function IsCronExpression(): PropertyDecorator {
  return ValidateBy({
    name: 'isCronExpression',
    validator: {
      validate: (value) => typeof value === 'string' && isCronExpression(value),
      defaultMessage: (args) =>
        `${args?.property} must be a valid cron expression`,
    },
  });
}

export class Environment {
  @Type(() => Number)
  @IsInt(portMessage)
  @Min(1, portMessage)
  @Max(65535, portMessage)
  PORT: number = 3000;

  @Type(() => Number)
  @IsInt(rateLimitMessage)
  @Min(1, rateLimitMessage)
  RATE_LIMIT_PER_MINUTE: number = 100;

  @IsUrlWithProtocol(['postgresql:', 'postgres:'])
  DATABASE_URL: string;

  @Matches(API_KEY_PATTERN, {
    message: 'API_KEY must contain printable ASCII characters without spaces',
  })
  API_KEY: string;

  @IsUrlWithProtocol(['http:', 'https:'])
  LEGACY_API_URL: string;

  @Matches(API_KEY_PATTERN, {
    message:
      'LEGACY_API_KEY must contain printable ASCII characters without spaces',
  })
  LEGACY_API_KEY: string;

  @IsCronExpression()
  LEGACY_RETRY_FAILED_CRON: string = '0 * * * *';
}

// Messages name the variable and never include its value, which may be secret.
function describeError(
  { property, constraints }: ValidationError,
  variables: Record<string, unknown>,
): string {
  const value = variables[property];
  if (value === undefined || (typeof value === 'string' && !value.trim())) {
    return `${property} is required`;
  }
  return Object.values(constraints ?? {})[0];
}

export function validateEnvironment(
  variables: Record<string, unknown>,
): Environment {
  const environment = plainToInstance(Environment, variables);
  // Drops variables that are not declared above.
  const errors = validateSync(environment, { whitelist: true });
  const messages = errors.map((error) => describeError(error, variables));

  if (
    errors.length === 0 &&
    environment.API_KEY === environment.LEGACY_API_KEY
  ) {
    messages.push('API_KEY must differ from LEGACY_API_KEY');
  }
  if (messages.length > 0) {
    throw new Error(`Invalid configuration: ${messages.join('; ')}`);
  }
  return environment;
}
