import { describe, test, expect, afterEach, jest } from '@jest/globals';
import { createApp } from '../../src/app.js';
import {
  setSubmissionModel,
  resetSubmissionModel
} from '../../src/modules/submissions/submission.service.js';
import { httpClient } from '../helpers/http-client.js';

function createMockApp() {
  const store = new Map();
  const mockModel = {
    sequelize: {
      transaction: jest.fn(async (fn) => fn({}))
    },
    bulkCreate: jest.fn(async ([payload]) => {
      if (store.has(payload.idempotency_key)) {
        return [{ id: null }];
      }
      const record = {
        id: store.size + 1,
        ...payload,
        created_at: new Date('2026-12-09T10:00:00Z'),
        updated_at: new Date('2026-12-09T10:00:00Z')
      };
      store.set(payload.idempotency_key, record);
      return [record];
    }),
    findOne: jest.fn(async ({ where }) => store.get(where.idempotency_key) || null)
  };

  setSubmissionModel(mockModel);
  return { client: httpClient(createApp()), mockModel };
}

describe('POST /submissions validation & error handling', () => {
  afterEach(() => {
    resetSubmissionModel();
  });

  test('accepts valid JSON submission and returns 201', async () => {
    const { client, mockModel } = createMockApp();
    const res = await client.post('/submissions', {
      body: {
        form_id: 'contact-form',
        idempotency_key: 'abc-123',
        email: 'user@example.com',
        data: { name: 'John', message: 'Hello' }
      }
    });

    expect(res.status).toBe(201);
    expect(res.body.id).toBe(1);
    expect(res.body.form_id).toBe('contact-form');
    expect(res.body.idempotency_key).toBe('abc-123');
    expect(res.body.email).toBe('user@example.com');
    expect(res.body.data).toEqual({ name: 'John', message: 'Hello' });
    expect(res.body.duplicate).toBe(false);
    expect(mockModel.bulkCreate).toHaveBeenCalledTimes(1);
  });

  test('returns 400 when form_id is missing or blank', async () => {
    const { client } = createMockApp();
    const res = await client.post('/submissions', {
      body: {
        form_id: '   ',
        idempotency_key: 'abc-124',
        email: 'user@example.com',
        data: { name: 'John' }
      }
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errorName).toBe('VALIDATION_ERROR');
    expect(res.body.details.some((d) => d.field === 'form_id')).toBe(true);
  });

  test('returns 400 when email is invalid', async () => {
    const { client } = createMockApp();
    const res = await client.post('/submissions', {
      body: {
        form_id: 'contact-form',
        idempotency_key: 'abc-125',
        email: 'not-an-email',
        data: { name: 'John' }
      }
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errorName).toBe('VALIDATION_ERROR');
    expect(res.body.details.some((d) => d.field === 'email')).toBe(true);
  });

  test('returns 400 when idempotency_key or data is invalid', async () => {
    const { client } = createMockApp();
    const res = await client.post('/submissions', {
      body: {
        form_id: 'contact-form',
        email: 'user@example.com',
        data: ['not', 'an', 'object']
      }
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errorName).toBe('VALIDATION_ERROR');
    expect(res.body.details.some((d) => d.field === 'idempotency_key')).toBe(true);
    expect(res.body.details.some((d) => d.field === 'data')).toBe(true);
  });

  test('returns 400 on malformed JSON body', async () => {
    const { client } = createMockApp();
    const res = await client.post('/submissions', {
      rawBody: '{"form_id": "contact-form",'
    });

    expect(res.status).toBe(400);
    expect(res.body.success).toBe(false);
    expect(res.body.errorName).toBe('INVALID_JSON');
  });

  test('returns 404 NOT_FOUND for unknown routes', async () => {
    const { client } = createMockApp();
    const res = await client.get('/unknown-route');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.errorName).toBe('NOT_FOUND');
  });
});
