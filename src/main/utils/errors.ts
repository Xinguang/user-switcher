export class AppError extends Error {
  public readonly code: string;

  public readonly details?: string;

  public constructor(code: string, message: string, details?: string) {
    super(message);
    this.code = code;
    this.details = details;
    this.name = 'AppError';
  }
}
