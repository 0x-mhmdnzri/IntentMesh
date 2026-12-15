export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'INVALID_SIGNATURE'
  | 'UNSUPPORTED_SIGNING_SCHEME'
  | 'ORDER_EXPIRED'
  | 'INSUFFICIENT_BALANCE'
  | 'INSUFFICIENT_ALLOWANCE'
  | 'ORDER_NOT_FOUND'
  | 'ORDER_NOT_CANCELLABLE'
  | 'RPC_UNAVAILABLE'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'INTERNAL_ERROR';

export class ApplicationError extends Error {
  constructor(readonly code: ErrorCode, message: string) {
    super(message);
  }
}
