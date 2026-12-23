# @dataforstartups/sdk

Official TypeScript SDK for the [DataForStartups](https://dataforstartups.io) REST API, generated with [Hey API](https://heyapi.dev) (`@hey-api/openapi-ts` `0.99.0`) from the versioned OpenAPI 3.1 contract (`openapi/openapi.json`).

Works in Node.js 20+, Bun, Deno, and Cloudflare Workers using the standard Fetch API.

## Installation

```bash
npm install @dataforstartups/sdk
# or
pnpm add @dataforstartups/sdk
# or
bun add @dataforstartups/sdk
```

## Quickstart

```ts
import {
  DataForStartups,
  PaymentRequiredError,
} from "@dataforstartups/sdk";

const dfs = new DataForStartups({
  token: process.env.DATAFORSTARTUPS_API_KEY, // or DFS_TOKEN
});

// 1. Discover all 7 datasets
const datasets = await dfs.listDatasets();

// 2. Inspect a dataset schema and allowed enum values
const schema = await dfs.describeDataset("startup-directories");

// 3. Query a single page
const page = await dfs.queryDirectories("startup-directories", {
  filters: { status: "live", cost: "free" },
  sort: "domain_rating",
  limit: 25,
});

// 4. Stream across multiple pages (preserves next_cursor automatically)
for await (const row of dfs.queryAll("startup-credits", {
  sort: "value_usd",
  limit: 50,
})) {
  console.log(row.provider, row.value_text);
}

// 5. Export to CSV or JSON (paid plans; never auto-retried)
try {
  const { url, expires_at } = await dfs.exportDataset("startup-directories", {
    format: "csv",
    filters: { status: "live" },
  });
  console.log("Download:", url, "Expires:", expires_at);
} catch (err) {
  if (err instanceof PaymentRequiredError) {
    console.error("Upgrade required:", err.checkoutUrl);
  }
}
```

## Error handling

All API errors inherit from `DataForStartupsError` and never include `Authorization` headers or tokens:

- `AuthenticationError` (`401` / `403`)
- `PaymentRequiredError` (`402`, includes `checkoutUrl`)
- `RateLimitError` (`429`, includes `retryAfterSeconds`)
- `NotFoundError` (`404`)
- `InvalidRequestError` (`400`, e.g. `invalid_filter`)

Safe read operations automatically retry on `429` / `502` / `503` / `504` while honoring `Retry-After`. `exportDataset` is intentionally never retried automatically to avoid duplicate exports.

## Regenerating from OpenAPI

Generated code lives under `src/generated/` and is never edited by hand.

```bash
pnpm run verify:contract
pnpm run generate
pnpm run ci
```

## License

MIT
