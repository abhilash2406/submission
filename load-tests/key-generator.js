const FORMS = ['contact-form', 'feedback-form', 'support-form', 'newsletter-form'];
const TOPICS = ['billing', 'onboarding', 'feature-request', 'bug-report', 'general'];

/**
 * Maps global iteration index `0 .. 99,999` deterministically to a key index `0 .. 79,999`:
 * Every block of 5 iterations produces 4 unique keys (`offset 0..3`) and 1 duplicate (`offset 4` -> `block * 4`).
 * Over 100,000 iterations (20,000 blocks): 80,000 unique keys + 20,000 concurrent duplicate keys.
 *
 * @param {number} iterationIndex
 * @returns {{ keyIndex: number, isIntendedDuplicate: boolean }}
 */
export function resolveKeyIndex(iterationIndex) {
  const block = Math.floor(iterationIndex / 5);
  const offset = iterationIndex % 5;

  if (offset < 4) {
    return {
      keyIndex: block * 4 + offset,
      isIntendedDuplicate: false
    };
  }

  return {
    keyIndex: block * 4,
    isIntendedDuplicate: true
  };
}

/**
 * Generates a realistic, deterministic submission payload strictly from `keyIndex` and `runId`
 * so duplicate iterations send the exact same payload as the original request.
 *
 * @param {number} iterationIndex
 * @param {string} [runId='k6-100k-run1']
 */
export function buildSubmissionRequest(iterationIndex, runId = 'k6-100k-run1') {
  const { keyIndex, isIntendedDuplicate } = resolveKeyIndex(iterationIndex);
  const formId = FORMS[keyIndex % FORMS.length];
  const topic = TOPICS[keyIndex % TOPICS.length];

  return {
    keyIndex,
    isIntendedDuplicate,
    payload: {
      form_id: formId,
      idempotency_key: `${runId}-sub-${keyIndex}`,
      email: `user${keyIndex}@loadtest.example.com`,
      data: {
        name: `Load Test User ${keyIndex}`,
        topic,
        priority: (keyIndex % 3) + 1,
        message: `Deterministic submission payload for key ${keyIndex}`
      }
    }
  };
}
