# Sitespeed Webservice

Asynchronous Fastify API for creating Sitespeed.io tasks, queueing executions, and keeping a history of results in MongoDB.

The service follows the requested model:

```text
Task 1 ── Result 1
       ├─ Result 2
       └─ Result 3
```

There is no `Run` resource endpoint. A `Result` owns the execution lifecycle, normalized summary, per-iteration Runs, statistics, and artifact metadata.

## Requirements

- Node.js 20+ (Node.js LTS recommended)
- MongoDB 6+
- Chrome/Chromium available to Sitespeed.io
- Sitespeed.io CLI 42.x available on `PATH` (for example, `npm install -g sitespeed.io@42`)

## Run locally

```powershell
Copy-Item .env.example .env
npm install

# Install the Sitespeed.io CLI separately if it is not already available on PATH.
npm install -g sitespeed.io@42

# API + worker
npm start
```

`npm start` builds the TypeScript source and starts the API and worker together. The API listens on `http://localhost:6000` by default. They remain separate child processes and read the same `results` collection.

For development with hot reload, use `npm run dev` and `npm run dev:worker` in separate terminals.

For a production build:

```powershell
npm start
```

## API endpoints

Xem tài liệu API đầy đủ tại [API.md](API.md).

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/health/live` | Liveness check |
| GET | `/health/ready` | MongoDB readiness check |
| GET | `/tasks` | SiteSpeed task list (`lastres`, `runs` supported) |
| POST | `/tasks` | Create a task and enqueue its first result |
| GET | `/tasks/results` | Global result list (`from`, `to`, `full`, `runs`) |
| GET | `/tasks/:taskId` | Get a task (`lastres`, `runs` supported) |
| PATCH | `/tasks/:taskId` | Update a task and enqueue a new result |
| DELETE | `/tasks/:taskId` | Soft-delete task (`204`) |
| GET | `/tasks/:taskId/results` | Task result history (`from`, `to`, `full`, `runs`) |
| GET | `/tasks/:taskId/results/:resultId` | Get a result (`full`, `runs` supported) |

The canonical SiteSpeed task API uses the root path `/tasks`; the existing `/api/tasks` routes remain as a compatibility alias. There is no `/run` endpoint. Creating or updating a task automatically queues a result. `wait` is a delay in milliseconds before the worker starts that result; when it is omitted or `0`, the worker can run it immediately.

Example task payload:

```json
{
  "name": "Homepage",
  "url": "https://example.com/",
  "wait": 0,
  "configuration": {
    "browser": "chrome",
    "iterations": 1,
    "profile": "desktop",
    "visualMetrics": false,
    "har": true,
    "screenshot": true
  }
}
```

By default only one `queued`/`running` result is allowed for a task. Set `ALLOW_CONCURRENT_RESULTS_PER_TASK=true` to allow multiple active results.

## Worker behavior

The worker claims work with an atomic MongoDB `findOneAndUpdate` transition from `queued` to `running`. It writes `workerId` and `heartbeatAt`, executes the configured Sitespeed binary, reads JSON result files from a result-specific temporary directory, normalizes the supported metrics, and updates the result to `completed` or `failed`.

If a worker stops heartbeating, a later worker recovers stale results according to `WORKER_RECOVERY_MODE` (`requeue` by default, or `fail`). `WORKER_CONCURRENCY` controls the number of claim loops.

The worker retains a normalized summary, per-iteration measurements, aggregate statistics, execution environment, and metadata for HAR/screenshots/raw JSON artifacts. Artifact content is stored on the local filesystem under `RESULT_STORAGE_PATH/artifacts`; it is never embedded in API responses.

Sitespeed stdout is not parsed. The runner and result reader are abstractions so the execution process can be replaced without changing the API routes.

## SSRF protection

Task URLs are restricted to `http` and `https`. The service rejects credentials, localhost, private/reserved IP ranges, cloud metadata hostnames, and hostnames whose DNS resolution includes a private/reserved address. Navigation/redirect URLs found in Sitespeed JSON output are checked again before the result is persisted.

Network-level isolation for the worker/container is still recommended for defense in depth.

## Configuration

See [.env.example](.env.example). Important defaults are:

- `MONGODB_URI=mongodb://localhost:27017`
- `MONGODB_DATABASE=sitespeed`
- `WORKER_CONCURRENCY=1`
- `ALLOW_CONCURRENT_RESULTS_PER_TASK=false`
- `RESULT_STORAGE_PATH=./result-storage`
- `SITESPEED_BIN=sitespeed.io`
- `SITESPEED_XVFB=true` on Linux by default; set it to `false` when a display server is already available

Run `npm test` for the unit tests and `npm run build` for the TypeScript compile check.
