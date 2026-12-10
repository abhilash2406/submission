import { z } from 'zod';
import { validateRequest } from '../../middleware/validate.middleware.js';

const requiredTrimmedString = (fieldName, maxLength) =>
  z
    .string({
      error: (issue) =>
        issue.input === undefined
          ? `${fieldName} is required`
          : `${fieldName} must be a string`
    })
    .trim()
    .min(1, `${fieldName} is required`)
    .max(maxLength, `${fieldName} must be at most ${maxLength} characters`);


// create api validation schemas
export const createSubmissionBodySchema = z.object({
  form_id: requiredTrimmedString('form_id', 128),
  idempotency_key: requiredTrimmedString('idempotency_key', 255),
  email: requiredTrimmedString('email', 320).pipe(
    z.email({ message: 'email must be a valid email address' })
  ),
  data: z.record(z.string(), z.unknown(), {
    error: (issue) =>
      issue.input === undefined ? 'data is required' : 'data must be a JSON object'
  })
});


// get api validation schemas
export const getSubmissionsParamsSchema = z.object({
  form_id: requiredTrimmedString('form_id', 128)
});

export const getSubmissionsQuerySchema = z.object({
  page: z
    .preprocess(
      (value) => (value === undefined ? '1' : value),
      z
        .string({ error: 'page must be a positive integer' })
        .trim()
        .regex(/^[1-9]\d*$/, 'page must be a positive integer')
        .transform((value) => Number.parseInt(value, 10))
        .refine((value) => Number.isSafeInteger(value), 'page exceeds safe integer range')
    )
});

export const validateCreateSubmission = validateRequest({
  body: createSubmissionBodySchema
});

export const validateGetSubmissions = validateRequest({
  params: getSubmissionsParamsSchema,
  query: getSubmissionsQuerySchema
});
