import { describe, test, expect, beforeAll, beforeEach, afterAll } from '@jest/globals';
import { Op } from 'sequelize';
import { createApp } from '../../src/app.js';
import {
  getSequelize,
  testDatabaseConnection,
  closeDatabaseConnection
} from '../../src/config/database.js';
import Submission from '../../src/model/submission.model.js';
import { httpClient } from '../helpers/http-client.js';

const TEST_PREFIX = 'jest-int-';
const CONTACT_FORM = `${TEST_PREFIX}contact-form`;
const OTHER_FORM = `${TEST_PREFIX}other-form`;

let client;
let sequelize;

async function cleanIntegrationRows() {
  await Submission.destroy({
    where: {
      idempotency_key: {
        [Op.like]: `${TEST_PREFIX}%`
      }
    }
  });
}

describe('Submissions API PostgreSQL integration', () => {
  beforeAll(async () => {
    await testDatabaseConnection();
    sequelize = getSequelize();
    client = httpClient(createApp());
  });

  beforeEach(async () => {
    await cleanIntegrationRows();
  });

  afterAll(async () => {
    await cleanIntegrationRows();
    await closeDatabaseConnection();
  });

  test('POST /submissions persists valid submission in PostgreSQL and returns 201', async () => {
    const payload = {
      form_id: CONTACT_FORM,
      idempotency_key: `${TEST_PREFIX}valid-1`,
      email: 'user@example.com',
      data: { name: 'John', message: 'Hello' }
    };

    const res = await client.post('/submissions', { body: payload });
    expect(res.status).toBe(201);
    expect(typeof res.body.id).toBe('number');
    expect(res.body.form_id).toBe(CONTACT_FORM);
    expect(res.body.idempotency_key).toBe(`${TEST_PREFIX}valid-1`);
    expect(res.body.email).toBe('user@example.com');
    expect(res.body.data).toEqual({ name: 'John', message: 'Hello' });
    expect(res.body.duplicate).toBe(false);

    const count = await Submission.count({ where: { form_id: CONTACT_FORM } });
    expect(count).toBe(1);

    const stored = await Submission.findOne({
      where: { idempotency_key: `${TEST_PREFIX}valid-1` }
    });
    expect(stored).not.toBeNull();
    expect(stored.email).toBe('user@example.com');
    expect(stored.data).toEqual({ name: 'John', message: 'Hello' });
  });

  test('POST /submissions returns 400 for missing form_id, invalid email, and missing idempotency_key', async () => {
    const missingForm = await client.post('/submissions', {
      body: {
        idempotency_key: `${TEST_PREFIX}k-1`,
        email: 'user@example.com',
        data: { name: 'John' }
      }
    });
    expect(missingForm.status).toBe(400);

    const invalidEmail = await client.post('/submissions', {
      body: {
        form_id: CONTACT_FORM,
        idempotency_key: `${TEST_PREFIX}k-2`,
        email: 'invalid-email',
        data: { name: 'John' }
      }
    });
    expect(invalidEmail.status).toBe(400);

    const missingKey = await client.post('/submissions', {
      body: {
        form_id: CONTACT_FORM,
        email: 'user@example.com',
        data: { name: 'John' }
      }
    });
    expect(missingKey.status).toBe(400);

    expect(
      await Submission.count({
        where: { idempotency_key: { [Op.like]: `${TEST_PREFIX}%` } }
      })
    ).toBe(0);
  });

  test('POST /submissions deduplicates sequential duplicate idempotency_key and rejects mismatched reuse with 409', async () => {
    const payload = {
      form_id: CONTACT_FORM,
      idempotency_key: `${TEST_PREFIX}dup-1`,
      email: 'user@example.com',
      data: { name: 'John', message: 'Hello' }
    };

    const first = await client.post('/submissions', { body: payload });
    expect(first.status).toBe(201);

    const second = await client.post('/submissions', {
      body: {
        ...payload,
        data: { message: 'Hello', name: 'John' }
      }
    });
    expect(second.status).toBe(200);
    expect(second.body.id).toBe(first.body.id);
    expect(second.body.duplicate).toBe(true);

    const conflict = await client.post('/submissions', {
      body: {
        ...payload,
        data: { name: 'Different', message: 'Hello' }
      }
    });
    expect(conflict.status).toBe(409);
    expect(conflict.body.success).toBe(false);
    expect(conflict.body.errorName).toBe('IDEMPOTENCY_KEY_CONFLICT');

    expect(await Submission.count({ where: { form_id: CONTACT_FORM } })).toBe(1);
  });

  test('POST /submissions handles 25 concurrent duplicate requests atomically with exactly 1 DB record', async () => {
    const payload = {
      form_id: CONTACT_FORM,
      idempotency_key: `${TEST_PREFIX}concurrent-1`,
      email: 'concurrent@example.com',
      data: { name: 'Race Test', batch: 1 }
    };

    const responses = await Promise.all(
      Array.from({ length: 25 }, () => client.post('/submissions', { body: payload }))
    );

    const createdResponses = responses.filter((r) => r.status === 201);
    const duplicateResponses = responses.filter((r) => r.status === 200);
    const unexpectedResponses = responses.filter((r) => r.status !== 201 && r.status !== 200);

    expect(unexpectedResponses).toHaveLength(0);
    expect(createdResponses).toHaveLength(1);
    expect(duplicateResponses).toHaveLength(24);

    const uniqueIds = new Set(responses.map((r) => r.body.id));
    expect(uniqueIds.size).toBe(1);
    expect(await Submission.count({ where: { form_id: CONTACT_FORM } })).toBe(1);
  });

  test('GET /forms/:form_id/submissions paginates 10 per page, handles invalid pages and empty results', async () => {
    const baseTime = Date.UTC(2026, 11, 9, 10, 0, 0);
    const rows = [];
    for (let i = 1; i <= 25; i += 1) {
      rows.push({
        form_id: CONTACT_FORM,
        idempotency_key: `${TEST_PREFIX}page-key-${i}`,
        email: `user${i}@example.com`,
        data: { seq: i },
        created_at: new Date(baseTime + i * 1000),
        updated_at: new Date(baseTime + i * 1000)
      });
    }
    rows.push({
      form_id: OTHER_FORM,
      idempotency_key: `${TEST_PREFIX}other-key-1`,
      email: 'other@example.com',
      data: { seq: 1 }
    });

    await Submission.bulkCreate(rows);

    const page1 = await client.get(`/forms/${CONTACT_FORM}/submissions?page=1`);
    expect(page1.status).toBe(200);
    expect(page1.body.form_id).toBe(CONTACT_FORM);
    expect(page1.body.page).toBe(1);
    expect(page1.body.limit).toBe(10);
    expect(page1.body.total).toBe(25);
    expect(page1.body.totalPages).toBe(3);
    expect(page1.body.submissions).toHaveLength(10);
    expect(page1.body.submissions[0].data.seq).toBe(25);

    const page3 = await client.get(`/forms/${CONTACT_FORM}/submissions?page=3`);
    expect(page3.status).toBe(200);
    expect(page3.body.submissions).toHaveLength(5);
    expect(page3.body.submissions[4].data.seq).toBe(1);

    const page4 = await client.get(`/forms/${CONTACT_FORM}/submissions?page=4`);
    expect(page4.status).toBe(200);
    expect(page4.body.total).toBe(25);
    expect(page4.body.submissions).toEqual([]);

    const unknownForm = await client.get(`/forms/${TEST_PREFIX}missing-form/submissions?page=1`);
    expect(unknownForm.status).toBe(200);
    expect(unknownForm.body.total).toBe(0);
    expect(unknownForm.body.totalPages).toBe(0);
    expect(unknownForm.body.submissions).toEqual([]);

    const invalidPage = await client.get(`/forms/${CONTACT_FORM}/submissions?page=0`);
    expect(invalidPage.status).toBe(400);
    expect(invalidPage.body.success).toBe(false);
    expect(invalidPage.body.errorName).toBe('VALIDATION_ERROR');
  });
});
