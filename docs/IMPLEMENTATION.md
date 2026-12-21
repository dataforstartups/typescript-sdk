# DataForStartups TypeScript SDK implementation plan

## Generation boundary

Generate a Fetch client using `@hey-api/openapi-ts` from the versioned public OpenAPI artifact. Pin the generator version and contract digest. Keep generated code separate from handwritten exports and never patch generated files directly. Regenerate in CI and review changes to public signatures before release.

Expose dataset listing, directory searches and exports. Accept a caller-provided access token and configurable base URL. Preserve pagination cursors and distinguish authentication failure, plan restrictions and rate limiting. Respect `Retry-After` for safe reads; do not retry operations that could duplicate an export without an idempotency guarantee.

## Release checks

Compile a consumer with strict TypeScript and exercise the packed module in Node and a Workers-compatible runtime. Test empty pages, multi-page results, invalid credentials and denied exports. Check that exceptions never include authorization headers. Publish to npm from a reviewed release tag, with a changelog identifying the contract version.
