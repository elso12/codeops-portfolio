# 02 — Headers

## Request A (`GET /posts?userId=1`)

| Type | Header | Value | What it does |
| ---- | ------ | ----- | ------------ |
| Request | Host | `jsonplaceholder.typicode.com` | Tells the server which domain name the request is targeting. |
| Request | User-Agent | `curl/8.22.0` | Identifies the client software making the HTTP request. |
| Request | Accept | `*/*` | Tells the server which response media types the client can handle. |
| Response | Content-Type | `application/json; charset=utf-8` | Tells the client the response body is UTF-8 encoded JSON. |
| Response | Cache-Control | `max-age=43200` | Allows caches to reuse this response for 43,200 seconds (12 hours). |
| Response | etag | `W/"aa6-j2NSH739l9uq40OywFMn7Y0C/iY"` | Provides a version tag so clients can check if the cached resource changed. |

## Request B (`POST /posts`)

| Type | Header | Value | What it does |
| ---- | ------ | ----- | ------------ |
| Request | Content-Type | `application/json` | Tells the server the request body is formatted as JSON. |
| Request | Content-Length | `39` | Specifies the exact size of the request body in bytes. |
| Request | Host | `jsonplaceholder.typicode.com` | Tells the server which domain name the request is targeting. |
| Response | Content-Type | `application/json; charset=utf-8` | Tells the client the response body is UTF-8 encoded JSON. |
| Response | location | `https://jsonplaceholder.typicode.com/posts/101` | Gives the URL of the newly created post resource. |
| Response | Content-Length | `65` | Specifies the exact size of the response body in bytes. |

Headers captured with `curl -v`, which matches what the browser Network tab shows.
