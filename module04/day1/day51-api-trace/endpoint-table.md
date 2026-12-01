# Addis Eats API — Endpoint Table

> **Note:** Paths should be nouns, plural collections, under `/api/v1/`.

| Method | Path | Purpose | Expected success status |
| ------ | ---- | ------- | ----------------------- |
| GET | `/api/v1/restaurants?area=Bole&page=1` | I use this to list restaurants filtered by area and paginated to a specific page. | 200 |
| GET | `/api/v1/restaurants/14/menu` | I use this to fetch the menu belonging to restaurant 14. | 200 |
| POST | `/api/v1/orders` | I use this to place a new order by sending the order details in a JSON body. | 201 |
| PATCH | `/api/v1/orders/91/status` | I use this to update only the status field of order 91 without replacing the whole order. | 200 |
| DELETE | `/api/v1/orders/91` | I use this to cancel order 91. | 204 |
| POST | `/api/v1/auth/login` | I use this to exchange user credentials for an authentication token. | 200 |

## Design notes

- **`POST /api/v1/orders` returns `201` with `Location`:** Creating an order creates a brand-new server-side resource, so `201 Created` is the exact status code and the `Location` header points the caller to `/api/v1/orders/<newId>`.
- **`DELETE /api/v1/orders/91` returns `204` and is idempotent:** Once the order is cancelled there is no body that needs to be returned, so `204 No Content` fits cleanly; repeating the same `DELETE` leaves the system in the same cancelled state, whereas repeating `POST /api/v1/orders` would create duplicate orders.
- **`PATCH /api/v1/orders/91/status` uses `PATCH`, not `PUT`:** We are only changing the `status` field of order 91, not replacing the entire order representation, which is what `PATCH` is meant for.
- **`POST /api/v1/auth/login` returns `200` instead of `201` (debatable row):** Login uses `POST` because credentials belong in the request body rather than the URL, and I chose `200 OK` because it returns a token to the caller rather than creating a new addressable resource with a `Location` URL—though another pair could reasonably argue `201` if they treat a session as a created resource.
- **Path segments vs. query parameters:** `14` and `91` are in the path because they identify a specific restaurant or order resource, whereas `area=Bole` and `page=1` are query-string parameters because they filter and paginate the `/restaurants` collection.
