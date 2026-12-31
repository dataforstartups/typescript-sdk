export {
  createDataForStartupsClient,
  DataForStartups,
  type DataForStartupsOptions,
  type DirectoryDatasetId,
} from "./client.js";
export {
  AuthenticationError,
  createApiError,
  DataForStartupsError,
  InvalidRequestError,
  NotFoundError,
  parseRetryAfterSeconds,
  PaymentRequiredError,
  RateLimitError,
} from "./errors.js";
export type {
  AuthProvidersResponse,
  ExportRequest,
  ExportResponse,
  FieldDescriptor,
  QueryRequest,
  QueryResponse,
} from "./generated/index.js";
export type {
  DatasetAccess,
  DatasetDescription,
  DatasetId,
  DatasetSummary,
  ErrorCode,
  ErrorResponse,
  SchemaFamily,
} from "./types.js";
export * as generated from "./generated/index.js";
