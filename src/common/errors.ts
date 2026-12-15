import { randomUUID } from 'node:crypto';
import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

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

export class ApiError extends Error {
  constructor(readonly code: ErrorCode, readonly status: number, message: string) {
    super(message);
  }
}

const CORRELATION_HEADER = 'x-correlation-id';

/** Echo a caller's correlation id when it is safe to log, otherwise mint one. */
export function correlationId(req: Request & { correlationId?: string }, res: Response, next: NextFunction) {
  const given = req.headers[CORRELATION_HEADER];
  req.correlationId = typeof given === 'string' && /^[\w-]{1,64}$/.test(given) ? given : randomUUID();
  res.setHeader(CORRELATION_HEADER, req.correlationId);
  next();
}

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Api');

  catch(error: unknown, host: ArgumentsHost) {
    const req = host.switchToHttp().getRequest<Request & { correlationId?: string }>();
    const res = host.switchToHttp().getResponse<Response>();
    const id = req.correlationId ?? randomUUID();
    let body: { code: ErrorCode; message: string; details?: unknown };
    let status: number;

    if (error instanceof ApiError) {
      status = error.status;
      body = { code: error.code, message: error.message };
    } else if (error instanceof HttpException) {
      status = error.getStatus();
      const r = error.getResponse();
      const details = typeof r === 'object' && r !== null && 'message' in r ? (r as { message: unknown }).message : undefined;
      const code: ErrorCode = status === 400 ? 'VALIDATION_ERROR' : status === 404 ? 'NOT_FOUND' : status === 429 ? 'RATE_LIMITED' : 'INTERNAL_ERROR';
      body = { code, message: error.message, ...(status === 400 && details ? { details } : {}) };
    } else {
      status = 500;
      body = { code: 'INTERNAL_ERROR', message: 'Internal error' };
      this.logger.error(`unhandled error correlationId=${id}`, error instanceof Error ? error.stack : String(error));
    }
    res.status(status).json({ ...body, correlationId: id });
  }
}
