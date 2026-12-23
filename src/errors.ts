import type { ErrorResponse } from "./generated/index.js";

export type ErrorCode = ErrorResponse["error"] | "rate_limited" | "api_error";

export class DataForStartupsError extends Error {
  readonly status: number;
  readonly code: ErrorCode;

  constructor(message: string, status: number, code: ErrorCode = "api_error") {
    super(message);
    this.name = "DataForStartupsError";
    this.status = status;
    this.code = code;
  }

  toJSON(): { name: string; status: number; code: ErrorCode; message: string } {
    return {
      name: this.name,
      status: this.status,
      code: this.code,
      message: this.message,
    };
  }
}

export class AuthenticationError extends DataForStartupsError {
  constructor(
    message: string,
    status: number = 401,
    code: ErrorCode = status === 403 ? "insufficient_scope" : "unauthorized",
  ) {
    super(message, status, code);
    this.name = "AuthenticationError";
  }
}

export class PaymentRequiredError extends DataForStartupsError {
  readonly checkoutUrl?: string;

  constructor(message: string, checkoutUrl?: string) {
    super(message, 402, "payment_required");
    this.name = "PaymentRequiredError";
    this.checkoutUrl = checkoutUrl;
  }

  override toJSON(): {
    name: string;
    status: number;
    code: ErrorCode;
    message: string;
    checkoutUrl?: string;
  } {
    return {
      ...super.toJSON(),
      ...(this.checkoutUrl ? { checkoutUrl: this.checkoutUrl } : {}),
    };
  }
}

export class RateLimitError extends DataForStartupsError {
  readonly retryAfterSeconds?: number;

  constructor(message: string, retryAfterSeconds?: number) {
    super(message, 429, "rate_limited");
    this.name = "RateLimitError";
    this.retryAfterSeconds = retryAfterSeconds;
  }

  override toJSON(): {
    name: string;
    status: number;
    code: ErrorCode;
    message: string;
    retryAfterSeconds?: number;
  } {
    return {
      ...super.toJSON(),
      ...(this.retryAfterSeconds !== undefined
        ? { retryAfterSeconds: this.retryAfterSeconds }
        : {}),
    };
  }
}

export class NotFoundError extends DataForStartupsError {
  constructor(message: string) {
    super(message, 404, "not_found");
    this.name = "NotFoundError";
  }
}

export class InvalidRequestError extends DataForStartupsError {
  constructor(message: string, code: ErrorCode = "invalid_request") {
    super(message, 400, code);
    this.name = "InvalidRequestError";
  }
}

export function parseRetryAfterSeconds(
  headerValue: string | null | undefined,
  nowMs: number = Date.now(),
): number | undefined {
  if (!headerValue) return undefined;
  const trimmed = headerValue.trim();
  if (!trimmed) return undefined;

  if (/^\d+$/.test(trimmed)) {
    const seconds = Number.parseInt(trimmed, 10);
    return Number.isFinite(seconds) && seconds >= 0 ? seconds : undefined;
  }

  const parsedDate = Date.parse(trimmed);
  if (Number.isNaN(parsedDate)) return undefined;
  return Math.max(0, Math.ceil((parsedDate - nowMs) / 1000));
}

function extractErrorFields(payload: unknown): {
  code?: ErrorCode;
  message?: string;
  checkoutUrl?: string;
} {
  if (!payload || typeof payload !== "object") return {};
  const record = payload as Record<string, unknown>;
  const code =
    typeof record.error === "string" ? (record.error as ErrorCode) : undefined;
  const message =
    typeof record.message === "string" ? record.message : undefined;
  const checkoutUrl =
    typeof record.checkout_url === "string" ? record.checkout_url : undefined;
  return { code, message, checkoutUrl };
}

export function createApiError(
  status: number,
  payload: unknown,
  headers?: Headers,
): DataForStartupsError {
  const { code, message, checkoutUrl } = extractErrorFields(payload);
  const safeMessage =
    message ?? `DataForStartups API request failed with status ${status}.`;

  if (status === 401 || status === 403) {
    return new AuthenticationError(
      safeMessage,
      status,
      code ?? (status === 403 ? "insufficient_scope" : "unauthorized"),
    );
  }

  if (status === 402) {
    return new PaymentRequiredError(safeMessage, checkoutUrl);
  }

  if (status === 429) {
    const retryAfterSeconds = parseRetryAfterSeconds(
      headers?.get("retry-after"),
    );
    return new RateLimitError(safeMessage, retryAfterSeconds);
  }

  if (status === 404) {
    return new NotFoundError(safeMessage);
  }

  if (status === 400) {
    return new InvalidRequestError(safeMessage, code ?? "invalid_request");
  }

  return new DataForStartupsError(safeMessage, status, code ?? "api_error");
}
