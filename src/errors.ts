import type { ErrorCode } from "./types.js";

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

/** HTTP 402. `code` tells `payment_required` from `row_limit_reached`. */
export class PaymentRequiredError extends DataForStartupsError {
  /** Where to upgrade, if that helps. */
  readonly checkoutUrl?: string;
  /** When you get new rows, if you used those of this month (ISO 8601). */
  readonly resetsAt?: string;

  constructor(
    message: string,
    checkoutUrl?: string,
    code: ErrorCode = "payment_required",
    resetsAt?: string,
  ) {
    super(message, 402, code);
    this.name = "PaymentRequiredError";
    this.checkoutUrl = checkoutUrl;
    this.resetsAt = resetsAt;
  }

  override toJSON(): {
    name: string;
    status: number;
    code: ErrorCode;
    message: string;
    checkoutUrl?: string;
    resetsAt?: string;
  } {
    return {
      ...super.toJSON(),
      ...(this.checkoutUrl ? { checkoutUrl: this.checkoutUrl } : {}),
      ...(this.resetsAt ? { resetsAt: this.resetsAt } : {}),
    };
  }
}

export class RateLimitError extends DataForStartupsError {
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    retryAfterSeconds?: number,
    code: ErrorCode = "rate_limited",
  ) {
    super(message, 429, code);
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
  constructor(message: string, code: ErrorCode = "not_found") {
    super(message, 404, code);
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
  resetsAt?: string;
} {
  if (!payload || typeof payload !== "object") return {};
  const record = payload as Record<string, unknown>;
  const code = typeof record.error === "string" ? record.error : undefined;
  const message =
    typeof record.message === "string" ? record.message : undefined;
  const checkoutUrl =
    typeof record.checkout_url === "string" ? record.checkout_url : undefined;
  const resetsAt =
    typeof record.resets_at === "string" ? record.resets_at : undefined;
  return { code, message, checkoutUrl, resetsAt };
}

export function createApiError(
  status: number,
  payload: unknown,
  headers?: Headers,
): DataForStartupsError {
  const { code, message, checkoutUrl, resetsAt } = extractErrorFields(payload);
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
    return new PaymentRequiredError(safeMessage, checkoutUrl, code, resetsAt);
  }

  if (status === 429) {
    const retryAfterSeconds = parseRetryAfterSeconds(
      headers?.get("retry-after"),
    );
    return new RateLimitError(safeMessage, retryAfterSeconds, code);
  }

  if (status === 404) {
    return new NotFoundError(safeMessage, code);
  }

  if (status === 400) {
    return new InvalidRequestError(safeMessage, code ?? "invalid_request");
  }

  return new DataForStartupsError(safeMessage, status, code ?? "api_error");
}
