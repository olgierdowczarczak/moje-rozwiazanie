export interface ErrorDescription {
  name: string;
  code?: string;
  stack: string[];
}

// The stack starts with the message, which may hold lines that look like frames.
// Without the message in the stack, the two cannot be told apart.
function stackFrames({ message, stack = '' }: Error): string[] {
  const start = stack.indexOf(message);
  if (start < 0) {
    return [];
  }
  return stack
    .slice(start + message.length)
    .split('\n')
    .filter((line) => /^ {4}at /.test(line))
    .map((line) => line.trim());
}

// Error messages may repeat request data, for example in database errors, so
// only the type, the code and the stack frames are logged (NFR-2).
export function describeError(error: unknown): ErrorDescription {
  if (!(error instanceof Error)) {
    return { name: typeof error, stack: [] };
  }
  const { code } = error as { code?: unknown };
  return {
    name: error.name,
    code: typeof code === 'string' ? code : undefined,
    stack: stackFrames(error),
  };
}
