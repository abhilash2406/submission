import { describe, test, expect } from '@jest/globals';
import { createApp } from '../../src/app.js';
import { buildCorsOptions } from '../../src/config/environment.js';
import { httpClient } from '../helpers/http-client.js';

describe('Express app middleware & routing', () => {
  test('buildCorsOptions supports wildcard and comma-separated origin lists', () => {
    expect(buildCorsOptions('*')).toEqual({ origin: '*', credentials: false });
    expect(
      buildCorsOptions('https://app.example.com, https://admin.example.com')
    ).toEqual({
      origin: ['https://app.example.com', 'https://admin.example.com'],
      credentials: true
    });
  });

  test('mounts helmet, cors, compression, and /health via rootRouter', async () => {
    const app = createApp();
    const res = await httpClient(app).get('/health', {
      headers: { Origin: 'http://localhost:5173' }
    });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.status).toBe('ok');
    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();
  });
});
