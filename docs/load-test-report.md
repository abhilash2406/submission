# k6 Load Test Performance Report (100,000 Requests)

## 1. Test Objective
Verify the throughput, latency, error rate, and atomic idempotency correctness of `POST /submissions` under sustained concurrent load using **100,000 HTTP POST requests**:
* **80,000** unique submissions (expected to create 80,000 rows in PostgreSQL, returning `HTTP 201`).
* **20,000** duplicate submissions reusing previously generated `idempotency_key`s with identical payloads (expected to return `HTTP 200` with `duplicate: true` and insert **0** extra rows).
* **0** unexpected errors.

---

## 2. Environment, Hardware & Concurrency Configuration

| Component | Observed Configuration |
| :--- | :--- |
| **Operating System** | `Windows_NT 10.0.26300 x64` |
| **Processor** | `12th Gen Intel(R) Core(TM) i7-12650H` (16 logical processors) |
| **Memory** | `15.71 GB` RAM |
| **Runtime** | Node.js `v24.15.0` (Express `5.x`, Sequelize `6.x`) |
| **Database** | PostgreSQL `17.6` (`x86_64-windows`, `max_connections = 100`) |
| **DB Connection Pool** | `DB_POOL_MAX = 25`, `DB_POOL_MIN = 2` |
| **Load Tester** | Grafana `k6 v2.4.0` (`windows/amd64`, Go `1.26.11`) |
| **k6 Executor** | `shared-iterations` (`vus = 50`, `iterations = 100,000`) |
| **Target Endpoint** | `POST http://127.0.0.1:3000/submissions` |
| **Run Identifier** | `k6-100k-run1` |

---

## 3. Deterministic Request Distribution Design
To ensure reproducibility and concurrent duplicate contention rather than artificial end-of-test-only duplicates, [key-generator.js](../load-tests/key-generator.js) maps every global `iterationInTest` (`0 .. 99,999`) deterministically across 20,000 5-request blocks:
* Iterations `0, 1, 2, 3` in each block generate 4 distinct keys (`80,000` unique keys total across 4 form types: `contact-form`, `feedback-form`, `support-form`, `newsletter-form`).
* Iteration `4` in each block reuses `block * 4` (`20,000` duplicate keys total) with the exact same `form_id`, `email`, and `data` payload.
* Pre-run unit verification (`tests/unit/load-test-distribution.test.js`) proved `80,000` unique keys and `20,000` exact duplicate payloads across all `100,000` iterations.

---

## 4. Measured k6 Results

Source artifact: [k6-summary.json](../load-tests/k6-summary.json)

| Metric | Measured Value | Target / Expected | Status |
| :--- | :--- | :--- | :--- |
| **Total HTTP Requests** | `100,000` | `100,000` | Pass |
| **Unique Created (`HTTP 201`)** | `80,000` | `80,000` | Pass |
| **Duplicate Replays (`HTTP 200`)** | `20,000` | `20,000` | Pass |
| **Unexpected Errors** | `0` (`0.00%` failed) | `0` | Pass |
| **Total Test Duration** | `45.89 s` | — | — |
| **Throughput** | `2,179.21 req/s` | — | — |
| **Avg Latency** | `22.75 ms` | — | — |
| **Median Latency (`p50`)** | `21.52 ms` | — | — |
| **`p95` Latency** | `30.27 ms` | — | — |
| **Max Latency** | `193.71 ms` | — | — |

> **Measurement note**: `p99` reported `0` in `k6-summary.json` because `k6`'s default `summaryTrendStats` tracks `avg`, `min`, `med`, `p(90)`, `p(95)`, and `max` unless `p(99)` is explicitly enabled in `options.summaryTrendStats`.

---

## 5. PostgreSQL Database Verification Results

Executed SQL queries from [verify-db.sql](../load-tests/verify-db.sql) immediately after the load test completed:

| Verification Query | Actual Database Output | Expected |
| :--- | :--- | :--- |
| `SELECT COUNT(*) FROM submissions` | `80000` | `80000` |
| `SELECT COUNT(DISTINCT idempotency_key) FROM submissions` | `80000` | `80000` |
| `GROUP BY idempotency_key HAVING COUNT(*) > 1` | `0 rows` | `0 rows` |
| `GROUP BY form_id` breakdown | `contact-form`: `20000`<br>`feedback-form`: `20000`<br>`newsletter-form`: `20000`<br>`support-form`: `20000` | `20000` per form |
| Insertion window (`MIN(created_at)` .. `MAX(created_at)`) | `2026-12-09T12:24:42.960Z` .. `2026-12-09T12:25:28.813Z` | ~45.9s window |

Paginated read check against the populated 80,000-row table via `SubmissionService.listSubmissionsByForm({ formId: 'contact-form', page: 1 })` returned `total: 20000`, `totalPages: 2000`, and `10` rows.

---

## 6. How to Reproduce

1. Ensure the `submissions` table is empty (if comparing exact row count `80,000`):
   ```sql
   TRUNCATE TABLE submissions RESTART IDENTITY;
   ```
2. Start the backend server from `c:\Users\abhil\Downloads\load`:
   ```powershell
   npm start
   ```
3. In a second terminal from `c:\Users\abhil\Downloads\load`, run:
   ```powershell
   k6 run load-tests/submission-load-test.js
   ```
4. Verify PostgreSQL counts with [verify-db.sql](../load-tests/verify-db.sql):
   ```powershell
   psql -h localhost -p 5432 -U postgres -d load -f load-tests/verify-db.sql
   ```
