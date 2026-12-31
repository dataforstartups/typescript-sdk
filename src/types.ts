import type {
  DatasetDescription as GeneratedDatasetDescription,
  DatasetSummary as GeneratedDatasetSummary,
  ErrorResponse as GeneratedErrorResponse,
} from "./generated/index.js";

/** The values this version knows, plus any string the API adds later. */
type Open<T extends string> = T | (string & {});

export type DatasetId = Open<GeneratedDatasetSummary["id"]>;
export type SchemaFamily = Open<GeneratedDatasetSummary["schema_family"]>;
export type DatasetAccess = Open<GeneratedDatasetSummary["access"]>;
/** `api_error` is the SDK's own code, for an answer without one. */
export type ErrorCode = Open<GeneratedErrorResponse["error"] | "api_error">;

export type DatasetSummary = Omit<
  GeneratedDatasetSummary,
  "id" | "schema_family" | "access"
> & {
  /** The name you use in the address. */
  id: DatasetId;
  /** Datasets of one family have the same fields. */
  schema_family: SchemaFamily;
  /** The Free plan gets 25 rows of a `paid` dataset. */
  access: DatasetAccess;
};

export type DatasetDescription = Omit<
  GeneratedDatasetDescription,
  "dataset" | "schema_family" | "access"
> & {
  /** The name you use in the address. */
  dataset: DatasetId;
  /** Datasets of one family have the same fields. */
  schema_family: SchemaFamily;
  /** The Free plan gets 25 rows of a `paid` dataset. */
  access: DatasetAccess;
};

export type ErrorResponse = Omit<GeneratedErrorResponse, "error"> & {
  /** What went wrong. */
  error: ErrorCode;
};
