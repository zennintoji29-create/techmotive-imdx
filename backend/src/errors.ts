export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown
  ) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function formatError(
  code: string,
  message: string,
  details?: unknown
) {
  return {
    code,
    message,
    ...(details !== undefined ? { details } : {}),
  };
}
