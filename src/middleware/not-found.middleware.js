import NotFound from '../common/exceptions/notFound.js';

/**
 * Forwards unmatched routes as operational 404 errors.
 */
export function notFoundMiddleware(req, _res, next) {
  next(new NotFound(`Route not found: ${req.method} ${req.originalUrl}`, 'NOT_FOUND'));
}
