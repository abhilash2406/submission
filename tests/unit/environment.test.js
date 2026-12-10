import { describe, test, expect } from '@jest/globals';
import { parseEnvironment } from '../../src/config/environment.js';

const validDiscreteEnv = {
  NODE_ENV: 'development',
  PORT: '3000',
  DB_HOST: 'localhost',
  DB_PORT: '5432',
  DB_NAME: 'submissions_db',
  DB_USER: 'postgres',
  DB_PASSWORD: 'super_secret_password',
  DATABASE_URL: '',
  FLINK_CHECKPOINT_INTERVAL: '60000'
};

describe('Environment configuration', () => {
  test('parses valid discrete database variables and applies defaults', () => {
    const env = parseEnvironment(validDiscreteEnv);

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.DB_HOST).toBe('localhost');
    expect(env.DB_PORT).toBe(5432);
    expect(env.DB_NAME).toBe('submissions_db');
    expect(env.DB_USER).toBe('postgres');
    expect(env.DB_PASSWORD).toBe('super_secret_password');
    expect(env.DB_POOL_MAX).toBe(25);
    expect(env.DB_POOL_MIN).toBe(2);
    expect(env.FLINK_CHECKPOINT_INTERVAL).toBe(60000);
    expect(Object.isFrozen(env)).toBe(true);
  });

  test('accepts valid DATABASE_URL without discrete DB variables', () => {
    const env = parseEnvironment({
      NODE_ENV: 'production',
      PORT: '8080',
      DATABASE_URL: 'postgresql://user:secret_pass@db.internal:5432/submissions_db'
    });

    expect(env.NODE_ENV).toBe('production');
    expect(env.PORT).toBe(8080);
    expect(env.DATABASE_URL).toBe(
      'postgresql://user:secret_pass@db.internal:5432/submissions_db'
    );
  });

  test('fails when required discrete DB credentials are missing', () => {
    expect(() =>
      parseEnvironment({
        NODE_ENV: 'development',
        PORT: '3000',
        DB_HOST: 'localhost',
        DB_NAME: 'submissions_db',
        DB_USER: 'postgres',
        DB_PASSWORD: ''
      })
    ).toThrow(/DB_PASSWORD is required when DATABASE_URL is not provided/);
  });

  test('never leaks secret DATABASE_URL values on validation error', () => {
    const fakeSecretUrl = 'mysql://admin:top_secret_pw@host:3306/db';
    let caughtError;

    try {
      parseEnvironment({
        NODE_ENV: 'production',
        DATABASE_URL: fakeSecretUrl
      });
    } catch (error) {
      caughtError = error;
    }

    expect(caughtError).toBeDefined();
    expect(caughtError.message).toMatch(
      /DATABASE_URL must use postgres:\/\/ or postgresql:\/\/ protocol/
    );
    expect(caughtError.message.includes('top_secret_pw')).toBe(false);
  });

  test('rejects invalid PORT, NODE_ENV, and pool bounds while accepting staging', () => {
    expect(parseEnvironment({ ...validDiscreteEnv, NODE_ENV: 'staging' }).NODE_ENV).toBe(
      'staging'
    );
    expect(() => parseEnvironment({ ...validDiscreteEnv, PORT: '99999' })).toThrow(/PORT/);
    expect(() =>
      parseEnvironment({ ...validDiscreteEnv, NODE_ENV: 'invalid-env' })
    ).toThrow(/NODE_ENV/);
    expect(() =>
      parseEnvironment({ ...validDiscreteEnv, DB_POOL_MIN: '30', DB_POOL_MAX: '10' })
    ).toThrow(/DB_POOL_MIN cannot be greater than DB_POOL_MAX/);
  });
});
