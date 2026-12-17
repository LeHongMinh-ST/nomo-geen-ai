export class DomainError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly httpStatus = 400,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}

export function notFound(code: string, message: string): DomainError {
  return new DomainError(code, message, 404);
}

export function conflict(code: string, message: string, details?: unknown) {
  return new DomainError(code, message, 409, details);
}

export function forbidden(code: string, message: string): DomainError {
  return new DomainError(code, message, 403);
}

export function unprocessable(
  code: string,
  message: string,
  details?: unknown,
): DomainError {
  return new DomainError(code, message, 422, details);
}

export function badRequest(
  code: string,
  message: string,
  details?: unknown,
): DomainError {
  return new DomainError(code, message, 400, details);
}

export function unauthorized(code: string, message: string): DomainError {
  return new DomainError(code, message, 401);
}

export function serviceUnavailable(
  code: string,
  message: string,
  details?: unknown,
): DomainError {
  return new DomainError(code, message, 503, details);
}
