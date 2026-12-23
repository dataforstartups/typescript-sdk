export {
  createDataForStartupsClient,
  DataForStartups,
  type DataForStartupsOptions,
  type DatasetId,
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
  type ErrorCode,
} from "./errors.js";
export type {
  AuthProvidersResponse,
  DatasetDescription,
  DatasetSummary,
  ErrorResponse,
  ExportRequest,
  ExportResponse,
  FieldDescriptor,
  QueryRequest,
  QueryResponse,
} from "./generated/index.js";
export * as generated from "./generated/index.js";
