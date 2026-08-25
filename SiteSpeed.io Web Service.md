# SiteSpeed Web Service - Requirements

## 1. Purpose

The SiteSpeed Web Service shall provide a REST API for defining reusable SiteSpeed.io tasks, executing performance tests, storing historical results in MongoDB, and retrieving summarized or detailed results.

The system shall use the following core model:

```text
Task
 |
 +-- Result 1
 +-- Result 2
 +-- Result 3
```

A `Task` defines what and how to test.

A `Result` represents one execution of that Task.

Creating or updating a Task shall automatically enqueue a new Result execution.

---

# 2. Core Concepts

## 2.1 Task

A Task represents a reusable SiteSpeed.io test definition.

A Task shall contain:

```text
id
name
url
configuration
createdAt
updatedAt
deletedAt
```

Example:

```json
{
  "id": "task_123",
  "name": "Homepage",
  "url": "https://example.com",
  "configuration": {
    "browser": "chrome",
    "iterations": 3,
    "profile": "desktop",
    "visualMetrics": true
  },
  "createdAt": "2026-08-21T10:00:00Z",
  "updatedAt": "2026-08-21T10:00:00Z"
}
```

Tasks shall be reusable.

The service shall preserve Result history when a Task is updated.

---

## 2.2 Result

A Result represents one execution of a Task.

A Result shall contain:

```text
id
taskId
status

createdAt
startedAt
completedAt

configuration
environment

summary
statistics
runs
artifacts

error
```

A Result shall capture the resolved Task configuration used for that execution.

A Result shall not contain a top-level `metrics` field. Detailed measurements shall be retained by each Run.

Changing the Task later shall not modify previous Results.

---

## 2.3 Run

Each Result may contain multiple SiteSpeed.io/Browsertime iterations.

Example:

```text
Result
 |
 +-- Run 1
 +-- Run 2
 +-- Run 3
 |
 +-- Summary
```

Each Run shall retain its own measurements.

The Result summary shall contain aggregate values calculated from successful Runs.

---

# 3. API Endpoints

The service shall expose the following API.

| Method | Endpoint | Description |
| --- | --- | --- |
| GET | `/health/live` | Liveness check |
| GET | `/health/ready` | MongoDB readiness check |
| GET | `/tasks` | SiteSpeed task list (`lastres`, `runs` supported) |
| POST | `/tasks` | Create a task and enqueue its first result |
| GET | `/tasks/results` | Global result list (`from`, `to`, `full`, `runs`) |
| GET | `/tasks/:taskId` | Get a task (`lastres`, `runs` supported) |
| PATCH | `/tasks/:taskId` | Update a task and enqueue a new result |
| DELETE | `/tasks/:taskId` | Soft-delete task and return `204` |
| GET | `/tasks/:taskId/results` | Task result history (`from`, `to`, `full`, `runs`) |
| GET | `/tasks/:taskId/results/:resultId` | Get a result (`full`, `runs` supported) |

No `/v1` prefix is required.

---

# 4. Health API

## 4.1 GET `/health/live`

The endpoint shall indicate whether the application process is running.

It shall not depend on MongoDB or SiteSpeed.io execution availability.

Successful response:

```http
200 OK
```

Example:

```json
{
  "status": "ok"
}
```

The endpoint should be suitable for container liveness probes.

---

## 4.2 GET `/health/ready`

The endpoint shall indicate whether the service is ready to handle API requests.

At minimum, MongoDB connectivity shall be checked.

Successful response:

```http
200 OK
```

Example:

```json
{
  "status": "ready"
}
```

When MongoDB is unavailable:

```http
503 Service Unavailable
```

Example:

```json
{
  "status": "not_ready"
}
```

---

# 5. GET `/tasks`

Returns all active SiteSpeed Tasks.

Soft-deleted Tasks shall not be returned by default.

Example:

```http
GET /tasks
```

Response:

```json
[
  {
    "id": "task_123",
    "name": "Homepage",
    "url": "https://example.com",
    "configuration": {
      "browser": "chrome",
      "iterations": 3
    },
    "createdAt": "2026-08-21T10:00:00Z",
    "updatedAt": "2026-08-21T10:00:00Z"
  }
]
```

---

## 5.1 `lastres`

The endpoint shall support:

```http
GET /tasks?lastres=true
```

When `lastres=true`, each Task shall include its latest Result.

Example:

```json
[
  {
    "id": "task_123",
    "name": "Homepage",
    "url": "https://example.com",

    "lastResult": {
      "id": "result_456",
      "status": "completed",
      "createdAt": "2026-08-21T10:05:00Z",

      "summary": {
        "lcp": 1410,
        "cls": 0.03,
        "fcp": 810,
        "ttfb": 310
      }
    }
  }
]
```

When `lastres` is omitted or false, Result data shall not be loaded.

---

# 6. POST `/tasks`

Creates a new Task.

Example:

```http
POST /tasks
Content-Type: application/json
```

Request:

```json
{
  "name": "Homepage",
  "url": "https://example.com",

  "configuration": {
    "browser": "chrome",
    "iterations": 3,

    "viewport": {
      "width": 1365,
      "height": 768
    },

    "visualMetrics": true,
    "har": true,
    "screenshot": true
  }
}
```

The API shall:

1. Validate the Task.
2. Persist the Task.
3. Create a Result in `queued` state.
4. Enqueue the Result for SiteSpeed.io execution.
5. Return the created Task.

Response:

```http
201 Created
```

Example:

```json
{
  "id": "task_123",
  "name": "Homepage",
  "url": "https://example.com",

  "configuration": {
    "browser": "chrome",
    "iterations": 3
  },

  "createdAt": "2026-08-21T10:00:00Z",
  "updatedAt": "2026-08-21T10:00:00Z"
}
```

The API shall not wait for SiteSpeed.io execution to complete.

---

# 7. GET `/tasks/:taskId`

Returns a single Task.

Example:

```http
GET /tasks/task_123
```

Response:

```json
{
  "id": "task_123",
  "name": "Homepage",
  "url": "https://example.com",
  "configuration": {
    "browser": "chrome",
    "iterations": 3
  }
}
```

If the Task does not exist:

```http
404 Not Found
```

---

## 7.1 `lastres`

The endpoint shall support:

```http
GET /tasks/task_123?lastres=true
```

The response shall include the latest Result summary.

Example:

```json
{
  "id": "task_123",
  "name": "Homepage",
  "url": "https://example.com",

  "lastResult": {
    "id": "result_456",
    "status": "completed",

    "summary": {
      "lcp": 1410,
      "cls": 0.03,
      "inp": 118,
      "tbt": 85
    }
  }
}
```

---

# 8. PATCH `/tasks/:taskId`

Updates an existing Task.

Only provided fields shall be changed.

Example:

```http
PATCH /tasks/task_123
```

Request:

```json
{
  "configuration": {
    "iterations": 5
  }
}
```

The API shall:

1. Load the existing Task.
2. Apply supplied changes.
3. Validate the resulting Task.
4. Persist the update.
5. Create a new Result.
6. Enqueue that Result for execution.

A PATCH therefore performs:

```text
Update Task
+
Run Task again
```

Previous Results shall remain unchanged.

Response:

```http
200 OK
```

The updated Task shall be returned.

---

# 9. DELETE `/tasks/:taskId`

Deletes a Task logically.

Example:

```http
DELETE /tasks/task_123
```

The API shall perform a soft delete.

Example internal state:

```json
{
  "deletedAt": "2026-08-21T11:00:00Z"
}
```

Historical Results shall not be deleted.

Response:

```http
204 No Content
```

No response body shall be returned.

---

# 10. GET `/tasks/results`

Returns Results across all Tasks.

Example:

```http
GET /tasks/results
```

By default, the API should return lightweight Result representations.

Example:

```json
[
  {
    "id": "result_456",
    "taskId": "task_123",
    "status": "completed",
    "createdAt": "2026-08-21T10:05:00Z",

    "summary": {
      "lcp": 1410,
      "cls": 0.03,
      "fcp": 810,
      "ttfb": 310
    }
  }
]
```

---

# 11. Result Date Filtering

Both Result-list endpoints shall support:

```text
from
to
```

Applicable endpoints:

```http
GET /tasks/results
GET /tasks/:taskId/results
```

Example:

```http
GET /tasks/results?from=2026-08-01T00:00:00Z&to=2026-08-21T23:59:59Z
```

`from` shall be inclusive.

`to` shall be inclusive.

The filtering field shall be the Result creation timestamp unless changed explicitly by the API contract.

---

# 12. `full` and `runs` Query Parameters

Result endpoints shall support:

```text
full
runs
```

Default:

```text
full=false
runs=false
```

When `full=false` and `runs=false`, the response shall contain Result metadata and summary information only.

When:

```http
?full=true
```

the API shall include aggregate statistics, configuration, environment, and artifact metadata. Per-Run measurements shall be included only when `runs=true`.

The Result shall not expose a top-level `metrics` field. Detailed metric groups shall be retained under each `Run`.

When:

```http
?runs=true
```

the response shall include `runs[]`. This option is disabled by default because the Result `summary` already contains aggregate values. `runs=true` may be used with or without `full=true`.

Large artifact content shall not be embedded directly.

---

# 13. GET `/tasks/:taskId/results`

Returns Result history for one Task.

Example:

```http
GET /tasks/task_123/results
```

Default response:

```json
[
  {
    "id": "result_456",
    "status": "completed",
    "createdAt": "2026-08-21T10:05:00Z",

    "summary": {
      "lcp": 1410,
      "cls": 0.03,
      "fcp": 810,
      "ttfb": 310,
      "requests": 83,
      "transferSize": 2784301
    }
  }
]
```

The endpoint shall support:

```text
from
to
full
runs
```

Example:

```http
GET /tasks/task_123/results?from=2026-08-01T00:00:00Z&full=true&runs=true
```

---

# 14. GET `/tasks/:taskId/results/:resultId`

Returns one Result belonging to the specified Task.

Example:

```http
GET /tasks/task_123/results/result_456
```

The API shall verify that the Result belongs to the specified Task.

If either does not exist or the relationship is invalid:

```http
404 Not Found
```

---

# 15. Default Result Response

By default:

```http
GET /tasks/task_123/results/result_456
```

shall return the normalized Result summary.

Example:

```json
{
  "id": "result_456",
  "taskId": "task_123",

  "status": "completed",

  "createdAt": "2026-08-21T10:05:00Z",
  "startedAt": "2026-08-21T10:05:02Z",
  "completedAt": "2026-08-21T10:05:42Z",

  "summary": {
    "lcp": 1410,
    "cls": 0.03,
    "inp": 118,
    "tbt": 85,
    "fcp": 810,
    "ttfb": 310,
    "speedIndex": 1210,
    "pageLoadTime": 1810,
    "fullyLoaded": 2140,
    "requests": 83,
    "transferSize": 2784301,
    "thirdPartyTransferSize": 640221
  }
}
```

---

# 16. Full Result Response

When:

```http
GET /tasks/task_123/results/result_456?full=true&runs=true
```

the response shall include:

```text
Result metadata
Execution configuration
Environment

Aggregate summary
Aggregate statistics

Runs with per-iteration measurements when `runs=true`
Artifact metadata
```

Example structure:

```json
{
  "id": "result_456",
  "taskId": "task_123",

  "status": "completed",

  "configuration": {},
  "environment": {},

  "summary": {
    "lcp": 1410,
    "ttfb": 310
  },

  "statistics": {
    "lcp": {
      "median": 1410,
      "mean": 1403,
      "min": 1320,
      "max": 1480
    }
  },

  "runs": [
    {
      "iteration": 1,
      "status": "completed",
      "summary": {
        "lcp": 1410,
        "ttfb": 310
      },
      "metrics": {
        "performance": {},
        "page": {},
        "core": {},
        "extended": {},
        "additional": {}
      }
    }
  ],

  "artifacts": []
}
```

HAR, video, screenshots, traces, and other large artifact contents shall not be embedded directly.

---

# 17. Result Status

A Result shall support:

```text
queued
running
completed
failed
cancelled
```

Lifecycle:

```text
queued
   |
   v
running
   |
   +----> completed
   |
   +----> failed
   |
   +----> cancelled
```

A Result shall expose:

```text
createdAt
startedAt
completedAt
```

where applicable.

---

# 18. Result Execution Configuration

Each Result shall contain an immutable snapshot of the Task configuration used for that execution.

Example:

```json
{
  "configuration": {
    "browser": "chrome",
    "iterations": 3,

    "viewport": {
      "width": 1365,
      "height": 768
    },

    "connectivity": {
      "profile": "4g"
    }
  }
}
```

Changing the Task configuration shall not change historical Result configuration.

---

# 19. SiteSpeed Iterations

A Result shall support one or more SiteSpeed.io/Browsertime iterations.

Example:

```text
iterations = 3

Run 1
Run 2
Run 3
```

Every Run shall retain its own measurements.

Recommended structure:

```json
{
  "iteration": 1,

  "core": {},
  "navigation": {},
  "visual": {},
  "cpu": {},
  "network": {},
  "dom": {}
}
```

---

# 20. Core Metrics

The Result shall normalize the following primary metrics:

```text
lcp
cls
inp
tbt
fcp
ttfb

speedIndex
pageLoadTime
fullyLoaded

requests
transferSize
thirdPartyTransferSize
```

Timing values shall use milliseconds.

Size values shall use bytes.

CLS shall retain its native numeric value.

Missing metrics shall be `null` or omitted.

Missing metrics shall never be represented as zero.

---

# 21. Extended Navigation Metrics

The service should retain:

```text
firstPaint

domInteractive
domContentLoaded

backEndTime
serverResponseTime

redirectTime
dnsTime
connectTime
sslTime
responseTime
```

---

# 22. Visual Metrics

When enabled, the service should retain:

```text
firstVisualChange
lastVisualChange

visualComplete
visualComplete85
visualComplete90
visualComplete95
visualComplete99

visualReadiness

perceptualSpeedIndex
```

Visual metrics shall be optional.

---

# 23. CPU Metrics

The service should support:

```text
longTaskCount
longTaskTotalDuration
totalBlockingTime
maxPotentialFID
```

Diagnostic execution may additionally collect:

```text
scriptDuration
taskDuration
layoutDuration
styleRecalculationDuration
renderingDuration
paintingDuration
```

---

# 24. Request Metrics

Network request statistics should be grouped by resource type.

Example:

```json
{
  "requests": {
    "total": 83,
    "html": 4,
    "javascript": 21,
    "css": 7,
    "image": 31,
    "font": 6,
    "other": 14
  }
}
```

Supported categories should include:

```text
html
javascript
css
image
font
json
xml
media
other
```

---

# 25. Transfer Size Metrics

Transfer size shall be stored in bytes.

Example:

```json
{
  "transferSize": {
    "total": 2784301,
    "html": 62341,
    "javascript": 841220,
    "css": 182430,
    "image": 1392240,
    "font": 241730
  }
}
```

---

# 26. Content Size Metrics

Decoded content size should be stored independently from transfer size.

Example:

```json
{
  "contentSize": {
    "total": 4850100,
    "javascript": 1840000,
    "css": 310000
  }
}
```

The service shall not treat `contentSize` and `transferSize` as equivalent metrics.

---

# 27. Third-party Metrics

The Result should contain:

```text
thirdPartyRequestCount
thirdPartyTransferSize
```

Detailed Results may also contain per-domain information.

Example:

```json
{
  "thirdParty": {
    "requests": 14,
    "transferSize": 640221,

    "domains": [
      {
        "domain": "www.google-analytics.com",
        "requests": 4,
        "transferSize": 94210
      }
    ]
  }
}
```

---

# 28. DOM Metrics

Extended Result data should support:

```text
domElementCount
domDepth
iframeCount
scriptCount
stylesheetCount
imageCount
fontCount
```

---

# 29. Browser Performance Metrics

When available, the service may retain browser-specific performance metrics such as:

```text
JSHeapUsedSize
JSHeapTotalSize

Nodes
Documents
Frames

LayoutCount
RecalcStyleCount

ScriptDuration
TaskDuration
LayoutDuration
```

These shall be considered Extended or Diagnostic metrics.

They shall not be required for all browsers.

---

# 30. Aggregate Statistics

When multiple Runs exist, statistics shall be calculated across successful Runs.

Required statistics:

```text
median
mean
min
max
```

Example:

```json
{
  "lcp": {
    "median": 1410,
    "mean": 1403,
    "min": 1320,
    "max": 1480
  }
}
```

Median shall be the default value exposed through Result summaries. The aggregate median shall not be duplicated in a top-level Result `metrics` field; per-Run measurements remain available in `runs[].metrics`.

The design should allow future support for:

```text
standardDeviation
p50
p75
p90
p95
p99
```

---

# 31. Failed Iterations

A failed Run shall not necessarily fail the entire Result.

Example:

```text
Run 1   completed
Run 2   failed
Run 3   completed
```

The Result shall retain:

```text
requestedRuns
successfulRuns
failedRuns
```

Only successful Runs containing valid metric values shall participate in aggregate calculations.

---

# 32. Result Completeness

Execution status and result completeness should be separate concepts.

Recommended completeness values:

```text
complete
partial
failed
```

Example:

```json
{
  "status": "completed",
  "resultState": "partial",

  "runSummary": {
    "requested": 3,
    "successful": 2,
    "failed": 1
  }
}
```

---

# 33. User Timing

The service should support User Timing values generated by the tested application.

For example:

```javascript
performance.mark("product-loaded");
performance.measure("product-ready");
```

Normalized Result:

```json
{
  "userTimings": {
    "productLoaded": 850,
    "productReady": 1210
  }
}
```

Dynamic User Timing names shall be supported.

---

# 34. Custom Metrics

The Result model shall support custom metrics produced by Browsertime scripts or future SiteSpeed.io extensions.

Example:

```json
{
  "customMetrics": {
    "reactHydrationTime": 430,
    "productCount": 24
  }
}
```

Adding a new custom metric shall not require a MongoDB schema migration.

---

# 35. Artifacts

SiteSpeed.io may produce:

```text
HAR
Screenshot
Filmstrip
Video

Chrome trace
CPU profile
Coverage

Raw Browsertime result
Raw SiteSpeed.io result
```

Potentially large artifacts shall not be embedded directly into the MongoDB Result document.

A Result shall store artifact metadata instead.

Example:

```json
{
  "artifacts": [
    {
      "type": "har",
      "contentType": "application/json",
      "size": 3812031,
      "storageKey": "tasks/task_123/results/result_456/network.har"
    }
  ]
}
```

---

# 36. Artifact Storage

Artifact storage shall be abstracted from the Result domain.

Recommended abstraction:

```text
IArtifactStorage
```

The initial implementation may use:

```text
Local filesystem
```

Future implementations should be able to support:

```text
Azure Blob Storage
S3-compatible storage
```

without changing the public API contract.

---

# 37. Raw SiteSpeed.io Results

Raw SiteSpeed.io and Browsertime output should be retained as diagnostic artifacts where practical.

Raw SiteSpeed.io output shall not become the public API contract.

The service shall normalize SiteSpeed.io output through an internal parser.

Recommended flow:

```text
SiteSpeed.io
      |
      v
Raw output
      |
      v
SiteSpeedResultParser
      |
      v
Normalized Result
```

This isolates the public API from changes in SiteSpeed.io or Browsertime result formats.

---

# 38. Metric Extensibility

Not every SiteSpeed.io metric shall require a strongly typed database property.

The normalized per-Run model should support:

```text
core
extended
additional
```

Example:

```json
{
  "summary": {
    "lcp": 123
  },
  "statistics": {
    "lcp": {
      "median": 123,
      "mean": 123,
      "min": 123,
      "max": 123
    }
  },
  "runs": [
    {
      "iteration": 1,
      "metrics": {
        "core": {},
        "extended": {},
        "additional": {
          "futureMetric": 123
        }
      }
    }
  ]
}
```

This allows newer SiteSpeed.io/Browsertime versions to introduce additional per-Run metrics without immediately changing the persistent schema. The Result itself exposes aggregate values through `summary` and `statistics`, not through `result.metrics`.

---

# 39. Diagnostic Mode

Optional diagnostic execution may collect:

```text
Chrome performance metrics
Chrome trace
CPU profile

JavaScript coverage
CSS coverage

individual network requests
waterfall data

video
filmstrip
additional screenshots
```

Diagnostic features shall not be required for a standard Result.

Features that significantly affect browser execution should be disabled in normal performance testing by default.

---

# 40. MongoDB Data Model

The recommended MongoDB collections are:

```text
tasks
results
```

Artifacts shall be stored outside the main MongoDB Result documents.

---

## 40.1 Tasks Collection

Conceptual structure:

```json
{
  "_id": "task_123",

  "name": "Homepage",
  "url": "https://example.com",

  "configuration": {},

  "createdAt": "...",
  "updatedAt": "...",
  "deletedAt": null
}
```

Recommended indexes:

```text
deletedAt
createdAt
url
```

---

## 40.2 Results Collection

Conceptual structure:

```json
{
  "_id": "result_456",
  "taskId": "task_123",

  "status": "completed",

  "configuration": {},
  "environment": {},

  "summary": {
    "lcp": 1410,
    "ttfb": 310
  },

  "statistics": {},

  "runs": [],

  "artifacts": [],

  "createdAt": "...",
  "startedAt": "...",
  "completedAt": "..."
}
```

Results shall not be embedded inside Task documents.

Task result histories may grow indefinitely, so Results shall be persisted independently.

Recommended indexes:

```text
taskId
createdAt
status

(taskId, createdAt)
```

---

# 41. Queue Model

Creating or updating a Task shall create a Result immediately.

Execution flow:

```text
POST / PATCH Task
        |
        v
Persist Task
        |
        v
Create Result
status = queued
        |
        v
Execution Queue
        |
        v
Worker
        |
        v
SiteSpeed.io
        |
        v
Parse Result
        |
        v
Persist Normalized Result
```

The HTTP request shall not remain open while SiteSpeed.io executes.

---

# 42. Worker Requirements

The worker shall:

1. Dequeue a Result.
2. Mark it as `running`.
3. Load the immutable execution configuration.
4. Execute SiteSpeed.io.
5. Collect SiteSpeed.io/Browsertime output.
6. Parse metrics.
7. Store artifacts.
8. Calculate aggregate statistics.
9. Persist the normalized Result.
10. Mark the Result as `completed`.

If execution fails, the worker shall mark:

```text
status = failed
```

and persist structured error information.

---

# 43. Error Model

Errors shall use machine-readable codes.

Examples:

```text
BROWSER_START_FAILED
NAVIGATION_FAILED
NAVIGATION_TIMEOUT
SITESPEED_EXECUTION_FAILED
RESULT_PARSE_FAILED
MONGODB_ERROR
ARTIFACT_STORAGE_FAILED
```

Example:

```json
{
  "error": {
    "code": "NAVIGATION_TIMEOUT",
    "message": "Navigation exceeded the configured timeout."
  }
}
```

Internal stack traces shall not be returned through the public API.

---

# 44. HTTP Error Responses

The API should use standard HTTP semantics.

```text
400  Invalid request
404  Task or Result not found
409  Conflict where applicable
500  Internal service error
503  Service not ready
```

Task creation:

```text
201 Created
```

Successful Task deletion:

```text
204 No Content
```

---

# 45. Execution Environment

Each Result shall record the relevant execution environment.

Recommended fields:

```text
serviceVersion

sitespeedVersion
browsertimeVersion

browserName
browserVersion

operatingSystem

viewport
networkProfile
```

Example:

```json
{
  "environment": {
    "serviceVersion": "1.0.0",
    "sitespeedVersion": "...",
    "browsertimeVersion": "...",
    "browserName": "chrome",
    "browserVersion": "..."
  }
}
```

This information shall remain immutable for historical Results.

---

# 46. Default and Full Responses

Normal Result retrieval shall be optimized for dashboards and history views.

Default response:

```text
id
taskId
status
timestamps
core summary
```

`full=true` response:

```text
metadata
status
timestamps

configuration
environment

aggregate summary
statistics

runs with per-iteration measurements when `runs=true`
artifact metadata
```

This behavior applies to:

```text
GET /tasks/results

GET /tasks/:taskId/results

GET /tasks/:taskId/results/:resultId
```

---

# 47. `lastres` Behavior

`lastres` applies only to Task endpoints:

```text
GET /tasks
GET /tasks/:taskId
```

Default:

```text
lastres=false
```

When:

```text
lastres=true
```

the latest Result summary shall be attached to the Task response.

The API shall not load full Runs, per-Run measurements, or artifact contents for `lastres` unless `runs=true` is explicitly requested.

When:

```http
?lastres=true&runs=true
```

the latest Result shall include `lastResult.runs[]`. The default `lastres=true` response contains only the Result summary.

---

# 48. Query Parameter Summary

## Task endpoints

```text
GET /tasks
    lastres
    runs

GET /tasks/:taskId
    lastres
    runs
```

## Result endpoints

```text
GET /tasks/results
    from
    to
    full
    runs

GET /tasks/:taskId/results
    from
    to
    full
    runs

GET /tasks/:taskId/results/:resultId
    full
    runs
```

---

# 49. Sorting

Result list endpoints should return Results ordered by creation time descending by default.

Example:

```text
newest result
older result
older result
```

Applicable endpoints:

```text
GET /tasks/results
GET /tasks/:taskId/results
```

Task listing should use a deterministic sort order.

The initial implementation may use:

```text
createdAt DESC
```

---

# 50. Performance Considerations

Normal Task and Result APIs shall not require loading large diagnostic artifacts.

The following shall only be accessed when specifically required:

```text
HAR
video
filmstrip
screenshots
Chrome traces
coverage data
raw SiteSpeed.io results
```

`full=true` shall return detailed normalized data and artifact metadata, but shall not embed artifact file contents.

---

# 51. Data Retention

Structured Result summaries, per-Run measurements, and artifacts shall be treated independently.

The architecture should allow future retention policies such as:

```text
Task                    indefinite

Result summary          long-term
Run metrics             long-term

HAR                     configurable
Screenshot              configurable
Filmstrip               configurable
Video                    configurable
Trace                    shorter retention
Raw execution output    configurable
```

Retention policy implementation is not required for the initial version.

---

# 52. Initial Implementation Scope

The initial implementation shall include:

1. MongoDB Task storage.
2. MongoDB Result storage.
3. Soft-delete Tasks.
4. Task creation.
5. Task updates.
6. Automatic Result creation after `POST /tasks`.
7. Automatic Result creation after `PATCH /tasks/:taskId`.
8. Background Result queue.
9. SiteSpeed.io execution.
10. Multiple SiteSpeed.io iterations.
11. Core metric normalization.
12. Selected extended metrics.
13. Aggregate statistics.
14. HAR artifact handling.
15. Screenshot artifact handling.
16. Optional Visual Metrics.
17. `lastres` support.
18. `from` and `to` filters.
19. `full` support.
20. Liveness endpoint.
21. MongoDB readiness endpoint.

---

# 53. Out of Scope for Initial Version

The following may be introduced later:

```text
Task scheduler
Recurring tests

Alerts and notifications

Performance budgets

Result comparison API
Trend API

Accessibility tests
Sustainability tests

Chrome profiling

JavaScript coverage
CSS coverage

Advanced waterfall API

Custom Browsertime scripts

Artifact retention automation
```

The architecture shall not prevent these features from being introduced later.

---

# 54. Recommended Internal Components

The service should separate SiteSpeed.io execution from API and persistence concerns.

Recommended components:

```text
TaskService
ResultService

TaskRepository
ResultRepository

ResultQueue
ResultWorker

SiteSpeedRunner
SiteSpeedResultParser

MetricNormalizer
StatisticsCalculator

ArtifactStorage
```

Recommended flow:

```text
API
 |
 v
TaskService / ResultService
 |
 +----> MongoDB
 |
 +----> ResultQueue
          |
          v
      ResultWorker
          |
          v
     SiteSpeedRunner
          |
          v
      SiteSpeed.io
          |
          v
 SiteSpeedResultParser
          |
          v
   MetricNormalizer
          |
          +----> StatisticsCalculator
          |
          +----> ArtifactStorage
          |
          +----> ResultRepository
```

---

# 55. Final API Contract

```text
GET    /health/live
GET    /health/ready

GET    /tasks
POST   /tasks

GET    /tasks/results

GET    /tasks/:taskId
PATCH  /tasks/:taskId
DELETE /tasks/:taskId

GET    /tasks/:taskId/results
GET    /tasks/:taskId/results/:resultId
```

The central domain model shall be:

```text
Task
 |
 +-- Result
      |
      +-- Summary
      |
      +-- Run 1
      +-- Run 2
      +-- Run N
      |
      +-- Artifacts
```

The Task API owns reusable SiteSpeed.io test definitions.

The Result API owns immutable SiteSpeed.io execution history.

SiteSpeed.io and Browsertime act as the measurement engines.

The SiteSpeed Web Service owns the stable REST API contract, task management, execution queue, normalized metric model, MongoDB persistence, artifact references, and historical Result retrieval.
