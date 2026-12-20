import assert from "node:assert/strict";
import { test } from "node:test";
import { startTelemetry } from "../src/telemetry.ts";

test("telemetry: off and harmless without OTEL_EXPORTER_OTLP_ENDPOINT", async () => {
  const saved = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  try {
    const telemetry = await startTelemetry("test");
    assert.equal(telemetry.enabled, false);
    telemetry.log("error", "ignored", { a: 1 });
    telemetry.gauge("ignored", 1);
    await telemetry.shutdown();
  } finally {
    if (saved !== undefined) process.env.OTEL_EXPORTER_OTLP_ENDPOINT = saved;
  }
});

test("telemetry: an unreachable backend never throws and shutdown gives up on time", async () => {
  const saved = process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
  // Nothing listens on port 9 (discard); the export fails or hangs.
  process.env.OTEL_EXPORTER_OTLP_ENDPOINT = "http://127.0.0.1:9";
  try {
    const telemetry = await startTelemetry("test");
    assert.equal(telemetry.enabled, true);
    telemetry.log("info", "hello", { n: 1, skip: undefined });
    telemetry.gauge("test_value", 3, { source: "x" });
    telemetry.gauge("test_value", Number.NaN); // dropped, not thrown
    const started = Date.now();
    await telemetry.shutdown(2_000);
    assert.ok(Date.now() - started < 5_000);
    telemetry.log("info", "after shutdown is ignored");
  } finally {
    if (saved === undefined) delete process.env.OTEL_EXPORTER_OTLP_ENDPOINT;
    else process.env.OTEL_EXPORTER_OTLP_ENDPOINT = saved;
  }
});
