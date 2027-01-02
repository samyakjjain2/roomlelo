import { randomUUID } from 'node:crypto';
import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { reportApiError } from './sentry.util';

interface HttpRequestLike {
  method?: string;
  url?: string;
  headers?: Record<string, string | string[] | undefined>;
}

interface HttpResponseLike {
  headersSent?: boolean;
  setHeader?: (name: string, value: string) => void;
  status: (code: number) => HttpResponseLike;
  json: (body: unknown) => void;
}

const REQUEST_ID_RE = /^[A-Za-z0-9._-]{8,64}$/;

export function mapExceptionToResponse(exception: unknown): {
  status: number;
  code: string;
  message: string;
  extra?: Record<string, unknown>;
} {
  if (exception instanceof HttpException) {
    const status = exception.getStatus();
    const res = exception.getResponse();
    if (typeof res === 'string') {
      return { status, code: `HTTP_${status}`, message: res };
    }
    if (res && typeof res === 'object') {
      const obj = res as Record<string, unknown>;
      const rawMsg = obj.message;
      const message = Array.isArray(rawMsg)
        ? rawMsg.join(', ')
        : typeof rawMsg === 'string'
          ? rawMsg
          : exception.message || `Request failed (${status})`;
      const code = typeof obj.code === 'string' ? obj.code : `HTTP_${status}`;
      return { status, code, message, extra: obj };
    }
    return { status, code: `HTTP_${status}`, message: exception.message || 'Request failed' };
  }

  // Express / body-parser client errors (malformed JSON, payload too large)
  const errType = (exception as { type?: unknown } | null)?.type;
  const errStatus = (exception as { status?: unknown; statusCode?: unknown } | null);
  if (errType === 'entity.parse.failed') {
    return {
      status: HttpStatus.BAD_REQUEST,
      code: 'INVALID_JSON_BODY',
      message: 'Request body contains invalid JSON.',
    };
  }
  if (errType === 'entity.too.large' || errStatus?.status === 413 || errStatus?.statusCode === 413) {
    return {
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request payload exceeds the maximum allowed size.',
    };
  }

  // Gracefully map common PostgreSQL error codes instead of leaking raw DB failures as 500
  const pgCode = (exception as { code?: unknown } | null)?.code;
  if (pgCode === '22P02' || pgCode === '22007' || pgCode === '22008' || pgCode === '22003') {
    return {
      status: HttpStatus.BAD_REQUEST,
      code: 'INVALID_INPUT_FORMAT',
      message: 'One or more identifiers, dates, or numeric values are invalid.',
    };
  }
  if (pgCode === '23514') {
    return {
      status: HttpStatus.BAD_REQUEST,
      code: 'CHECK_CONSTRAINT_VIOLATION',
      message: 'Submitted values violate field constraints.',
    };
  }
  if (pgCode === '23505') {
    return {
      status: HttpStatus.CONFLICT,
      code: 'DUPLICATE_RECORD',
      message: 'A record with these unique details already exists.',
    };
  }
  if (pgCode === '23503') {
    return {
      status: HttpStatus.BAD_REQUEST,
      code: 'INVALID_REFERENCE',
      message: 'Referenced record does not exist.',
    };
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    code: 'INTERNAL_SERVER_ERROR',
    message: 'An unexpected server error occurred. Please try again.',
  };
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<HttpRequestLike>();
    const res = ctx.getResponse<HttpResponseLike>();

    const rawId = req.headers?.['x-request-id'];
    const headerId = Array.isArray(rawId) ? rawId[0] : rawId;
    const requestId =
      headerId && REQUEST_ID_RE.test(headerId.trim()) ? headerId.trim() : randomUUID();

    const mapped = mapExceptionToResponse(exception);
    if (mapped.status >= 500) {
      const safeUrl = (req.url ?? '').split('?')[0] ?? '';
      const stack = exception instanceof Error ? exception.stack : String(exception);
      this.logger.error(
        `[${requestId}] ${req.method ?? 'HTTP'} ${safeUrl} -> ${mapped.status}: ${stack}`,
      );
      void reportApiError(exception, {
        requestId,
        method: req.method,
        url: safeUrl,
      });
    }

    if (res.headersSent) return;
    res.setHeader?.('X-Request-Id', requestId);
    res.status(mapped.status).json({
      ...(mapped.extra ?? {}),
      statusCode: mapped.status,
      code: mapped.code,
      message: mapped.message,
      requestId,
      timestamp: new Date().toISOString(),
    });
  }
}
