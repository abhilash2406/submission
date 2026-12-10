# Form Submissions REST API, 100k k6 Load Test & Apache Flink Live Aggregation

A production-oriented backend assignment implementation built with **Node.js (ES Modules)**, **Express**, **PostgreSQL**, **Sequelize**, **Zod**, **Grafana k6**, and **Apache Flink**.

---

## 1. Project Overview

This repository implements three integrated subsystems:
1. **Part 1 – REST API (`POST /submissions`, `GET /forms/:form_id/submissions`)**: Validates JSON submissions using Zod, stores records in PostgreSQL via Sequelize, enforces atomic concurrency-safe idempotency at the database constraint level, and serves paginated submissions (10 per page).
2. **Part 2 – Load Testing (`k6`)**: Executes **100,000** concurrent `POST /submissions` requests (**80,000** unique keys + **20,000** duplicate keys), verifies exact PostgreSQL row counts via SQL, and documents real measured throughput and latency in [docs/load-test-report.md](docs/load-test-report.md).
3. **Part 3 – Live Hourly Stream Aggregation (`Apache Flink`)**: Continuously ingests committed submissions from PostgreSQL (without Kafka), deduplicates overlap polls via checkpointed Flink keyed state, computes hourly tumbling-window counts per `form_id` using event time and watermarks, supports persistent filesystem checkpointing & crash recovery, and upserts live results back to PostgreSQL (`hourly_submission_aggregates`), exposed via `GET /analytics/hourly`.

---

## 2. Architecture & Modular Monolithic Design

The backend is structured as a **Modular Monolith** in pure JavaScript (ES Modules):
* **Separated Models (`src/model/`)**: Sequelize model definitions live in `src/model/` (`submission.model.js`, `analytics.model.js`, `index.js`) outside `src/modules/`.
* **Business Modules (`src/modules/`)**:
  * `submissions/`: Handles submission ingestion, idempotency conflict verification, and pagination.
  * `analytics/`: Reads live Flink-computed hourly window counts from PostgreSQL.
* **Strict Layering**:
  * `*.routes.js`: Express routes and Zod request validation middleware.
  * `*.controller.js`: HTTP request/response translation only (no business logic).
  * `*.service.js`: Business rules, payload equality checks, pagination math, and Sequelize ORM queries/transactions.
* **Cross-Cutting Concerns**:
  * `src/config/`: Startup environment validation (`dotenv` + Zod) and PostgreSQL connection pool.
  * `src/middleware/`: Zod validation middleware, 404 handler, safe global error mapper (never leaks secrets or raw SQL).
  * `src/flink/`: Java 17 Apache Flink streaming module (continuous PostgreSQL source, deduplicator, tumbling windows, idempotent upsert sink).

```mermaid
flowchart LR
    Client["Client / k6"] -->|"POST /submissions"| API["Express + Zod + Service"]
    API -->|"Atomic ON CONFLICT DO NOTHING"| PG_Sub[("PostgreSQL: submissions")]
    PG_Sub -->|"Checkpointed JDBC Poll + Overlap"| FlinkSrc["Flink PostgresSubmissionSource"]
    FlinkSrc -->|"KeyBy(id) ValueState Dedup"| Dedup["EventIdDeduplicator"]
    Dedup -->|"Event Time + Watermark"| Win["1h Tumbling Window + Live Trigger"]
    Win -->|"Idempotent UPSERT"| PG_Agg[("PostgreSQL: hourly_submission_aggregates")]
    PG_Agg -->|"GET /analytics/hourly"| Analytics["Express Analytics Module"]
    PG_Sub -->|"GET /forms/:form_id/submissions"| ReadAPI["Paginated Read Endpoint"]
```

---

## 3. Technology Stack

| Layer | Technology |
| :--- | :--- |
| **Runtime & Language** | Node.js `v24.15.0` (JavaScript, ES Modules) |
| **Web Framework** | Express `5.x` |
| **Database & ORM** | PostgreSQL `17.6`, Sequelize `6.x`, `pg`, `sequelize-cli` |
| **Validation** | Zod `4.x` |
| **Load Testing** | Grafana `k6 v2.4.0` |
| **Stream Processing** | Apache Flink `1.19.1` (Java 17, Maven `3.9.9`) |
| **Testing** | Jest (`--experimental-vm-modules`) + Node `http`/`fetch`, JUnit 5, Flink MiniCluster |

---

## 4. Project Structure

```text
load/
├── .env.example
├── .gitignore
├── .sequelizerc
├── jest.config.js
├── package.json
├── README.md
├── docs/
│   └── load-test-report.md
├── load-tests/
│   ├── key-generator.js
│   ├── submission-load-test.js
│   ├── verify-db.sql
│   └── k6-summary.json
├── src/
│   ├── app.js
│   ├── server.js
│   ├── config/
│   │   ├── database.js
│   │   ├── environment.js
│   │   ├── sequelize-cli.cjs
│   │   └── swagger.js
│   ├── db/
│   │   └── migrations/
│   │       ├── 202612090001-create-submissions.cjs
│   │       └── 202612090002-create-hourly-submission-aggregates.cjs
│   ├── model/
│   │   ├── index.js
│   │   ├── submission.model.js
│   │   └── analytics.model.js
│   ├── common/
│   │   ├── exceptions/
│   │   │   ├── badRequest.js
│   │   │   ├── conflict.js
│   │   │   └── notFound.js
│   │   └── response.js
│   ├── middleware/
│   │   ├── error.middleware.js
│   │   ├── not-found.middleware.js
│   │   ├── swagger-auth.middleware.js
│   │   └── validate.middleware.js
│   ├── utils/
│   │   ├── json.js
│   │   └── pagination.js
│   ├── routes/
│   │   └── index.js
│   ├── modules/
│   │   ├── submissions/
│   │   │   ├── submission.controller.js
│   │   │   ├── submission.routes.js
│   │   │   ├── submission.service.js
│   │   │   └── submission.validation.js
│   │   └── analytics/
│   │       ├── analytics.controller.js
│   │       ├── analytics.routes.js
│   │       ├── analytics.service.js
│   │       └── analytics.validation.js
│   └── flink/
│       ├── pom.xml
│       └── src/
│           ├── main/java/com/load/flink/
│           │   ├── config/FlinkJobConfig.java
│           │   ├── jobs/HourlySubmissionAggregationJob.java
│           │   ├── model/HourlyAggregationResult.java
│           │   ├── model/SubmissionEvent.java
│           │   ├── sinks/PostgresHourlyAggregateSink.java
│           │   ├── sources/EventIdDeduplicator.java
│           │   ├── sources/PostgresSubmissionSource.java
│           │   └── windows/
│           │       ├── HourlyCountAggregator.java
│           │       ├── HourlyWindowResultFunction.java
│           │       └── LiveHourlyWindowTrigger.java
│           └── test/java/com/load/flink/
│               ├── CheckpointRecoveryTest.java
│               └── HourlyAggregationPipelineTest.java
└── tests/
    ├── helpers/
    │   └── http-client.js
    ├── integration/
    │   └── submissions.api.test.js
    └── unit/
        ├── analytics.test.js
        ├── app-middleware.test.js
        ├── environment.test.js
        ├── idempotency.test.js
        ├── load-test-distribution.test.js
        ├── models.test.js
        ├── pagination.test.js
        ├── submission-validation.test.js
        └── swagger.test.js
```

---

## 5. Prerequisites & Installation

### Prerequisites
* **Node.js** >= 20 (tested with `v24.15.0`)
* **PostgreSQL** >= 14 (tested with `PostgreSQL 17.6`)
* **Grafana k6** (`winget install k6 --source winget` or `choco install k6`)
* **JDK 17** + **Apache Maven 3.9+** (for Apache Flink job & tests)

### Installation
```powershell
git clone <repo-url>
cd load
npm install
```

---

## 6. Environment Configuration

Copy `.env.example` to `.env` and fill in your local PostgreSQL credentials:
```powershell
Copy-Item .env.example .env
```

Key variables validated at startup by `src/config/environment.js` (using Zod):
* `PORT=3000`, `NODE_ENV=development`
* `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` (or `DATABASE_URL`)
* `DB_POOL_MAX=25`, `DB_POOL_MIN=2`
* `FLINK_CHECKPOINT_INTERVAL=60000`
* `SWAGGER_USERNAME`, `SWAGGER_PASSWORD` (required in `production` and `staging` to protect `/api-docs` and `/api-docs.json` via HTTP Basic Auth)

Security rules enforced:
* `.env` is excluded in `.gitignore`.
* Startup validation fails fast if required DB config is missing and **never prints secret values** in error messages or API responses.

---

## 7. Database Setup & Migrations

Ensure the PostgreSQL database exists (matching `DB_NAME` in `.env`, e.g. `load`):
```sql
CREATE DATABASE load;
```

Run versioned Sequelize migrations:
```powershell
npm run db:migrate
npm run db:migrate:status
```

### Schema Design
1. **`submissions`**:
   * `id` (`BIGINT` `BIGSERIAL` PK)
   * `form_id` (`VARCHAR(128) NOT NULL`)
   * `idempotency_key` (`VARCHAR(255) NOT NULL UNIQUE` — `uq_submissions_idempotency_key`)
   * `email` (`VARCHAR(320) NOT NULL`)
   * `data` (`JSONB NOT NULL`)
   * `created_at`, `updated_at` (`TIMESTAMPTZ NOT NULL DEFAULT NOW()`)
   * Indexes: `uq_submissions_idempotency_key` (`UNIQUE`), `idx_submissions_form_created_id` on `(form_id, created_at DESC, id DESC)` for paginated reads, and `idx_submissions_created_id` on `(created_at ASC, id ASC)` for Flink scans.
2. **`hourly_submission_aggregates`**:
   * Composite PK `(form_id, window_start)`, `window_end` (`TIMESTAMPTZ`), `submission_count` (`BIGINT`), `updated_at` (`TIMESTAMPTZ`).

---

## 8. Running the Application & API Endpoints

To serve the REST API and keep live hourly counts updating in `hourly_submission_aggregates`, run **both** processes in separate terminals:

* **Terminal 1 — REST API server** (`nodemon` auto-reload via `npm run dev`, or `npm start`):
  ```powershell
  npm start
  ```
* **Terminal 2 — Apache Flink live aggregation job** (continuously polls `submissions` and upserts into `hourly_submission_aggregates`; requires JDK 17 + Maven `mvn` on `PATH`):
  ```powershell
  npm run flink:start
  ```

> **Note**: `npm start` alone does not start Flink. `GET /analytics/hourly` reads from `hourly_submission_aggregates`, so it returns `results: []` until the Flink job is running.

Interactive OpenAPI documentation is generated from `@swagger` JSDoc annotations in route files (`src/modules/**/*.routes.js`):
* **Swagger UI**: `GET /api-docs`
* **OpenAPI JSON**: `GET /api-docs.json`
* Protected by `swaggerAuth` Basic Authentication when `NODE_ENV` is `production` or `staging`.

### 1. `POST /submissions`
Creates a submission or returns the existing submission when `idempotency_key` is replayed.

**Request**:
```json
{
  "form_id": "contact-form",
  "idempotency_key": "abc-123",
  "email": "user@example.com",
  "data": {
    "name": "John",
    "message": "Hello"
  }
}
```

**Response (`201 Created` on first insert)**:
```json
{
  "id": 1,
  "form_id": "contact-form",
  "idempotency_key": "abc-123",
  "email": "user@example.com",
  "data": {
    "name": "John",
    "message": "Hello"
  },
  "duplicate": false,
  "created_at": "2026-12-09T12:24:42.960Z",
  "updated_at": "2026-12-09T12:24:42.960Z"
}
```

**Idempotency & Conflict Behavior**:
* **Same `idempotency_key` + matching `(form_id, email, data)`** → Returns **`200 OK`** with the existing submission (`"duplicate": true`) and inserts **0** duplicate rows. JSONB object key ordering differences are handled via deep structural equality.
* **Same `idempotency_key` + different payload** → Returns **`409 Conflict`** (`IDEMPOTENCY_KEY_CONFLICT`) so accidental key reuse never corrupts or overwrites stored submissions.
* **Concurrency safety**: Implemented inside a Sequelize transaction using `INSERT ... ON CONFLICT DO NOTHING RETURNING *` backed by `uq_submissions_idempotency_key`. Concurrent requests with the same key wait on PostgreSQL's unique-index row lock rather than creating duplicates or aborting transactions.
* **Invalid input** (missing `form_id`, missing `idempotency_key`, invalid `email`, non-object `data`, malformed JSON) → **`400 Bad Request`**.

### 2. `GET /forms/:form_id/submissions?page=1`
Returns 10 records per page ordered newest-first.

**Response (`200 OK`)**:
```json
{
  "form_id": "contact-form",
  "page": 1,
  "limit": 10,
  "total": 20000,
  "totalPages": 2000,
  "submissions": [
    {
      "id": 79997,
      "form_id": "contact-form",
      "idempotency_key": "k6-100k-run1-sub-79996",
      "email": "user79996@loadtest.example.com",
      "data": { "name": "Load Test User 79996" },
      "created_at": "2026-12-09T12:25:28.813Z",
      "updated_at": "2026-12-09T12:25:28.813Z"
    }
  ]
}
```
* Invalid `page` (`0`, `-1`, `abc`, `1.5`, empty) → **`400 Bad Request`**.
* Unknown `form_id` or `page > totalPages` → **`200 OK`** with `submissions: []`.

### 3. `GET /analytics/hourly` & `GET /forms/:form_id/analytics/hourly`
Queries Flink-computed hourly counts from `hourly_submission_aggregates`:
```json
{
  "results": [
    {
      "form_id": "contact-form",
      "hour": "2026-12-09T12:00:00.000Z",
      "submission_count": 20000
    }
  ]
}
```

---

## 9. Executing Tests

```powershell
# Unit tests (Jest)
npm run test:unit

# Full Jest unit + PostgreSQL integration suite
# Uses isolated `jest-int-` prefixed rows so existing records remain intact
npm test

# Apache Flink unit, windowing, late-event, and checkpoint crash-recovery tests
npm run flink:test
# (equivalent to: mvn -f src/flink/pom.xml test)
```

---

## 10. k6 Load Testing & Actual Results

### How to Execute
1. Ensure `submissions` is empty if measuring a clean 80,000-row run.
2. Start the server (optionally disable per-request logs during load testing with `$env:LOG_REQUESTS="false"`): `npm start`
3. Run k6: `npm run load-test` (or `k6 run load-tests/submission-load-test.js`)
4. Verify PostgreSQL counts: `psql -h localhost -p 5432 -U postgres -d load -f load-tests/verify-db.sql`

### Measured Results (`k6 v2.4.0`, `50` VUs, `100,000` shared iterations)
* **Total Requests Sent**: `100,000`
* **Unique Created (`201`) / Stored in PostgreSQL**: `80,000` (`20,000` per form across 4 forms)
* **Duplicate Replays (`200`)**: `20,000` (`0` duplicate DB rows verified via SQL)
* **Unexpected Errors**: `0`
* **Duration**: `45.89 s`
* **Throughput**: `2,179.21 req/s`
* **Latency**: `avg = 22.75 ms`, `p50 = 21.52 ms`, `p95 = 30.27 ms`, `max = 193.71 ms`

Full report and hardware details: [docs/load-test-report.md](docs/load-test-report.md).

---

## 11. Apache Flink Live Aggregation, Checkpointing & Recovery

### Running the Flink Job
Run in a second terminal alongside the API server (`npm start` / `npm run dev`):
```powershell
npm run flink:start
# (equivalent to: mvn -f src/flink/pom.xml compile exec:exec)
```
*(Optional env overrides: `FLINK_POLL_INTERVAL_MS=500`, `FLINK_CHECKPOINT_INTERVAL=60000`, `FLINK_MAX_POLL_ITERATIONS` for bounded verification runs.)*

### PostgreSQL Integration Without Kafka
* **Design**: `PostgresSubmissionSource` polls `submissions` incrementally via `(created_at, id) > (?, ?)` (using `idx_submissions_created_id`), with a bounded overlap lookback window (`5s`) paired with `EventIdDeduplicator` (keyed `ValueState<Boolean>` with 24h TTL).
* **Why no Kafka**: `POST /submissions` already requires synchronous PostgreSQL persistence for `idempotency_key` enforcement, and Flink is the single streaming consumer. Reading committed rows from PostgreSQL avoids dual-write risks and unnecessary broker infrastructure.
* **Advantages**: Zero extra services; Flink only sees deduplicated committed submissions; handles out-of-order concurrent DB commits safely via overlap + keyed dedup.
* **Limitations**: Micro-batch polling latency (~500ms) rather than sub-100ms push; light periodic index scans on `submissions`.

### Streaming Concepts Applied
* **Event Time**: Extracted from `submissions.created_at`.
* **Processing Time**: Used optionally by `LiveHourlyWindowTrigger` (`250ms` coalescing) to emit live count updates during high-throughput bursts without waiting for the hour to end.
* **Watermarks**: `BoundedOutOfOrdernessWatermarks` (`10s`) with `5s` idleness detection.
* **Tumbling Windows**: Fixed non-overlapping 1-hour windows (`TumblingEventTimeWindows.of(Duration.ofHours(1))`) keyed by `form_id`.
* **Late-Arriving Events**: Windows stay open for `5 minutes` (`FLINK_ALLOWED_LATENESS_MS=300000`) after watermark passes window end so late events still update counts; events arriving beyond allowed lateness are routed to `LATE_EVENTS_TAG` side output.
* **State Management**: Incremental `HourlyCountAggregator` maintains only a `Long` counter per `(form_id, window_start)` pane, plus `EventIdDeduplicator` keyed state.

### Checkpointing, Crash Recovery & Processing Guarantees
* **Configuration**: `CheckpointingMode.EXACTLY_ONCE`, interval `FLINK_CHECKPOINT_INTERVAL` (default `60000ms`), `HashMapStateBackend`, persistent `FileSystemCheckpointStorage` (`RETAIN_ON_CANCELLATION`), and `RestartStrategies.fixedDelayRestart(3, 2s)`.
* **How State Is Saved & Restored**: Flink injects periodic checkpoint barriers from `PostgresSubmissionSource` (`CheckpointedFunction` storing `lastMaxCreatedAtMs`), through `EventIdDeduplicator` (`ValueState`), to the window accumulator (`AggregatingState`), persisting snapshots atomically to disk. On restart, Flink restores all operator state from the latest completed checkpoint and resumes polling from the checkpointed timestamp minus overlap.
* **Preventing Lost or Double-Counted Results**: Replayed pre-checkpoint rows are filtered by restored `EventIdDeduplicator` state; uncommitted post-checkpoint rows pass through into the restored window accumulator; and `PostgresHourlyAggregateSink` executes an idempotent `INSERT ... ON CONFLICT (form_id, window_start) DO UPDATE SET submission_count = EXCLUDED.submission_count`.
* **Actual Processing Guarantees**: Flink's internal operator state provides **exactly-once** state consistency, while the PostgreSQL JDBC source/sink boundary provides **at-least-once delivery with idempotent deduplication and idempotent upsert sink** (yielding **effectively-once final aggregate counts** in `hourly_submission_aggregates`, rather than 2PC XA transactions).
