# 03 — Failing Request Analysis

## Request

`GET /posts/999999` (against `https://jsonplaceholder.typicode.com`)

### Observed `curl -i` Response

```http
HTTP/1.1 404 Not Found
Content-Type: application/json; charset=utf-8
Content-Length: 2
Cache-Control: max-age=43200
```

Body:

```json
{}
```

## Status code returned

`404 Not Found`

## Was it the right choice?

Yes, returning `404 Not Found` was the right choice for a request asking for a post ID that does not exist.

## Argument

I think `404 Not Found` fits because post `999999` does not exist on the server, and the problem is with what the caller asked for rather than a server failure, so it belongs in the `4xx` client-error family instead of `5xx`. A `400 Bad Request` would be wrong because the syntax of `/posts/999999` is valid—`999999` is a normal integer ID, just not one that exists. A `500 Internal Server Error` would also be wrong because the server did not crash or hit an unexpected bug, and `200 OK` would lie to the client by pretending the missing post was found. Comparing the response body against good API practice from the Day 51 slides, it is good that the server returned JSON (`Content-Type: application/json; charset=utf-8`) instead of an HTML error page. However, the actual body was just `{}` with no error message or error object, so it does not really meet the standard of a consistent, descriptive error shape where the body explains what went wrong alongside the `404` status.

## Bonus observation

When I re-issued `DELETE /posts/1` with `curl -i`, the server returned:

```http
HTTP/1.1 200 OK
Content-Type: application/json; charset=utf-8
Content-Length: 2
```

Body:

```json
{}
```

Returning `200 OK` instead of `204 No Content` is an acceptable choice rather than a strict defect, because HTTP allows `200` on `DELETE` when the server sends a response body (here `{}`), whereas `204 No Content` forbids any body at all. That said, `204 No Content` would be cleaner here since `{}` carries no useful information, so I can point out in peer review that `200` with `{}` is valid HTTP even though `204` is the preferred REST convention when nothing needs to be returned.
