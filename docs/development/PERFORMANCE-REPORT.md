# Local performance report

Run from the frontend directory after building the backend and the Angular browser-test configuration and bringing up MongoDB and Mailpit. The harness refuses occupied test ports and uses a fixed guarded browser database. It prints only aggregate results and environment characteristics.

```powershell
$env:POINTPAL_BENCHMARK='1'
$env:POINTPAL_BROWSER_ENGINE='chromium'
$env:POINTPAL_BROWSER_CHANNEL='chrome'
node test/browser/run.cjs --grep='bounded local authentication benchmark'
```

The benchmark seeds four synthetic owners through the real signup and Mailpit verification flow. It warms health, profile and activity reads once before measuring 100 requests per read endpoint, in five batches of 20 in-flight requests. It measures credential and database writes sequentially. The signup workload adds eight synthetic requests. Every API request has a bounded timeout. The existing isolated test harness provides elevated fixture IP limits and all authorization controls remain enabled. Asynchronous SMTP time is outside the timed requests. The benchmark is opt-in and excluded from regression test totals.

Use measured environment figures and timings below only as a local engineering baseline. Four or eight write samples offer limited tail-latency evidence and do not establish maximum throughput, sustained load or production capacity.

## Measured local run

Windows build 10.0.26300, Intel Core i5-1235U (12 logical CPUs), 8 GiB RAM, Node 22.23.5, and MongoDB 8.0.38. The guarded database was reused. Before the final exercise the representative query-plan run counted 114 synthetic users and 530 audit rows. The benchmark used four synthetic account sessions and finished its fixture setup and measurement in 9.94 seconds. It measured 428 requests with zero HTTP errors.

| Operation | Requests | p50 ms | p95 ms | p99 ms | Provisional p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Liveness | 100 | 27.6 | 52.9 | 54.0 | 100 |
| Readiness | 100 | 44.2 | 68.5 | 76.4 | 500 |
| Profile read | 100 | 282.7 | 352.0 | 357.6 | 300 |
| Activity | 100 | 233.7 | 273.5 | 275.8 | 500 |
| Profile update | 4 | 71.5 | 81.6 | 81.6 | 500 |
| Login | 4 | 88.6 | 96.4 | 96.4 | 1000 |
| Refresh | 4 | 50.1 | 54.9 | 54.9 | 500 |
| Signup | 8 | 58.9 | 83.6 | 83.6 | 1000 |
| Password change | 4 | 144.6 | 169.7 | 169.7 | 1000 |
| Onboarding completion | 4 | 80.7 | 102.1 | 102.1 | 1000 |

The profile read missed its provisional target at 20 in-flight requests. The observed result does not establish a cause. Profile retrieval does multiple scoped reads after current-session validation. Repeat on representative hardware and profile those reads before changing authorization behavior or adding indexes.

Representative winning plans used the normalized email, token hash, family root ID and tenant/active outlet indexes. Activity and the pending outbox candidate scan used tenant/time and status/time indexes respectively, with a sort stage for the secondary ordering key. These were representative queries, not production plans. No new index was justified.

## Prompt 012B local integration (2026-12-12)

The integrated benchmark repeated the same bounded synthetic workload on the same local machine and Node version. It completed 428 requests in 8.446 seconds with zero errors. Profile reads measured 258.2 ms p50, 360.2 ms p95 and 367.8 ms p99. The prior p95 values were 352.0 ms in Prompt 012 and 384.2 ms in Prompt 012A. The provisional 300 ms target remains open. Fixture history and host load limit comparisons. The [integration report](ANGULAR-INTEGRATION-REPORT.md) includes percentiles for all operations.
