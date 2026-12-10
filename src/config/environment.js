import dotenv from 'dotenv';
import { z } from 'zod';

let cachedEnv = null;

const coercedInt = (defaultValue, min, max) =>
  z.preprocess(
    (value) => (value === undefined || value === '' ? defaultValue : value),
    z.coerce.number().int().min(min).max(max)
  );

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'staging', 'test', 'production']).default('development'),
    PORT: coercedInt(3000, 1, 65535),
    DB_HOST: z.string().trim().optional().default(''),
    DB_PORT: coercedInt(5432, 1, 65535),
    DB_NAME: z.string().trim().optional().default(''),
    DB_USER: z.string().trim().optional().default(''),
    DB_PASSWORD: z.string().optional().default(''),
    DATABASE_URL: z.string().trim().optional().default(''),
    DB_POOL_MAX: coercedInt(25, 1, 200),
    DB_POOL_MIN: coercedInt(2, 0, 50),
    DB_POOL_ACQUIRE: coercedInt(30000, 1000, 120000),
    DB_POOL_IDLE: coercedInt(10000, 1000, 120000),
    FLINK_CHECKPOINT_INTERVAL: coercedInt(60000, 1000, 3600000),
    CORS_ORIGIN: z.string().trim().optional().default('*'),
    TRUST_PROXY: z.preprocess(
      (value) => (value === 'true' || value === true),
      z.boolean()
    ).default(false),
    SWAGGER_USERNAME: z.string().trim().optional().default(''),
    SWAGGER_PASSWORD: z.string().optional().default('')
  })
  .superRefine((data, ctx) => {
    if (data.DB_POOL_MIN > data.DB_POOL_MAX) {
      ctx.addIssue({
        code: 'custom',
        path: ['DB_POOL_MIN'],
        message: 'DB_POOL_MIN cannot be greater than DB_POOL_MAX'
      });
    }

    if (data.DATABASE_URL) {
      try {
        const parsedUrl = new URL(data.DATABASE_URL);
        if (!['postgres:', 'postgresql:'].includes(parsedUrl.protocol)) {
          ctx.addIssue({
            code: 'custom',
            path: ['DATABASE_URL'],
            message: 'DATABASE_URL must use postgres:// or postgresql:// protocol'
          });
        }
      } catch {
        ctx.addIssue({
          code: 'custom',
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL must be a valid connection URL'
        });
      }
      return;
    }

    const requiredDiscreteFields = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASSWORD'];
    for (const field of requiredDiscreteFields) {
      if (!data[field] || data[field].trim().length === 0) {
        ctx.addIssue({
          code: 'custom',
          path: [field],
          message: `${field} is required when DATABASE_URL is not provided`
        });
      }
    }
  });

/**
 * Validates raw environment variables without logging or exposing sensitive values.
 * @param {Record<string, string | undefined>} rawEnv
 * @returns {Readonly<Record<string, unknown>>}
 */
export function parseEnvironment(rawEnv = process.env) {
  const result = environmentSchema.safeParse(rawEnv);

  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `${issue.path.join('.') || 'ENV'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  return Object.freeze({ ...result.data });
}

/**
 * Loads `.env` and validates process environment variables once at startup.
 * @param {{ reload?: boolean }} [options]
 * @returns {Readonly<Record<string, unknown>>}
 */
export function loadEnvironment({ reload = false } = {}) {
  if (cachedEnv && !reload) {
    return cachedEnv;
  }

  dotenv.config({ quiet: true });
  cachedEnv = parseEnvironment(process.env);
  return cachedEnv;
}

/**
 * Returns the validated environment object (loading it if not yet initialized).
 * @returns {Readonly<Record<string, unknown>>}
 */
export function getEnvironment() {
  return loadEnvironment();
}

/**
 * Clears cached environment configuration (intended for unit tests).
 */
export function resetEnvironmentCache() {
  cachedEnv = null;
}

/**
 * Builds CORS middleware options from `CORS_ORIGIN`.
 * @param {string} [corsOrigin='*']
 */
export function buildCorsOptions(corsOrigin = '*') {
  if (!corsOrigin || corsOrigin === '*') {
    return { origin: '*', credentials: false };
  }

  const origins = corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    origin: origins,
    credentials: true
  };
}
