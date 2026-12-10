-- 1. Total submissions stored in PostgreSQL (expected: 80000 for a clean 100k run)
SELECT COUNT(*) AS total_stored_submissions
FROM submissions;

-- 2. Distinct idempotency keys stored (must equal total_stored_submissions)
SELECT COUNT(DISTINCT idempotency_key) AS distinct_idempotency_keys
FROM submissions;

-- 3. Check for any duplicate idempotency keys (expected: 0 rows)
SELECT idempotency_key, COUNT(*) AS occurrences
FROM submissions
GROUP BY idempotency_key
HAVING COUNT(*) > 1;

-- 4. Breakdown by form_id (expected: 20000 per form across 4 forms)
SELECT form_id, COUNT(*) AS submission_count
FROM submissions
GROUP BY form_id
ORDER BY form_id;

-- 5. Verify time range of ingested submissions
SELECT
  MIN(created_at) AS first_submission_at,
  MAX(created_at) AS last_submission_at
FROM submissions;
