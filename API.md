# Sitespeed Webservice API

Canonical base URL khi chạy local:

```text
http://localhost:6000
```

Khởi động API và worker cùng lúc:

```powershell
npm start
```

## Contract tổng quát

- API canonical không dùng prefix `/v1`.
- Tạo hoặc cập nhật Task sẽ tự động tạo một Result ở trạng thái `queued`; không có endpoint `/run`.
- `wait` là delay tính bằng milliseconds trước khi worker bắt đầu chạy. Bỏ qua hoặc đặt `0` sẽ cho phép chạy ngay.
- Task bị xóa theo soft delete; lịch sử Result vẫn được giữ.
- Timestamps trả về ở dạng ISO-8601.
- `from` và `to` lọc theo `Result.createdAt`, đều inclusive.

## Health

### `GET /health/live`

Liveness check, không phụ thuộc MongoDB hoặc SiteSpeed.io.

```json
{ "status": "ok" }
```

### `GET /health/ready`

Kiểm tra MongoDB readiness.

MongoDB sẵn sàng (`200`):

```json
{ "status": "ready" }
```

MongoDB chưa sẵn sàng (`503`):

```json
{ "status": "not_ready" }
```

## Task configuration

`configuration` là snapshot cấu hình SiteSpeed được dùng cho Task và Result. Các field hỗ trợ:

| Field | Kiểu | Mặc định | Mô tả |
| --- | --- | --- | --- |
| `browser` | `chrome \| firefox` | `chrome` | Browser đo kiểm |
| `iterations` | integer `1..20` | `3` | Số Browsertime runs |
| `profile` | `desktop \| mobile` | `desktop` | Profile chạy; `mobile` bật Sitespeed mobile mode |
| `viewport` | `{ width, height }` | Sitespeed default | Kích thước viewport, mỗi chiều `1..10000` |
| `visualMetrics` | boolean | `false` | Bật Visual Metrics |
| `har` | boolean | `true` | Lưu HAR artifact |
| `screenshot` | boolean | `true` | Lưu screenshot artifact |
| `connectivity` | string hoặc `{ profile }` | không có | Ví dụ `4g`, `3g`, `cable`, `native` |

Ví dụ:

```json
{
  "browser": "chrome",
  "iterations": 3,
  "profile": "desktop",
  "viewport": { "width": 1365, "height": 768 },
  "visualMetrics": true,
  "har": true,
  "screenshot": true,
  "connectivity": { "profile": "4g" }
}
```

## Task endpoints

### `GET /tasks`

Trả về mảng các Task đang active. Task soft-deleted không được trả về.

Query tùy chọn:

- `lastres=true`: gắn Result mới nhất vào field `lastResult`; mặc định không tải Result.
- `runs=true`: khi dùng cùng `lastres=true`, trả thêm `lastResult.runs[]`; mặc định không trả về.

Response mẫu:

```json
[
  {
    "id": "task_123",
    "name": "Homepage",
    "url": "https://example.com",
    "configuration": { "browser": "chrome", "iterations": 3 },
    "createdAt": "2026-08-21T10:00:00.000Z",
    "updatedAt": "2026-08-21T10:00:00.000Z"
  }
]
```

`search`, `limit`, `cursor` vẫn được hỗ trợ cho danh sách lớn.

### `POST /tasks`

Tạo Task, lưu vào MongoDB, tạo Result đầu tiên và trả về ngay (`201 Created`), không chờ SiteSpeed chạy xong.

Request:

```json
{
  "name": "Homepage",
  "url": "https://example.com",
  "wait": 0,
  "configuration": {
    "browser": "chrome",
    "iterations": 3,
    "viewport": { "width": 1365, "height": 768 },
    "visualMetrics": true,
    "har": true,
    "screenshot": true
  }
}
```

Response là Task vừa tạo và có header `Location: /tasks/{taskId}`.

### `GET /tasks/:taskId`

Trả về một Task. Dùng `?lastres=true` để thêm `lastResult` dạng rút gọn; thêm `runs=true` nếu cần các iteration trong `lastResult.runs[]`.

### `PATCH /tasks/:taskId`

Chỉ cập nhật các field được gửi. `configuration` được merge với cấu hình hiện tại, sau đó service tự động tạo Result mới. Các Result cũ không bị thay đổi.

Ví dụ:

```json
{
  "configuration": { "iterations": 5 }
}
```

### `DELETE /tasks/:taskId`

Soft delete Task và trả `204 No Content`, không có response body.

## Result endpoints

```text
GET /tasks/results
GET /tasks/:taskId/results
GET /tasks/:taskId/results/:resultId
```

Result có các status:

```text
queued -> running -> completed
                  -> failed
                  -> cancelled
```

### List Result

Hai endpoint list hỗ trợ:

- `from`: thời điểm bắt đầu, inclusive.
- `to`: thời điểm kết thúc, inclusive.
- `full=true`: trả dữ liệu chi tiết; mặc định `false`.
- `runs=true`: trả thêm `runs[]` theo từng iteration; mặc định `false`.

`GET /tasks/results` trả Result của tất cả Task. `GET /tasks/:taskId/results` chỉ trả Result thuộc Task đó. Kết quả được sắp xếp `createdAt DESC`.

Response mặc định là lightweight:

```json
[
  {
    "id": "result_456",
    "taskId": "task_123",
    "status": "completed",
    "createdAt": "2026-08-21T10:05:00.000Z",
    "startedAt": "2026-08-21T10:05:02.000Z",
    "completedAt": "2026-08-21T10:05:42.000Z",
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
    },
    "resultState": "complete",
    "runSummary": { "requested": 3, "successful": 3, "failed": 0 },
    "error": null
  }
]
```

Nếu metric không có, field đó được bỏ qua hoặc trả `null`; không dùng `0` để biểu diễn metric bị thiếu. `0` vẫn là giá trị hợp lệ của các metric như CLS/TBT khi SiteSpeed thực sự đo được bằng 0.

### Full Result

Dùng `?full=true` cho list hoặc resource cụ thể. Full response bổ sung:

- immutable execution `configuration`;
- `environment` gồm service/SiteSpeed/Browsertime/browser/OS/viewport/network khi có;
- `summary` là aggregate summary của Result;
- `statistics` gồm `median`, `mean`, `min`, `max` và percentile hiện có;
- `runs[]` chỉ được trả về khi có `runs=true`; mỗi iteration chứa measurements riêng trong `runs[].metrics`;
- `artifacts` chỉ gồm metadata, không nhúng file HAR/screenshot/video.

Result không có field `metrics` ở cấp cao nhất. Chi tiết metrics của từng iteration chỉ nằm trong `runs[].metrics`; các giá trị tổng hợp nằm trong `summary` và `statistics`. Mặc định response không có `runs[]` vì `summary` đã chứa aggregate values.

Ví dụ cấu trúc khi dùng `?full=true&runs=true`:

```json
{
  "id": "result_456",
  "taskId": "task_123",
  "status": "completed",
  "configuration": {},
  "environment": {},
  "summary": { "lcp": 1410, "ttfb": 310 },
  "statistics": {
    "lcp": { "median": 1410, "mean": 1403, "min": 1320, "max": 1480 }
  },
  "runs": [
    { "iteration": 1, "status": "completed", "summary": {}, "metrics": {} }
  ],
  "artifacts": [
    {
      "type": "har",
      "contentType": "application/json",
      "size": 3812031,
      "storageKey": "tasks/task_123/results/result_456/data/browsertime.har"
    }
  ]
}
```

Aggregate summary dùng median của các run thành công. Nếu một iteration lỗi, Result có thể là `status=completed` nhưng `resultState=partial`; các run lỗi vẫn được giữ trong dữ liệu Result và không tham gia aggregate. `runSummary` cho biết `requested`, `successful`, `failed`. Chỉ dùng `runs=true` khi cần lấy chi tiết các run.

## Error response

```json
{
  "error": {
    "code": "RESULT_NOT_FOUND",
    "message": "Result was not found."
  }
}
```

Các code thường gặp:

```text
VALIDATION_ERROR
TASK_NOT_FOUND
RESULT_NOT_FOUND
INVALID_ID
INVALID_URL
URL_NOT_ALLOWED
INVALID_CONFIGURATION
INVALID_WAIT
INVALID_DATE
INVALID_DATE_RANGE
INVALID_CURSOR
SITESPEED_EXECUTION_FAILED
RESULT_PARSE_FAILED
ARTIFACT_STORAGE_FAILED
```

## Compatibility API cũ

Các route `/api/tasks` hiện vẫn được giữ để không làm hỏng client cũ:

```text
GET    /api/tasks
POST   /api/tasks
GET    /api/tasks/:taskId
PATCH  /api/tasks/:taskId
DELETE /api/tasks/:taskId
GET    /api/tasks/:taskId/result
GET    /api/tasks/:taskId/results
GET    /api/tasks/:taskId/results/:resultId
```

Route `/api/tasks/:taskId/run` không được cung cấp.
