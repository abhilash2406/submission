import http from 'k6/http';
import exec from 'k6/execution';
import { check } from 'k6';
import { Counter } from 'k6/metrics';
import { buildSubmissionRequest } from './key-generator.js';

const BASE_URL = __ENV.BASE_URL || 'http://127.0.0.1:3000';
const RUN_ID = __ENV.RUN_ID || 'k6-100k-run1';
const VUS = Number(__ENV.VUS || 50);
const TOTAL_ITERATIONS = 100000;

export const uniqueCreatedRequests = new Counter('unique_created_requests');
export const duplicateDetectedRequests = new Counter('duplicate_detected_requests');
export const unexpectedErrorRequests = new Counter('unexpected_error_requests');

http.setResponseCallback(http.expectedStatuses(200, 201));

export const options = {
  scenarios: {
    submissions_100k: {
      executor: 'shared-iterations',
      vus: VUS,
      iterations: TOTAL_ITERATIONS,
      maxDuration: '15m'
    }
  },
  thresholds: {
    http_req_failed: ['rate==0'],
    unique_created_requests: ['count==80000'],
    duplicate_detected_requests: ['count==20000'],
    unexpected_error_requests: ['count==0']
  }
};

const REQUEST_PARAMS = {
  headers: {
    'Content-Type': 'application/json'
  },
  tags: {
    endpoint: 'POST /submissions'
  }
};

export default function () {
  const iterationIndex = exec.scenario.iterationInTest;
  const { payload } = buildSubmissionRequest(iterationIndex, RUN_ID);

  const res = http.post(
    `${BASE_URL}/submissions`,
    JSON.stringify(payload),
    REQUEST_PARAMS
  );

  let parsedBody = null;
  if (res.status === 200 || res.status === 201) {
    try {
      parsedBody = res.json();
    } catch {
      parsedBody = null;
    }
  }

  const isValidCreated = res.status === 201 && parsedBody?.duplicate === false;
  const isValidDuplicate = res.status === 200 && parsedBody?.duplicate === true;

  if (isValidCreated) {
    uniqueCreatedRequests.add(1);
  } else if (isValidDuplicate) {
    duplicateDetectedRequests.add(1);
  } else {
    unexpectedErrorRequests.add(1);
  }

  check(res, {
    'status is 200 or 201': (r) => r.status === 200 || r.status === 201,
    'valid idempotency response shape': () => isValidCreated || isValidDuplicate
  });
}

export function handleSummary(data) {
  const totalReqs = data.metrics.http_reqs?.values?.count ?? 0;
  const durationSec = (data.state?.testRunDurationMs ?? 0) / 1000;
  const rps = data.metrics.http_reqs?.values?.rate ?? 0;
  const created = data.metrics.unique_created_requests?.values?.count ?? 0;
  const duplicates = data.metrics.duplicate_detected_requests?.values?.count ?? 0;
  const unexpectedErrors = data.metrics.unexpected_error_requests?.values?.count ?? 0;

  const summaryReport = {
    run_id: RUN_ID,
    vus: VUS,
    total_requests: totalReqs,
    unique_created_201: created,
    duplicate_replays_200: duplicates,
    unexpected_errors: unexpectedErrors,
    duration_seconds: Number(durationSec.toFixed(2)),
    throughput_rps: Number(rps.toFixed(2)),
    latency_ms: {
      avg: Number((data.metrics.http_req_duration?.values?.avg ?? 0).toFixed(2)),
      p50: Number((data.metrics.http_req_duration?.values?.med ?? 0).toFixed(2)),
      p95: Number((data.metrics.http_req_duration?.values?.['p(95)'] ?? 0).toFixed(2)),
      p99: Number((data.metrics.http_req_duration?.values?.['p(99)'] ?? 0).toFixed(2)),
      max: Number((data.metrics.http_req_duration?.values?.max ?? 0).toFixed(2))
    }
  };

  return {
    'load-tests/k6-summary.json': JSON.stringify(summaryReport, null, 2),
    stdout: `\n=== k6 100k Load Test Summary (${RUN_ID}) ===\n${JSON.stringify(summaryReport, null, 2)}\n`
  };
}
