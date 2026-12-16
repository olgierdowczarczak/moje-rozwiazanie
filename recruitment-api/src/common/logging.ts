import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream, LoggerOptions } from 'pino';
import { describeError } from './error-description.js';

/** Stream that receives the log lines. Tests replace it. */
export const LOG_DESTINATION = Symbol('LOG_DESTINATION');

interface LoggedRequest {
  id: unknown;
  method: string;
  url: string;
  // Set by Express. The router may shorten url.
  originalUrl?: string;
}

// pino copies the message of an error into msg unless another text is given.
function withoutErrorMessage([first, text, ...rest]: unknown[]): unknown[] {
  const entry =
    first instanceof Error
      ? { err: first }
      : (first as { err?: unknown } | null);
  const error = entry?.err;
  if (!(error instanceof Error)) {
    return [first, text, ...rest];
  }
  const repeatsMessage =
    typeof text !== 'string' ||
    (error.message !== '' && text.includes(error.message));
  return [entry, repeatsMessage ? 'Error logged' : text, ...rest];
}

// Headers, query strings, bodies and error messages are never logged (NFR-2).
export const loggerOptions: LoggerOptions = {
  serializers: { err: describeError },
  hooks: {
    logMethod(args, method) {
      method.apply(
        this,
        withoutErrorMessage(args) as Parameters<typeof method>,
      );
    },
  },
};

export const loggingModule = LoggerModule.forRootAsync({
  providers: [{ provide: LOG_DESTINATION, useValue: process.stdout }],
  inject: [LOG_DESTINATION],
  useFactory: (destination: DestinationStream) => ({
    pinoHttp: [
      {
        ...loggerOptions,
        // The serializers receive the original objects, so err is an Error.
        wrapSerializers: false,
        serializers: {
          ...loggerOptions.serializers,
          req: ({ id, method, url, originalUrl }: LoggedRequest) => ({
            id,
            method,
            path: (originalUrl ?? url).split('?')[0],
          }),
          res: ({ statusCode }: { statusCode: number }) => ({ statusCode }),
        },
      },
      destination,
    ],
  }),
});
