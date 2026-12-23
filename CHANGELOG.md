# Changelog

All notable changes to `@dataforstartups/sdk` are documented here.

## 0.1.0 — 2026-12-23

- Generated initial Fetch client from DataForStartups OpenAPI 3.1.0 (`openapi/openapi.json`, SHA-256 `3d0e960f0dfbfde843a4298f5843976e06bbd53f77ca9cbb05f1fee71192dbbb`) using pinned `@hey-api/openapi-ts@0.99.0`.
- Added handwritten `DataForStartups` client wrapper with cursor pagination (`queryAll`), `queryDirectories`, typed error hierarchy (`AuthenticationError`, `PaymentRequiredError`, `RateLimitError`, `NotFoundError`, `InvalidRequestError`), and `Retry-After` handling on safe reads only.
