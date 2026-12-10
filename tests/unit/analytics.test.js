import { describe, test, expect, afterEach, jest } from '@jest/globals';
import { createApp } from '../../src/app.js';
import {
  setAnalyticsModel,
  resetAnalyticsModel
} from '../../src/modules/analytics/analytics.service.js';
import { httpClient } from '../helpers/http-client.js';

function createMockAnalyticsApp() {
  const rows = [
    {
      form_id: 'contact-form',
      window_start: new Date('2026-12-09T10:00:00.000Z'),
      window_end: new Date('2026-12-09T11:00:00.000Z'),
      submission_count: 150
    },
    {
      form_id: 'feedback-form',
      window_start: new Date('2026-12-09T10:00:00.000Z'),
      window_end: new Date('2026-12-09T11:00:00.000Z'),
      submission_count: 42
    }
  ];

  const mockModel = {
    findAll: jest.fn(async ({ where, limit }) => {
      const filtered = where.form_id ? rows.filter((r) => r.form_id === where.form_id) : rows;
      return filtered.slice(0, limit);
    })
  };

  setAnalyticsModel(mockModel);
  return httpClient(createApp());
}

describe('Analytics hourly endpoints', () => {
  afterEach(() => {
    resetAnalyticsModel();
  });

  test('GET /analytics/hourly returns formatted hourly aggregates', async () => {
    const client = createMockAnalyticsApp();
    const res = await client.get('/analytics/hourly');

    expect(res.status).toBe(200);
    expect(res.body.results).toEqual([
      {
        form_id: 'contact-form',
        hour: '2026-12-09T10:00:00.000Z',
        submission_count: 150
      },
      {
        form_id: 'feedback-form',
        hour: '2026-12-09T10:00:00.000Z',
        submission_count: 42
      }
    ]);
  });

  test('GET /forms/:form_id/analytics/hourly filters by form_id and rejects invalid limit', async () => {
    const client = createMockAnalyticsApp();

    const filtered = await client.get('/forms/contact-form/analytics/hourly');
    expect(filtered.status).toBe(200);
    expect(filtered.body.results).toHaveLength(1);
    expect(filtered.body.results[0].form_id).toBe('contact-form');

    const badLimit = await client.get('/analytics/hourly?limit=999');
    expect(badLimit.status).toBe(400);
    expect(badLimit.body.success).toBe(false);
    expect(badLimit.body.errorName).toBe('VALIDATION_ERROR');
  });
});
