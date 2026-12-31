import assert from "node:assert/strict";
import test from "node:test";

import {
  AuthenticationError,
  DataForStartups,
  InvalidRequestError,
  NotFoundError,
  PaymentRequiredError,
  RateLimitError,
} from "../dist/index.js";

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

test("listDatasets and describeDataset send Bearer auth and unwrap payloads", async () => {
  const calls = [];
  const client = new DataForStartups({
    token: "dfs_secret_test_token_12345",
    baseUrl: "https://api.example.test",
    fetch: async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      calls.push({
        url: req.url,
        method: req.method,
        auth: req.headers.get("authorization"),
      });

      if (req.url.endsWith("/v1/datasets")) {
        return jsonResponse({
          datasets: [
            {
              id: "startup-directories",
              title: "Startup Directories",
              description: "Launch directories",
              schema_family: "directory",
              access: "free",
              fields: ["name", "submit_url"],
              updated_at: "2026-12-22",
            },
          ],
        });
      }

      if (req.url.endsWith("/v1/datasets/startup-directories")) {
        return jsonResponse({
          dataset: "startup-directories",
          title: "Startup Directories",
          description: "Launch directories",
          schema_family: "directory",
          access: "free",
          updated_at: "2026-12-22",
          fields: [
            { name: "name", type: "string", description: "Directory name" },
          ],
        });
      }

      return jsonResponse({ error: "not_found", message: "Not found" }, 404);
    },
  });

  const datasets = await client.listDatasets();
  assert.equal(datasets.length, 1);
  assert.equal(datasets[0]?.id, "startup-directories");

  const schema = await client.describeDataset("startup-directories");
  assert.equal(schema.dataset, "startup-directories");
  assert.equal(schema.fields.length, 1);

  assert.equal(calls.length, 2);
  assert.equal(calls[0]?.auth, "Bearer dfs_secret_test_token_12345");
  assert.equal(calls[1]?.auth, "Bearer dfs_secret_test_token_12345");
});

test("queryDataset handles empty pages and queryAll preserves multi-page cursors", async () => {
  const cursors = [];
  const client = new DataForStartups({
    token: "dfs_test_token",
    baseUrl: "https://api.example.test",
    fetch: async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const body = await req.json();
      cursors.push(body.cursor ?? null);

      if (req.url.endsWith("/v1/datasets/design-directories/query")) {
        return jsonResponse({ rows: [], next_cursor: null });
      }

      if (!body.cursor) {
        return jsonResponse({
          rows: [{ name: "Dir A" }, { name: "Dir B" }],
          next_cursor: "cur_page_2",
        });
      }
      if (body.cursor === "cur_page_2") {
        return jsonResponse({
          rows: [{ name: "Dir C" }],
          next_cursor: null,
        });
      }
      throw new Error(`Unexpected cursor: ${body.cursor}`);
    },
  });

  const empty = await client.queryDirectories("design-directories", {
    filters: { status: "live" },
  });
  assert.deepEqual(empty, { rows: [], next_cursor: null });

  const collected = [];
  for await (const row of client.queryAll("startup-directories", {
    filters: { status: "live" },
    limit: 2,
  })) {
    collected.push(row.name);
  }

  assert.deepEqual(collected, ["Dir A", "Dir B", "Dir C"]);
  assert.deepEqual(cursors, [null, null, "cur_page_2"]);
});

test("distinguishes 401/403 AuthenticationError and never leaks Authorization header or token", async () => {
  const secretToken = "dfs_super_secret_token_do_not_leak";
  const client = new DataForStartups({
    token: secretToken,
    baseUrl: "https://api.example.test",
    fetch: async () =>
      jsonResponse(
        { error: "unauthorized", message: "Missing or invalid Bearer token." },
        401,
      ),
  });

  await assert.rejects(
    () => client.listDatasets(),
    (err) => {
      assert.ok(err instanceof AuthenticationError);
      assert.equal(err.status, 401);
      assert.equal(err.code, "unauthorized");
      const serialized = `${err.message} ${err.stack ?? ""} ${JSON.stringify(err)}`;
      assert.ok(!serialized.includes(secretToken));
      assert.ok(!serialized.toLowerCase().includes("authorization"));
      return true;
    },
  );
});

test("distinguishes 402 PaymentRequiredError with checkoutUrl and 400/404 errors", async () => {
  const client = new DataForStartups({
    token: "dfs_free_token",
    baseUrl: "https://api.example.test",
    fetch: async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      if (req.url.endsWith("/export")) {
        return jsonResponse(
          {
            error: "payment_required",
            message: "Exports require a paid plan.",
            checkout_url: "https://app.dataforstartups.io/billing",
          },
          402,
        );
      }
      if (req.url.includes("missing")) {
        return jsonResponse(
          { error: "not_found", message: "Dataset not found." },
          404,
        );
      }
      return jsonResponse(
        { error: "invalid_filter", message: "Unknown filter key: foo" },
        400,
      );
    },
  });

  await assert.rejects(
    () => client.exportDataset("startup-directories", { format: "csv" }),
    (err) => {
      assert.ok(err instanceof PaymentRequiredError);
      assert.equal(err.status, 402);
      assert.equal(err.code, "payment_required");
      assert.equal(err.checkoutUrl, "https://app.dataforstartups.io/billing");
      assert.equal(err.resetsAt, undefined);
      return true;
    },
  );

  await assert.rejects(
    () => client.describeDataset("missing"),
    (err) => err instanceof NotFoundError && err.status === 404,
  );

  await assert.rejects(
    () =>
      client.queryDataset("startup-directories", { filters: { foo: "bar" } }),
    (err) =>
      err instanceof InvalidRequestError &&
      err.status === 400 &&
      err.code === "invalid_filter",
  );
});

test("respects Retry-After on safe reads and never retries exportDataset", async () => {
  const sleepDelays = [];
  let readAttempts = 0;
  let exportAttempts = 0;

  const client = new DataForStartups({
    token: "dfs_token",
    baseUrl: "https://api.example.test",
    maxRetries: 2,
    sleep: async (ms) => {
      sleepDelays.push(ms);
    },
    fetch: async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      if (req.url.endsWith("/export")) {
        exportAttempts += 1;
        return jsonResponse(
          { error: "rate_limited", message: "Rate limited" },
          429,
          { "retry-after": "3" },
        );
      }

      readAttempts += 1;
      if (readAttempts === 1) {
        return jsonResponse(
          { error: "rate_limited", message: "Too many requests" },
          429,
          { "retry-after": "2" },
        );
      }
      return jsonResponse({ rows: [{ name: "Recovered" }], next_cursor: null });
    },
  });

  const page = await client.queryDataset("startup-directories", { limit: 1 });
  assert.equal(page.rows.length, 1);
  assert.equal(readAttempts, 2);
  assert.deepEqual(sleepDelays, [2000]);

  await assert.rejects(
    () => client.exportDataset("startup-directories", { format: "json" }),
    (err) => {
      assert.ok(err instanceof RateLimitError);
      assert.equal(err.status, 429);
      assert.equal(err.retryAfterSeconds, 3);
      return true;
    },
  );
  assert.equal(exportAttempts, 1);
});

test("does not retry early when Retry-After exceeds maxRetryDelayMs and continues paging across empty pages with cursor", async () => {
  let rlAttempts = 0;
  const rlClient = new DataForStartups({
    token: "dfs_token",
    baseUrl: "https://api.example.test",
    maxRetries: 2,
    maxRetryDelayMs: 5000,
    sleep: async () => {
      throw new Error("should not sleep when Retry-After exceeds maxRetryDelayMs");
    },
    fetch: async () => {
      rlAttempts += 1;
      return jsonResponse(
        { error: "rate_limited", message: "Rate limited" },
        429,
        { "retry-after": "30" },
      );
    },
  });

  await assert.rejects(
    () => rlClient.listDatasets(),
    (err) => err instanceof RateLimitError && err.retryAfterSeconds === 30,
  );
  assert.equal(rlAttempts, 1);

  const pageClient = new DataForStartups({
    token: "dfs_token",
    baseUrl: "https://api.example.test",
    fetch: async (input, init) => {
      const req = input instanceof Request ? input : new Request(input, init);
      const body = await req.json();
      if (!body.cursor) {
        return jsonResponse({ rows: [], next_cursor: "cur_after_empty" });
      }
      return jsonResponse({ rows: [{ name: "After Empty" }], next_cursor: null });
    },
  });

  const rows = [];
  for await (const row of pageClient.queryAll("startup-directories")) {
    rows.push(row.name);
  }
  assert.deepEqual(rows, ["After Empty"]);
});

test("keeps dataset ids, families, access values and error codes it does not know", async () => {
  const future = {
    title: "Future",
    description: "Added after this version",
    schema_family: "future",
    access: "invite",
    updated_at: "2027-01-01",
  };
  const client = new DataForStartups({
    token: "dfs_token",
    baseUrl: "https://api.example.test",
    maxRetries: 0,
    fetch: async (input, init) => {
      const { pathname } = new URL(new Request(input, init).url);
      if (pathname === "/v1/datasets") {
        return jsonResponse({
          datasets: [{ ...future, id: "future-dataset", fields: ["id"] }],
        });
      }
      if (pathname === "/v1/datasets/future-dataset") {
        return jsonResponse({
          ...future,
          dataset: "future-dataset",
          fields: [{ name: "id", type: "future_type", description: "Id" }],
        });
      }
      const status = Number(pathname.split("/")[3]);
      return jsonResponse({ error: "future_code", message: "New." }, status);
    },
  });

  const [summary] = await client.listDatasets();
  assert.equal(summary.id, "future-dataset");
  assert.equal(summary.schema_family, "future");
  assert.equal(summary.access, "invite");

  const description = await client.describeDataset("future-dataset");
  assert.equal(description.dataset, "future-dataset");
  assert.equal(description.schema_family, "future");
  assert.equal(description.access, "invite");

  for (const status of [400, 401, 402, 403, 404, 409, 429]) {
    await assert.rejects(client.describeDataset(String(status)), {
      status,
      code: "future_code",
      message: "New.",
    });
  }
});

test("queryAll gives every row before a row_limit_reached error", async () => {
  const message = "You used the 3,000 rows of this month.";
  const checkoutUrl = "https://app.dataforstartups.io/billing";
  const resetsAt = "2027-01-01T00:00:00.000Z";
  const client = new DataForStartups({
    token: "dfs_token",
    baseUrl: "https://api.example.test",
    fetch: async (input, init) => {
      const { cursor } = await new Request(input, init).json();
      return cursor
        ? jsonResponse(
            {
              error: "row_limit_reached",
              message,
              checkout_url: checkoutUrl,
              resets_at: resetsAt,
            },
            402,
          )
        : jsonResponse({ rows: [{ id: "a" }, { id: "b" }], next_cursor: "p2" });
    },
  });

  const ids = [];
  await assert.rejects(
    async () => {
      for await (const row of client.queryAll("future-dataset")) {
        ids.push(row.id);
      }
    },
    (err) => {
      assert.ok(err instanceof PaymentRequiredError);
      assert.deepEqual(err.toJSON(), {
        name: "PaymentRequiredError",
        status: 402,
        code: "row_limit_reached",
        message,
        checkoutUrl,
        resetsAt,
      });
      return true;
    },
  );
  assert.deepEqual(ids, ["a", "b"]);
});
