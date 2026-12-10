import { describe, test, expect } from '@jest/globals';
import { buildSubmissionRequest } from '../../load-tests/key-generator.js';

describe('k6 load test key generator', () => {
  test('produces exactly 80,000 unique and 20,000 duplicate identical payloads over 100,000 iterations', () => {
    const seenPayloads = new Map();
    let uniqueCount = 0;
    let duplicateCount = 0;

    for (let i = 0; i < 100000; i += 1) {
      const { isIntendedDuplicate, payload } = buildSubmissionRequest(i, 'verify-run');
      const serialized = JSON.stringify({
        form_id: payload.form_id,
        email: payload.email,
        data: payload.data
      });

      if (!seenPayloads.has(payload.idempotency_key)) {
        seenPayloads.set(payload.idempotency_key, serialized);
        uniqueCount += 1;
        expect(isIntendedDuplicate).toBe(false);
      } else {
        duplicateCount += 1;
        expect(isIntendedDuplicate).toBe(true);
        expect(seenPayloads.get(payload.idempotency_key)).toBe(serialized);
      }
    }

    expect(uniqueCount).toBe(80000);
    expect(duplicateCount).toBe(20000);
    expect(seenPayloads.size).toBe(80000);
  });
});
