import { createClient, createConfig } from "./generated/client/index.js";
import type { Client } from "./generated/client/index.js";
import {
  describeDataset as generatedDescribeDataset,
  downloadExport as generatedDownloadExport,
  exportDataset as generatedExportDataset,
  getAuthProviders as generatedGetAuthProviders,
  listDatasets as generatedListDatasets,
  queryDataset as generatedQueryDataset,
} from "./generated/index.js";
import type {
  AuthProvidersResponse,
  DatasetSummary as GeneratedDatasetSummary,
  ExportRequest,
  ExportResponse,
  QueryRequest,
  QueryResponse,
} from "./generated/index.js";
import {
  createApiError,
  DataForStartupsError,
  parseRetryAfterSeconds,
} from "./errors.js";
import type { DatasetDescription, DatasetId, DatasetSummary } from "./types.js";

export type DirectoryDatasetId =
  | "startup-directories"
  | "mcp-directories"
  | "design-directories"
  | "mac-app-directories";

export interface DataForStartupsOptions {
  /** Bearer token from app.dataforstartups.io or OAuth (`dfs login`). */
  token?: string;
  /** Alias for `token`. */
  apiKey?: string;
  /** Override API base URL. Defaults to `https://api.dataforstartups.io`. */
  baseUrl?: string;
  /** Custom Fetch implementation (useful in Cloudflare Workers or tests). */
  fetch?: typeof globalThis.fetch;
  /**
   * Maximum retry attempts for safe read operations on HTTP 429 or 502/503/504.
   * Never applied to `exportDataset`. Defaults to `2`.
   */
  maxRetries?: number;
  /**
   * Longest wait before a retry, in milliseconds. Defaults to `10000`. The API
   * asks for 60 seconds on HTTP 429, so by default that error is thrown at once.
   */
  maxRetryDelayMs?: number;
  /** Injectable sleep function for testing retry behavior. */
  sleep?: (ms: number) => Promise<void>;
}

const DEFAULT_BASE_URL = "https://api.dataforstartups.io";
const DEFAULT_MAX_RETRIES = 2;
const DEFAULT_MAX_RETRY_DELAY_MS = 10_000;
const RETRYABLE_READ_STATUSES = new Set([429, 502, 503, 504]);

function readEnvToken(): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } })
    .process;
  const env = proc?.env;
  if (!env) return undefined;
  return (
    env.DATAFORSTARTUPS_API_KEY ||
    env.DFS_TOKEN ||
    env.DATAFORSTARTUPS_TOKEN ||
    undefined
  );
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function unwrapResult<TData>(result: {
  data?: TData;
  error?: unknown;
  response?: Response;
}): TData {
  if (result.error !== undefined) {
    const status = result.response?.status ?? 500;
    throw createApiError(status, result.error, result.response?.headers);
  }
  if (result.response && !result.response.ok) {
    throw createApiError(
      result.response.status,
      undefined,
      result.response.headers,
    );
  }
  if (result.data === undefined) {
    throw new DataForStartupsError(
      "DataForStartups API returned an empty response body.",
      result.response?.status ?? 500,
    );
  }
  return result.data;
}

export class DataForStartups {
  readonly baseUrl: string;
  private readonly token: string | undefined;
  private readonly maxRetries: number;
  private readonly maxRetryDelayMs: number;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly generatedClient: Client;

  constructor(options: DataForStartupsOptions = {}) {
    this.token = options.token ?? options.apiKey ?? readEnvToken();
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.maxRetries = Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES);
    this.maxRetryDelayMs = Math.max(
      0,
      options.maxRetryDelayMs ?? DEFAULT_MAX_RETRY_DELAY_MS,
    );
    this.sleep = options.sleep ?? defaultSleep;

    this.generatedClient = createClient(
      createConfig({
        baseUrl: this.baseUrl,
        ...(options.fetch ? { fetch: options.fetch } : {}),
        ...(this.token ? { auth: () => this.token } : {}),
      }),
    );
  }

  private async runSafeRead<TData>(
    operation: () => Promise<{
      data?: TData;
      error?: unknown;
      response?: Response;
    }>,
  ): Promise<TData> {
    let attempt = 0;

    while (true) {
      const result = await operation();
      const status = result.response?.status;

      if (
        status !== undefined &&
        RETRYABLE_READ_STATUSES.has(status) &&
        attempt < this.maxRetries
      ) {
        const retryAfterSec = parseRetryAfterSeconds(
          result.response?.headers.get("retry-after"),
        );
        if (
          retryAfterSec !== undefined &&
          retryAfterSec * 1000 > this.maxRetryDelayMs
        ) {
          return unwrapResult(result);
        }
        const backoffMs =
          retryAfterSec !== undefined
            ? retryAfterSec * 1000
            : Math.min(500 * 2 ** attempt, this.maxRetryDelayMs);
        await this.sleep(backoffMs);
        attempt += 1;
        continue;
      }

      return unwrapResult(result);
    }
  }

  async listDatasets(): Promise<DatasetSummary[]> {
    const data = await this.runSafeRead(() =>
      generatedListDatasets({ client: this.generatedClient }),
    );
    return data.datasets;
  }

  async describeDataset(dataset: DatasetId): Promise<DatasetDescription> {
    return this.runSafeRead(() =>
      generatedDescribeDataset({
        client: this.generatedClient,
        path: { dataset: dataset as GeneratedDatasetSummary["id"] },
      }),
    );
  }

  async queryDataset(
    dataset: DatasetId,
    request: QueryRequest = {},
  ): Promise<QueryResponse> {
    return this.runSafeRead(() =>
      generatedQueryDataset({
        client: this.generatedClient,
        path: { dataset: dataset as GeneratedDatasetSummary["id"] },
        body: request,
      }),
    );
  }

  async queryDirectories(
    dataset: DirectoryDatasetId,
    request: QueryRequest = {},
  ): Promise<QueryResponse> {
    return this.queryDataset(dataset, request);
  }

  /**
   * Every matching row, one page at a time. Rows count towards the month of
   * your plan, so each page is only asked for when you get to it.
   *
   * When a later page fails, for example with `row_limit_reached`, the error is
   * thrown after you got every row before it. Collect rows in a `for await`
   * loop to keep them; `Array.fromAsync` drops them when it throws.
   */
  async *queryAll(
    dataset: DatasetId,
    request: Omit<QueryRequest, "cursor"> = {},
  ): AsyncGenerator<Record<string, unknown>, void, void> {
    let cursor: string | undefined;

    while (true) {
      const page = await this.queryDataset(dataset, {
        ...request,
        ...(cursor ? { cursor } : {}),
      });

      for (const row of page.rows) {
        yield row;
      }

      if (!page.next_cursor || page.next_cursor === cursor) {
        break;
      }
      cursor = page.next_cursor;
    }
  }

  /**
   * Create a CSV or JSON file (paid plans). The link works for 15 minutes and
   * 3 downloads. Its rows count when the file is made, so this is never retried.
   */
  async exportDataset(
    dataset: DatasetId,
    request: ExportRequest,
  ): Promise<ExportResponse> {
    const result = await generatedExportDataset({
      client: this.generatedClient,
      path: { dataset: dataset as GeneratedDatasetSummary["id"] },
      body: request,
    });
    return unwrapResult(result);
  }

  async downloadExport(exportId: string): Promise<string> {
    const data = await this.runSafeRead(() =>
      generatedDownloadExport({
        client: this.generatedClient,
        path: { exportId },
        parseAs: "text",
      }),
    );
    return typeof data === "string" ? data : JSON.stringify(data);
  }

  async getAuthProviders(): Promise<AuthProvidersResponse> {
    return this.runSafeRead(() =>
      generatedGetAuthProviders({ client: this.generatedClient }),
    );
  }
}

export function createDataForStartupsClient(
  options: DataForStartupsOptions = {},
): DataForStartups {
  return new DataForStartups(options);
}
