import BadRequest from '../common/exceptions/badRequest.js';

/**
 * Formats Zod issues into safe field-level validation details.
 * @param {import('zod').ZodIssue[]} issues
 */
function formatZodIssues(issues) {
  return issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.join('.') : 'request',
    message: issue.message
  }));
}

/**
 * Creates Express middleware that validates body, params, and query with Zod schemas.
 * Stores parsed results on `req.validated` so Express 5 read-only getters (e.g. `req.query`) are never mutated.
 * @param {{
 *   body?: import('zod').ZodTypeAny,
 *   params?: import('zod').ZodTypeAny,
 *   query?: import('zod').ZodTypeAny
 * }} schemas
 */
export function validateRequest(schemas) {
  return (req, _res, next) => {
    const validated = {};
    const errors = [];

    const targets = [
      ['body', schemas.body, req.body ?? {}],
      ['params', schemas.params, req.params ?? {}],
      ['query', schemas.query, req.query ?? {}]
    ];

    for (const [key, schema, rawInput] of targets) {
      if (!schema) {
        continue;
      }

      const result = schema.safeParse(rawInput);
      if (!result.success) {
        for (const issue of formatZodIssues(result.error.issues)) {
          errors.push({ location: key, ...issue });
        }
      } else {
        validated[key] = result.data;
      }
    }

    if (errors.length > 0) {
      return next(new BadRequest('Validation failed', 'VALIDATION_ERROR', errors));
    }

    req.validated = validated;
    return next();
  };
}
