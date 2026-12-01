# 01 — Request Trace

| # | Method | Full path | Status code | Request body? (yes/no) |
| - | ------ | --------- | ----------- | ---------------------- |
| 1 | GET | /posts?userId=1 | 200 | no |
| 2 | GET | /posts/999999 | 404 | no |
| 3 | POST | /posts | 201 | yes |
| 4 | PUT | /posts/1 | 200 | yes |
| 5 | PATCH | /posts/1 | 200 | yes |
| 6 | DELETE | /posts/1 | 200 | no |

Target used: JSONPlaceholder (`https://jsonplaceholder.typicode.com`)
