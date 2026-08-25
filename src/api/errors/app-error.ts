export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function invalidRequest(code: string, message: string, details?: unknown): AppError {
  return new AppError(400, code, message, details);
}

export function notFound(code: string, message: string): AppError {
  return new AppError(404, code, message);
}
