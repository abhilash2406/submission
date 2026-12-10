import { describe, test, expect, afterEach, jest } from '@jest/globals';
import { createApp } from '../../src/app.js';
import {
  setSubmissionModel,
  resetSubmissionModel
} from '../../src/modules/submissions/submission.service.js';
import { httpClient } from '../helpers/http-client.js';

function createPaginatedMockApp(seedCount = 25) {
  const records = Array.from({ length: seedCount }, (_, index) => ({
    id: index + 1,
    form_id: 'contact-form',
    idempotency_key: `key-${index + 1}`,
    email: `user${index + 1}@example.com`,
    data: { seq: index + 1 },
    created_at: new Date(Date.UTC(2026, 11, 9, 10, 0, index)),
    updated_at: new Date(Date.UTC(2026, 11, 9, 10, 0, index))
  }));

  const mockModel = {
    findAndCountAll: jest.fn(async ({ where, limit, offset }) => {
      const filtered = records
        .filter((r) => r.form_id === where.form_id)
        .sort((a, b) => b.created_at - a.created_at || b.id - a.id);
      return {
        count: filtered.length,
        rows: filtered.slice(offset, offset + limit)
      };
    })
  };

  setSubmissionModel(mockModel);
  return httpClient(createApp());
}

describe('GET /forms/:form_id/submissions pagination', () => {
  afterEach(() => {
    resetSubmissionModel();
  });

  test('defaults to page=1 and returns 10 items per page', async () => {
    const client = createPaginatedMockApp(25);
    const res = await client.get('/forms/contact-form/submissions');

    expect(res.status).toBe(200);
    expect(res.body.form_id).toBe('contact-form');
    expect(res.body.page).toBe(1);
    expect(res.body.limit).toBe(10);
    expect(res.body.total).toBe(25);
    expect(res.body.totalPages).toBe(3);
    expect(res.body.submissions).toHaveLength(10);
    expect(res.body.submissions[0].id).toBe(25);
  });

  test('returns remaining items on last page and empty array past end', async () => {
    const client = createPaginatedMockApp(25);

    const page3 = await client.get('/forms/contact-form/submissions?page=3');
    expect(page3.status).toBe(200);
    expect(page3.body.page).toBe(3);
    expect(page3.body.submissions).toHaveLength(5);

    const page4 = await client.get('/forms/contact-form/submissions?page=4');
    expect(page4.status).toBe(200);
    expect(page4.body.total).toBe(25);
    expect(page4.body.totalPages).toBe(3);
    expect(page4.body.submissions).toEqual([]);
  });

  test('returns empty results for unknown form_id', async () => {
    const client = createPaginatedMockApp(25);
    const res = await client.get('/forms/non-existent/submissions?page=1');

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(0);
    expect(res.body.totalPages).toBe(0);
    expect(res.body.submissions).toEqual([]);
  });

  test('rejects invalid page numbers with 400', async () => {
    const client = createPaginatedMockApp(25);

    for (const invalidQuery of [
      '?page=0',
      '?page=-2',
      '?page=abc',
      '?page=1.5',
      '?page=',
      '?page=1&page=2'
    ]) {
      const res = await client.get(`/forms/contact-form/submissions${invalidQuery}`);
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errorName).toBe('VALIDATION_ERROR');
    }
  });
});
