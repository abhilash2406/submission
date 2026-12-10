import { describe, test, expect, afterEach, jest } from '@jest/globals';
import { createApp } from '../../src/app.js';
import {
  setSubmissionModel,
  resetSubmissionModel
} from '../../src/modules/submissions/submission.service.js';
import { isJsonDeepEqual } from '../../src/utils/json.js';
import { httpClient } from '../helpers/http-client.js';

function createInMemoryIdempotentApp() {
  const byKey = new Map();
  const mockModel = {
    sequelize: {
      transaction: jest.fn(async (fn) => fn({}))
    },
    bulkCreate: jest.fn(async ([payload]) => {
      if (byKey.has(payload.idempotency_key)) {
        return [{ id: null }];
      }
      const record = {
        id: byKey.size + 1,
        ...payload,
        created_at: new Date('2026-12-09T10:00:00Z'),
        updated_at: new Date('2026-12-09T10:00:00Z')
      };
      byKey.set(payload.idempotency_key, record);
      return [record];
    }),
    findOne: jest.fn(async ({ where }) => byKey.get(where.idempotency_key) || null)
  };

  setSubmissionModel(mockModel);
  return httpClient(createApp());
}

describe('Idempotency & JSONB deep comparison', () => {
  afterEach(() => {
    resetSubmissionModel();
  });

  test('isJsonDeepEqual handles reordered object keys as JSONB does', () => {
    expect(
      isJsonDeepEqual(
        { a: 1, nested: { x: true, y: 'hi' } },
        { nested: { y: 'hi', x: true }, a: 1 }
      )
    ).toBe(true);
    expect(isJsonDeepEqual({ items: [1, 2] }, { items: [2, 1] })).toBe(false);
    expect(isJsonDeepEqual({ a: 1 }, { a: 2 })).toBe(false);
  });

  test('returns 200 with existing record on duplicate idempotency_key and matching data', async () => {
    const client = createInMemoryIdempotentApp();
    const payload = {
      form_id: 'contact-form',
      idempotency_key: 'dup-key-1',
      email: 'user@example.com',
      data: { name: 'John', nested: { a: 1, b: 2 } }
    };

    const first = await client.post('/submissions', { body: payload });
    expect(first.status).toBe(201);
    expect(first.body.duplicate).toBe(false);

    const second = await client.post('/submissions', {
      body: {
        ...payload,
        data: { nested: { b: 2, a: 1 }, name: 'John' }
      }
    });
    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    expect(second.body.duplicate).toBe(true);
  });

  test('returns 409 Conflict when idempotency_key is reused with different data', async () => {
    const client = createInMemoryIdempotentApp();

    await client.post('/submissions', {
      body: {
        form_id: 'contact-form',
        idempotency_key: 'conflict-key-1',
        email: 'user@example.com',
        data: { name: 'John' }
      }
    });

    const conflict = await client.post('/submissions', {
      body: {
        form_id: 'contact-form',
        idempotency_key: 'conflict-key-1',
        email: 'user@example.com',
        data: { name: 'Jane' }
      }
    });

    expect(conflict.status).toBe(409);
    expect(conflict.body.success).toBe(false);
    expect(conflict.body.errorName).toBe('IDEMPOTENCY_KEY_CONFLICT');
  });
});
