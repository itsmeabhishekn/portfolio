// OpenTelemetry logs for Supabase Edge Functions, sent to Grafana Cloud (or any
// OTLP backend) as OTLP/JSON over HTTP. No SDK: the full OpenTelemetry SDK is
// too heavy for an edge function's cold start, and logs are all these need.
//
// Switched on by the same secrets as the GitHub jobs:
//   supabase secrets set OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-prod-<region>.grafana.net/otlp
//   supabase secrets set "OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic%20<base64 of instanceId:token>"
// Without OTEL_EXPORTER_OTLP_ENDPOINT, lines only go to the function log, as before.
//
// Lines are buffered and sent once per request, after the response, through
// EdgeRuntime.waitUntil: the caller never waits for Grafana, and a failed send
// is printed and dropped, never thrown.

export type Level = "info" | "warn" | "error";
type Attrs = Record<string, string | number | boolean | null | undefined>;

type AnyValue = { stringValue: string } | { intValue: string } | { doubleValue: number } | { boolValue: boolean };
type KeyValue = { key: string; value: AnyValue };
type LogRecord = {
  timeUnixNano: string;
  observedTimeUnixNano: string;
  severityNumber: number;
  severityText: string;
  body: { stringValue: string };
  attributes: KeyValue[];
};

const SEVERITY: Record<Level, number> = { info: 9, warn: 13, error: 17 };
const MAX_BUFFER = 200;
const SEND_TIMEOUT_MS = 5_000;

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void } | undefined;

function toValue(value: string | number | boolean): AnyValue {
  if (typeof value === "boolean") return { boolValue: value };
  if (typeof value === "number") return Number.isInteger(value) ? { intValue: String(value) } : { doubleValue: value };
  return { stringValue: value };
}

function toAttributes(attributes: Attrs | undefined): KeyValue[] {
  return Object.entries(attributes ?? {}).flatMap(([key, value]) =>
    value === undefined || value === null ? [] : [{ key, value: toValue(value) }]
  );
}

/** "a=1,Authorization=Basic%20xyz" -> headers, as the OTel spec defines OTEL_EXPORTER_OTLP_HEADERS. */
export function parseOtlpHeaders(text: string | undefined): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const pair of (text ?? "").split(",")) {
    const at = pair.indexOf("=");
    if (at <= 0) continue;
    const key = pair.slice(0, at).trim();
    const value = pair.slice(at + 1).trim();
    try {
      headers[key] = decodeURIComponent(value);
    } catch {
      headers[key] = value;
    }
  }
  return headers;
}

export type EdgeTelemetry = {
  readonly enabled: boolean;
  /** Prints the line (as before) and queues it for Grafana. */
  log(level: Level, message: string, attributes?: Attrs): void;
  /** Sends what is queued. Never throws. */
  flush(): Promise<void>;
  /** Deno.serve handler that logs one line per request and flushes after the response. */
  serve(handler: (req: Request) => Response | Promise<Response>): (req: Request) => Promise<Response>;
};

export function edgeTelemetry(serviceName: string): EdgeTelemetry {
  const endpoint = Deno.env.get("OTEL_EXPORTER_OTLP_ENDPOINT")?.trim().replace(/\/+$/, "");
  const enabled = Boolean(endpoint) && Deno.env.get("OTEL_SDK_DISABLED") !== "true";
  const headers = { ...parseOtlpHeaders(Deno.env.get("OTEL_EXPORTER_OTLP_HEADERS")), "Content-Type": "application/json" };
  const resource = toAttributes({
    "service.name": serviceName,
    "service.namespace": "portfolio",
    "deployment.environment.name": Deno.env.get("SB_REGION") ? "production" : "local",
    "cloud.provider": "supabase",
    "cloud.region": Deno.env.get("SB_REGION"),
    "faas.name": serviceName,
  });
  let buffer: LogRecord[] = [];

  const print = (level: Level, message: string, attributes?: Attrs) => {
    const extra = attributes && Object.keys(attributes).length ? ` ${JSON.stringify(attributes)}` : "";
    (level === "error" ? console.error : level === "warn" ? console.warn : console.log)(`${message}${extra}`);
  };

  const telemetry: EdgeTelemetry = {
    enabled,
    log(level, message, attributes) {
      print(level, message, attributes);
      if (!enabled) return;
      const now = `${BigInt(Date.now()) * 1_000_000n}`;
      buffer.push({
        timeUnixNano: now,
        observedTimeUnixNano: now,
        severityNumber: SEVERITY[level],
        severityText: level.toUpperCase(),
        body: { stringValue: message },
        attributes: toAttributes(attributes),
      });
      if (buffer.length > MAX_BUFFER) buffer = buffer.slice(-MAX_BUFFER);
    },
    async flush() {
      if (!enabled || buffer.length === 0) return;
      const logRecords = buffer;
      buffer = [];
      try {
        const res = await fetch(`${endpoint}/v1/logs`, {
          method: "POST",
          headers,
          body: JSON.stringify({ resourceLogs: [{ resource: { attributes: resource }, scopeLogs: [{ scope: { name: serviceName }, logRecords }] }] }),
          signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
        });
        if (!res.ok) console.warn(`telemetry: Grafana refused ${logRecords.length} log lines (HTTP ${res.status}): ${(await res.text()).slice(0, 200)}`);
        else await res.body?.cancel();
      } catch (error) {
        console.warn(`telemetry: could not send ${logRecords.length} log lines: ${(error as Error).message}`);
      }
    },
    serve(handler) {
      return async (req) => {
        const started = Date.now();
        const path = new URL(req.url).pathname;
        let response: Response;
        try {
          response = await handler(req);
        } catch (error) {
          telemetry.log("error", `unhandled: ${(error as Error)?.message ?? String(error)}`, { event: "unhandled_error", "http.request.method": req.method });
          response = new Response(JSON.stringify({ error: "Something went wrong." }), { status: 500, headers: { "Content-Type": "application/json" } });
        }
        const status = response.status;
        // OPTIONS preflights are noise; every other call gets one line.
        if (req.method !== "OPTIONS") {
          telemetry.log(status >= 500 ? "error" : "info", `${req.method} ${path} -> ${status} in ${Date.now() - started} ms`, {
            event: "request",
            "http.request.method": req.method,
            "http.response.status_code": status,
            "duration_ms": Date.now() - started,
            caller: req.headers.get("x-cron-secret") ? "cron" : "user",
          });
        }
        const sending = telemetry.flush();
        if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(sending);
        else await sending;
        return response;
      };
    },
  };
  return telemetry;
}
