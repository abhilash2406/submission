import {
  UniqueConstraintError,
  ValidationError,
  DatabaseError,
  ConnectionError,
} from 'sequelize';
import BadRequest from '../common/exceptions/badRequest.js';
import Conflict from '../common/exceptions/conflict.js';
import Forbidden from '../common/exceptions/forbidden.js';
import NotFound from '../common/exceptions/notFound.js';
import Unauthorized from '../common/exceptions/unauthorized.js';
import { failedResponse, badRequest } from '../common/response.js';
import { logger } from '../config/winston-config.js';

const COMMON_EXCEPTIONS = [BadRequest, Conflict, NotFound, Forbidden, Unauthorized];

// Checked in order: ConnectionError extends DatabaseError, so keep it first.
const SEQUELIZE_ERRORS = [
  [ConnectionError, 503, 'Database service temporarily unavailable', 'SERVICE_UNAVAILABLE'],
  [UniqueConstraintError, 409, 'Resource already exists', 'CONFLICT'],
  [ValidationError, 400, 'Validation failed', 'VALIDATION_ERROR'],
  [DatabaseError, 500, 'Database operation failed', 'DATABASE_ERROR'],
];

const isJsonSyntaxError = (err) =>
  err instanceof SyntaxError && err.status === 400 && 'body' in err;

export const isCommonException = (err) =>
  COMMON_EXCEPTIONS.some((ExceptionType) => err instanceof ExceptionType);

function sendError(res, status, message, code, details) {
  const payload =
    status === 400 && !details
      ? badRequest(message, status, code)
      : failedResponse(message, status, code, details);
  return res.status(status).json(payload);
}

/**
 * Global Express error-handling middleware that hides internal secrets and SQL details.
 */
export function errorMiddleware(err, _req, res, _next) {
  if (isJsonSyntaxError(err)) {
    return sendError(res, 400, 'Request body must be valid JSON', 'INVALID_JSON');
  }

  if (isCommonException(err)) {
    return sendError(
      res,
      err.statusCode || 400,
      err.message,
      err.code || err.name,
      err.details
    );
  }

  const matchedDbError = SEQUELIZE_ERRORS.find(([ErrorClass]) => err instanceof ErrorClass);
  if (matchedDbError) {
    const [, status, message, code] = matchedDbError;
    return sendError(res, status, message, code);
  }

  if (process.env.NODE_ENV !== 'test') {
    logger.error(`[ErrorMiddleware] Unhandled error: ${err?.message || err}`);
  }

  return sendError(res, 500, 'An unexpected error occurred', 'INTERNAL_SERVER_ERROR');
}