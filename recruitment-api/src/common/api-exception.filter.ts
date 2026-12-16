import {
  Catch,
  HttpException,
  HttpStatus,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { describeError } from './error-description.js';
import { ValidationFailedException, type FieldError } from './validation.js';

export interface ErrorBody {
  message: string;
  errors?: FieldError[];
}

function toBody(exception: HttpException): ErrorBody {
  if (exception instanceof ValidationFailedException) {
    return { message: exception.message, errors: exception.errors };
  }
  // The parser message quotes a part of the request body.
  if (exception.cause instanceof SyntaxError) {
    return { message: 'Invalid JSON' };
  }
  return { message: exception.message };
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : Number(HttpStatus.INTERNAL_SERVER_ERROR);

    this.logUnrecorded(request, status);
    if (status >= Number(HttpStatus.INTERNAL_SERVER_ERROR)) {
      this.logger.error({
        msg: 'Request failed',
        error: describeError(exception),
      });
      response.status(status).json({ message: 'Internal server error' });
      return;
    }
    response.status(status).json(toBody(exception as HttpException));
  }

  // The body parser rejects a request before the request logger runs.
  private logUnrecorded(request: Request, statusCode: number): void {
    if ((request as { log?: unknown }).log !== undefined) {
      return;
    }
    this.logger.warn({
      msg: 'Request rejected',
      method: request.method,
      path: request.path,
      statusCode,
    });
  }
}
