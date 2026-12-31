# @dataforstartups/sdk

Official TypeScript SDK for the [DataForStartups](https://dataforstartups.io) REST API, generated with [Hey API](https://heyapi.dev) (`@hey-api/openapi-ts` `0.99.0`) from the versioned OpenAPI 3.1 contract (`openapi/openapi.json`).

Works in Node.js 20+, Bun, Deno, and Cloudflare Workers using the standard Fetch API.

## Installation

The package is not on npm yet. Install it from GitHub, and it is built on your machine:

```bash
npm install --allow-git=all github:dataforstartups/typescript-sdk
# or
pnpm add --allow-build=@dataforstartups/sdk github:dataforstartups/typescript-sdk
```

npm 12 needs `--allow-git=all` for any package from Git. Bun does not build packages from Git, so use npm or pnpm to install.

## Quickstart

```ts
import {
  DataForStartups,
  PaymentRequiredError,
} from "@dataforstartups/sdk";

const dfs = new DataForStartups({
  token: process.env.DATAFORSTARTUPS_API_KEY, // or DFS_TOKEN
});

// 1. List the 11 datasets
const datasets = await dfs.listDatasets();

// 2. Inspect a dataset schema and allowed enum values
const schema = await dfs.describeDataset("startup-directories");

// 3. Query a single page
const page = await dfs.queryDirectories("startup-directories", {
  filters: { status: "live", cost: "free" },
  sort: "domain_rating",
  limit: 25,
});

// 4. Go through every page. Rows you got before an error are yours to keep
const credits = [];
try {
  for await (const row of dfs.queryAll("startup-credits", {
    sort: "value_usd",
    limit: 50,
  })) {
    credits.push(row);
  }
} catch (err) {
  if (!(err instanceof PaymentRequiredError)) throw err;
  console.error(err.code, err.message, "New rows on:", err.resetsAt);
}
console.log(credits.length);

// 5. Export to CSV or JSON (paid plans). The link works for 15 minutes and 3 downloads
try {
  const { url, expires_at } = await dfs.exportDataset("startup-directories", {
    format: "csv",
    filters: { status: "live" },
  });
  console.log("Download:", url, "Expires:", expires_at);
} catch (err) {
  if (err instanceof PaymentRequiredError) {
    console.error(err.code, err.message, err.checkoutUrl);
  }
}
```

## Rows a month

| Plan                 | Rows a month |
| -------------------- | ------------ |
| Free                 | 300          |
| Founder and Lifetime | 3,000        |
| Team                 | 10,000       |

Every row the API sends counts, also one you got before. The Free plan reads every dataset, but only 25 rows each of `founder-posts` and `ugc-posts`. Exports need a paid plan.

When your rows run out in the middle of a query, you get the ones that were left, with a `next_cursor`. The next call throws `row_limit_reached`. `queryAll` asks for one page at a time and hands you its rows before it asks for the next, so an error never takes back rows you already have. Collect them in a `for await` loop as above: `Array.fromAsync` drops them when it throws.

## New datasets

The API can add datasets, schema families, access values and error codes. The SDK passes them on as plain strings. The types suggest the values this version knows and accept any other.

## Error handling

All API errors inherit from `DataForStartupsError`, have the `status`, `code` and `message` of the API, and never include `Authorization` headers or tokens:

- `AuthenticationError` (`401` / `403`)
- `PaymentRequiredError` (`402`, with `checkoutUrl` and `resetsAt` when the API sends them). Its `code` is `payment_required` when you need a paid plan, or `row_limit_reached` when you used the rows of this month or a file has more rows than you have left
- `RateLimitError` (`429`, includes `retryAfterSeconds`)
- `NotFoundError` (`404`)
- `InvalidRequestError` (`400`, e.g. `invalid_filter`)

Safe read operations automatically retry on `429` / `502` / `503` / `504` while honoring `Retry-After`. The API allows 60 calls a minute and then asks for 60 seconds. That is longer than the default `maxRetryDelayMs` of 10 seconds, so you get a `RateLimitError` at once. Set it to `60_000` to wait instead. `exportDataset` is never retried, because the rows of each file count.

## Regenerating from OpenAPI

Generated code lives under `src/generated/` and is never edited by hand.

```bash
pnpm run verify:contract
pnpm run generate
pnpm run ci
```

`bash scripts/check-contract.sh` compares the bundled contract with the live API.

## License

MIT
