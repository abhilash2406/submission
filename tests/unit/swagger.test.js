import { describe, test, expect } from '@jest/globals';
import { createApp } from '../../src/app.js';
import { swaggerSpec } from '../../src/config/swagger.js';
import { httpClient } from '../helpers/http-client.js';

describe('Swagger OpenAPI & Basic Auth', () => {
  test('swaggerSpec includes OpenAPI paths from @swagger route JSDoc blocks', () => {
    expect(swaggerSpec.openapi).toBe('3.0.3');
    expect(swaggerSpec.paths['/submissions']?.post).toBeDefined();
    expect(swaggerSpec.paths['/forms/{form_id}/submissions']?.get).toBeDefined();
    expect(swaggerSpec.paths['/analytics/hourly']?.get).toBeDefined();
    expect(swaggerSpec.paths['/forms/{form_id}/analytics/hourly']?.get).toBeDefined();
  });

  test('GET /api-docs.json and /api-docs are accessible without auth in development/test', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';

    try {
      const client = httpClient(createApp());
      const specRes = await client.get('/api-docs.json');
      expect(specRes.status).toBe(200);
      expect(specRes.body.paths['/submissions']).toBeDefined();

      const uiRes = await client.get('/api-docs/');
      expect(uiRes.status).toBe(200);
      expect(uiRes.text).toMatch(/Swagger UI/i);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  test('swaggerAuth protects /api-docs.json in production and staging environments', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevUser = process.env.SWAGGER_USERNAME;
    const prevPass = process.env.SWAGGER_PASSWORD;

    try {
      const client = httpClient(createApp());

      process.env.NODE_ENV = 'production';
      delete process.env.SWAGGER_USERNAME;
      delete process.env.SWAGGER_PASSWORD;
      const missingEnvRes = await client.get('/api-docs.json');
      expect(missingEnvRes.status).toBe(401);

      process.env.NODE_ENV = 'staging';
      process.env.SWAGGER_USERNAME = 'docs_user';
      process.env.SWAGGER_PASSWORD = 'docs_password';

      const unauthRes = await client.get('/api-docs.json');
      expect(unauthRes.status).toBe(401);
      expect(unauthRes.headers['www-authenticate']).toMatch(/Basic realm="Swagger UI"/);

      const wrongRes = await client.get('/api-docs.json', {
        auth: ['docs_user', 'wrong']
      });
      expect(wrongRes.status).toBe(401);

      const okRes = await client.get('/api-docs.json', {
        auth: ['docs_user', 'docs_password']
      });
      expect(okRes.status).toBe(200);
      expect(okRes.body.paths['/submissions']).toBeDefined();
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
      if (prevUser === undefined) delete process.env.SWAGGER_USERNAME;
      else process.env.SWAGGER_USERNAME = prevUser;
      if (prevPass === undefined) delete process.env.SWAGGER_PASSWORD;
      else process.env.SWAGGER_PASSWORD = prevPass;
    }
  });
});
