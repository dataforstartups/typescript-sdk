# Changelog

All notable changes to `@dataforstartups/sdk` are documented here.

## 0.2.0 — 2026-12-31

- Updated to version 1.1.0 of the API: 11 datasets, with the new `ambassador-programs`, `founder-posts`, `ugc-posts` and `angel-investors`, and `access` on every dataset.
- Dataset ids, schema families, access values and error codes that this version does not know are typed as plain strings. Added the types `SchemaFamily` and `DatasetAccess`.
- `PaymentRequiredError` now has the real `code` (`payment_required` or `row_limit_reached`) and `resetsAt`. `RateLimitError` and `NotFoundError` keep the code of the API too.
- `QueryResponse` can have `preview_limited`.
- The package can be installed from GitHub.
- Documented the rows a month of each plan, that `queryAll` hands over every row before an error, and that export links work for 15 minutes and 3 downloads.

## 0.1.0 — 2026-12-23

- Generated initial Fetch client from DataForStartups OpenAPI 3.1.0 (`openapi/openapi.json`, SHA-256 `3d0e960f0dfbfde843a4298f5843976e06bbd53f77ca9cbb05f1fee71192dbbb`) using pinned `@hey-api/openapi-ts@0.99.0`.
- Added handwritten `DataForStartups` client wrapper with cursor pagination (`queryAll`), `queryDirectories`, typed error hierarchy (`AuthenticationError`, `PaymentRequiredError`, `RateLimitError`, `NotFoundError`, `InvalidRequestError`), and `Retry-After` handling on safe reads only.
