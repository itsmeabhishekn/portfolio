/**
 * OpenTelemetry logs and metrics for a short batch run, sent over OTLP
 * (protobuf over HTTP) to Grafana Cloud or any other OTLP backend.
 *
 * Switched on by the standard variables that Grafana Cloud's "OpenTelemetry"
 * setup page gives you:
 *   OTEL_EXPORTER_OTLP_ENDPOINT   e.g. https://otlp-gateway-prod-ap-south-1.grafana.net/otlp
 *   OTEL_EXPORTER_OTLP_HEADERS    e.g. Authorization=Basic%20<base64 of instanceId:token>
 * Without OTEL_EXPORTER_OTLP_ENDPOINT (or with OTEL_SDK_DISABLED=true) every call
 * here does nothing, and nothing is loaded.
 *
 * Telemetry must never break the run: nothing here throws, and shutdown() gives
 * up after a few seconds if the backend does not answer.
 *
 * Metrics are gauges with the unit in the name (no OTel unit set), so the
 * Prometheus name in Grafana is exactly the name given here, with no added
 * suffix. A batch run records each gauge once; the final export happens in
 * shutdown(). Query them with last_over_time(name[26h]) and similar.
 *
 * The same file is in job-crawler/src and news-digest/src: keep them in step.
 */
import { diag, DiagConsoleLogger, DiagLogLevel, SeverityNumber, type Attributes, type Gauge, type Logger } from "@opentelemetry/api";

export type Level = "info" | "warn" | "error";
type Attrs = Record<string, string | number | boolean | undefined>;

export type Telemetry = {
  readonly enabled: boolean;
  /** One log line, with optional attributes (searchable in Loki as structured metadata). */
  log(level: Level, message: string, attributes?: Attrs): void;
  /** Sets a gauge, e.g. gauge("job_crawl_jobs_new", 12). Unit belongs in the name. */
  gauge(name: string, value: number, attributes?: Attrs, description?: string): void;
  /** Sends everything still buffered. Never throws; waits at most timeoutMs. */
  shutdown(timeoutMs?: number): Promise<void>;
};

const SEVERITY: Record<Level, SeverityNumber> = {
  info: SeverityNumber.INFO,
  warn: SeverityNumber.WARN,
  error: SeverityNumber.ERROR,
};

const noop: Telemetry = {
  enabled: false,
  log: () => undefined,
  gauge: () => undefined,
  shutdown: async () => undefined,
};

function clean(attributes: Attrs | undefined): Attributes | undefined {
  if (!attributes) return undefined;
  const out: Attributes = {};
  for (const [key, value] of Object.entries(attributes)) if (value !== undefined) out[key] = value;
  return out;
}

/** Attributes that say which run this was: shown with every log line and on target_info. */
function runAttributes(): Attrs {
  const env = process.env;
  const inActions = env.GITHUB_ACTIONS === "true";
  return {
    "deployment.environment.name": inActions ? "production" : "local",
    "cicd.pipeline.name": env.GITHUB_WORKFLOW,
    "cicd.pipeline.run.id": env.GITHUB_RUN_ID,
    "cicd.pipeline.run.url.full":
      env.GITHUB_RUN_ID && env.GITHUB_REPOSITORY
        ? `${env.GITHUB_SERVER_URL ?? "https://github.com"}/${env.GITHUB_REPOSITORY}/actions/runs/${env.GITHUB_RUN_ID}`
        : undefined,
    "github.event_name": env.GITHUB_EVENT_NAME,
    "vcs.ref.head.revision": env.GITHUB_SHA,
  };
}

/**
 * Starts telemetry for one run of `serviceName`. Loads the SDK only when an
 * endpoint is set, so a local run without one pays nothing.
 */
export async function startTelemetry(serviceName: string, serviceVersion = "0.1.0"): Promise<Telemetry> {
  const env = process.env;
  if (!env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim() || env.OTEL_SDK_DISABLED === "true") return noop;

  try {
    // Export failures (wrong token, wrong region) are printed, not thrown.
    diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.WARN);

    const [{ resourceFromAttributes }, { LoggerProvider, BatchLogRecordProcessor }, { MeterProvider, PeriodicExportingMetricReader }, { OTLPLogExporter }, { OTLPMetricExporter }] =
      await Promise.all([
        import("@opentelemetry/resources"),
        import("@opentelemetry/sdk-logs"),
        import("@opentelemetry/sdk-metrics"),
        import("@opentelemetry/exporter-logs-otlp-proto"),
        import("@opentelemetry/exporter-metrics-otlp-proto"),
      ]);

    const resource = resourceFromAttributes(
      clean({
        "service.name": serviceName,
        "service.namespace": "portfolio",
        "service.version": serviceVersion,
        // One instance per run, so two runs never overwrite each other's series.
        "service.instance.id": env.GITHUB_RUN_ID ? `gha-${env.GITHUB_RUN_ID}-${env.GITHUB_RUN_ATTEMPT ?? "1"}` : `local-${process.pid}`,
        ...runAttributes(),
      })!,
    );

    // Endpoint, headers and timeout come from the OTEL_EXPORTER_OTLP_* variables.
    const loggerProvider = new LoggerProvider({
      resource,
      processors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter(), scheduledDelayMillis: 2_000 })],
    });
    const meterProvider = new MeterProvider({
      resource,
      readers: [
        new PeriodicExportingMetricReader({
          exporter: new OTLPMetricExporter(),
          // Gauges are set near the end of the run; shutdown() does the export
          // that matters. The interval is only a safety net for long runs.
          exportIntervalMillis: 60_000,
          exportTimeoutMillis: 10_000,
        }),
      ],
    });

    const logger: Logger = loggerProvider.getLogger(serviceName);
    const meter = meterProvider.getMeter(serviceName);
    const gauges = new Map<string, Gauge>();
    let closed = false;

    return {
      enabled: true,
      log(level, message, attributes) {
        if (closed) return;
        try {
          logger.emit({
            severityNumber: SEVERITY[level],
            severityText: level.toUpperCase(),
            body: message,
            attributes: clean(attributes),
          });
        } catch {
          // never let telemetry break the run
        }
      },
      gauge(name, value, attributes, description) {
        if (closed || !Number.isFinite(value)) return;
        try {
          let gauge = gauges.get(name);
          if (!gauge) gauges.set(name, (gauge = meter.createGauge(name, description ? { description } : undefined)));
          gauge.record(value, clean(attributes));
        } catch {
          // never let telemetry break the run
        }
      },
      async shutdown(timeoutMs = 15_000) {
        if (closed) return;
        closed = true;
        let timer: NodeJS.Timeout | undefined;
        const giveUp = new Promise<void>((resolve) => {
          timer = setTimeout(() => {
            console.warn(`telemetry: gave up sending after ${timeoutMs / 1000}s`);
            resolve();
          }, timeoutMs);
          timer.unref();
        });
        const flush = Promise.allSettled([loggerProvider.shutdown(), meterProvider.shutdown()]).then((results) => {
          for (const result of results) {
            if (result.status === "rejected") console.warn(`telemetry: ${String(result.reason)}`);
          }
        });
        await Promise.race([flush, giveUp]);
        clearTimeout(timer);
      },
    };
  } catch (error) {
    console.warn(`telemetry: disabled, could not start: ${error instanceof Error ? error.message : String(error)}`);
    return noop;
  }
}
