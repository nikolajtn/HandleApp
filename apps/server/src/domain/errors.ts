export type DomainErrorCode =
  | 'invalid-transition'
  | 'gluten-blocked'
  | 'dish-in-cooldown'
  | 'dish-retired'
  | 'unknown-product'
  | 'unknown-dish'
  | 'not-found'
  | 'invalid-input';

export class DomainError extends Error {
  readonly code: DomainErrorCode;
  readonly details?: unknown;

  constructor(code: DomainErrorCode, message: string, details?: unknown) {
    super(message);
    this.name = 'DomainError';
    this.code = code;
    this.details = details;
  }
}
