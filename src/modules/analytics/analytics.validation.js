import { z } from 'zod';
import { validateRequest } from '../../middleware/validate.middleware.js';

export const analyticsFormParamsSchema = z.object({
  form_id: z
    .string({ error: 'form_id is required' })
    .trim()
    .min(1, 'form_id is required')
    .max(128, 'form_id must be at most 128 characters')
});

export const analyticsQuerySchema = z.object({
  form_id: z.string().trim().min(1).max(128).optional(),
  limit: z.preprocess(
    (value) => (value === undefined ? '50' : value),
    z
      .string({ error: 'limit must be a positive integer' })
      .trim()
      .regex(/^[1-9]\d*$/, 'limit must be a positive integer')
      .transform((value) => Number.parseInt(value, 10))
      .refine((value) => value >= 1 && value <= 500, 'limit must be between 1 and 500')
  )
});

export const validateListHourlyAggregates = validateRequest({
  query: analyticsQuerySchema
});

export const validateListFormHourlyAggregates = validateRequest({
  params: analyticsFormParamsSchema,
  query: analyticsQuerySchema
});
