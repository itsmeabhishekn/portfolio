import { invalidateCache } from "@/lib/queryCache";
import {
  getAccessToken,
  getDemoToken,
  reportRejected,
  setDemoToken,
} from "@/services/api/session";

export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly debug: string;

  constructor(
    message: string,
    code = "unknown",
    status = 500,
    debug = message,
  ) {
    super(message);
    this.name = "ApiError";
    this.code = code;
    this.status = status;
    this.debug = debug;
  }
}

export const notFound = (entity: string, id: string): ApiError =>
  new ApiError(`${entity} ${id} was not found.`, "not_found", 404);

const NETWORK_MESSAGE =
  "Unable to load your workout. Check your connection and try again.";

const UNAUTHORIZED_MESSAGE = "Your session has ended. Sign in again.";

function apiBaseUrl(): string {
  const value = import.meta.env.VITE_API_BASE_URL;
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new ApiError(
      "The app is missing its API configuration.",
      "config",
      500,
      "VITE_API_BASE_URL is not set",
    );
  }
  return value.replace(/\/$/, "");
}

function joinUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${apiBaseUrl()}${normalized}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function messageFromErrorBody(payload: unknown, fallback: string): string {
  if (!isRecord(payload)) {
    return fallback;
  }
  const message = payload.message;
  if (typeof message === "string" && message.trim().length > 0) {
    return message;
  }
  if (Array.isArray(message)) {
    const first = message.find((item) => typeof item === "string");
    if (typeof first === "string" && first.trim().length > 0) {
      return first;
    }
  }
  return fallback;
}

function statusCodeFromErrorBody(payload: unknown, fallback: number): number {
  if (isRecord(payload) && typeof payload.statusCode === "number") {
    return payload.statusCode;
  }
  return fallback;
}

function errorNameFromBody(payload: unknown, fallback: string): string {
  if (isRecord(payload) && typeof payload.error === "string") {
    return payload.error;
  }
  return fallback;
}

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text.trim().length === 0) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new ApiError(
      "The server returned an unexpected response.",
      "invalid_response",
      response.status,
      text.slice(0, 300),
    );
  }
}

function unwrapData(payload: unknown, status: number): unknown {
  if (!isRecord(payload) || !("data" in payload)) {
    throw new ApiError(
      "The server returned an unexpected response.",
      "invalid_response",
      status,
      "Missing data envelope",
    );
  }
  return payload.data;
}

function logFailure(path: string, error: ApiError): void {
  console.error(`[Squat API] ${path} ${error.status} ${error.code}: ${error.debug}`);
}

interface Fetched {
  status: number;
  ok: boolean;
  statusText: string;
  /** The parsed body, or why it could not be read. */
  payload: unknown;
  unreadable: ApiError | null;
}

async function send(url: string, init: RequestInit): Promise<Fetched> {
  const response = await fetch(url, init);
  try {
    const payload = await readJson(response);
    return {
      status: response.status,
      ok: response.ok,
      statusText: response.statusText,
      payload,
      unreadable: null,
    };
  } catch (caught: unknown) {
    if (!(caught instanceof ApiError)) {
      throw caught;
    }
    return {
      status: response.status,
      ok: response.ok,
      statusText: response.statusText,
      payload: null,
      unreadable: caught,
    };
  }
}

// Reads already on their way: screens that ask for the same thing at the same
// moment (the header and Home both want the open workout) share one request.
const inFlight = new Map<string, Promise<Fetched>>();

export async function apiRequest<T>(
  path: string,
  options: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    parse: (value: unknown) => T;
    notFoundValue?: T;
    /**
     * Whether a successful write should make other screens refetch. Off for
     * writes nothing else shows (a set or a note mid-workout).
     */
    invalidates?: boolean;
  },
): Promise<T> {
  const url = joinUrl(path);
  const method = options.method ?? "GET";
  let fetched: Fetched;

  const token = await getAccessToken();

  try {
    const init: RequestInit = {
      method,
      headers: {
        Accept: "application/json",
        ...(options.body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
        ...(token === null ? {} : { Authorization: `Bearer ${token}` }),
      },
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    };
    if (method === "GET") {
      const key = `${token ?? ""} ${url}`;
      let shared = inFlight.get(key);
      if (shared === undefined) {
        shared = send(url, init).finally(() => inFlight.delete(key));
        inFlight.set(key, shared);
      }
      fetched = await shared;
    } else {
      fetched = await send(url, init);
    }
  } catch (caught: unknown) {
    const debug =
      caught instanceof Error ? caught.message : "Network request failed";
    const error = new ApiError(NETWORK_MESSAGE, "network", 0, debug);
    logFailure(path, error);
    throw error;
  }

  const response = fetched;
  if (fetched.unreadable !== null) {
    logFailure(path, fetched.unreadable);
    throw fetched.unreadable;
  }
  const payload = fetched.payload;

  if (response.status === 404 && options.notFoundValue !== undefined) {
    return options.notFoundValue;
  }

  if (!response.ok) {
    const debug = messageFromErrorBody(payload, response.statusText);
    const status = statusCodeFromErrorBody(payload, response.status);
    const code = errorNameFromBody(payload, "http_error")
      .toLowerCase()
      .replace(/\s+/g, "_");

    // This is what moves the app back to the login screen, wherever the
    // rejected request came from.
    if (response.status === 401 && token !== null) {
      if (token === getDemoToken()) {
        setDemoToken(null);
      } else {
        reportRejected();
      }
    }

    const message =
      status === 401
        ? UNAUTHORIZED_MESSAGE
        : status === 404
          ? "We couldn't find that workout."
          : status === 400 || status === 403 || status === 409
            ? debug
            : status === 0
              ? NETWORK_MESSAGE
              : method === "PATCH"
                ? "We couldn't save that change. Try again."
                : method === "GET"
                  ? "We couldn't load your workout. Try again."
                  : "We couldn't complete that request. Try again.";
    const error = new ApiError(message, code, status, debug);
    logFailure(path, error);
    throw error;
  }

  // Any write may change what other screens show; make them refetch.
  if (method !== "GET" && options.invalidates !== false) {
    invalidateCache();
  }

  try {
    return options.parse(unwrapData(payload, response.status));
  } catch (caught: unknown) {
    if (caught instanceof ApiError) {
      logFailure(path, caught);
      throw caught;
    }
    const error = new ApiError(
      "The server returned an unexpected response.",
      "invalid_response",
      response.status,
      caught instanceof Error ? caught.message : "Parse failed",
    );
    logFailure(path, error);
    throw error;
  }
}

export function loadFailureCopy(error: Error | null): {
  title: string;
  body: string;
} {
  if (error instanceof ApiError && error.code === "network") {
    return {
      title: "Unable to load your workout.",
      body: "Check your connection and try again.",
    };
  }
  if (error instanceof ApiError && error.status === 404) {
    return {
      title: "Workout not found.",
      body: "We couldn't find that workout. Try again from Home.",
    };
  }
  return {
    title: "Something went wrong.",
    body: "We couldn't load your workout. Try again.",
  };
}
