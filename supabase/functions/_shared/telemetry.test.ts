import { assertEquals } from "jsr:@std/assert@1";
import { edgeTelemetry, parseOtlpHeaders } from "./telemetry.ts";

Deno.test("parseOtlpHeaders: Grafana Cloud's URL-encoded Basic header", () => {
  assertEquals(parseOtlpHeaders("Authorization=Basic%20MTIzOmdsY18%3D"), { Authorization: "Basic MTIzOmdsY18=" });
  assertEquals(parseOtlpHeaders("a=1, b = two ,bad,=x"), { a: "1", b: "two" });
  assertEquals(parseOtlpHeaders(undefined), {});
});

Deno.test("edgeTelemetry: off without an endpoint; serve() still answers", async () => {
  Deno.env.delete("OTEL_EXPORTER_OTLP_ENDPOINT");
  const telemetry = edgeTelemetry("test");
  assertEquals(telemetry.enabled, false);
  const ok = telemetry.serve(() => new Response("ok", { status: 201 }));
  assertEquals((await ok(new Request("http://x/"))).status, 201);
  const crash = telemetry.serve(() => {
    throw new Error("boom");
  });
  assertEquals((await crash(new Request("http://x/", { method: "POST" }))).status, 500);
});

Deno.test("edgeTelemetry: sends OTLP/JSON with the parsed headers; a refusal never throws", async () => {
  let seen: { auth: string | null; body: any } | null = null;
  const server = Deno.serve({ port: 0, onListen: () => {} }, async (req) => {
    seen = { auth: req.headers.get("authorization"), body: await req.json() };
    return new Response("nope", { status: 401 });
  });
  Deno.env.set("OTEL_EXPORTER_OTLP_ENDPOINT", `http://localhost:${server.addr.port}/otlp/`);
  Deno.env.set("OTEL_EXPORTER_OTLP_HEADERS", "Authorization=Basic%20abc");
  try {
    const telemetry = edgeTelemetry("svc");
    telemetry.log("warn", "hello", { n: 2, f: 1.5, ok: true, skip: undefined });
    await telemetry.flush();
    assertEquals(seen!.auth, "Basic abc");
    const resourceLogs = seen!.body.resourceLogs[0];
    const record = resourceLogs.scopeLogs[0].logRecords[0];
    assertEquals(resourceLogs.resource.attributes.find((a: any) => a.key === "service.name").value, { stringValue: "svc" });
    assertEquals([record.severityText, record.severityNumber, record.body.stringValue], ["WARN", 13, "hello"]);
    assertEquals(record.attributes, [
      { key: "n", value: { intValue: "2" } },
      { key: "f", value: { doubleValue: 1.5 } },
      { key: "ok", value: { boolValue: true } },
    ]);
    await telemetry.flush(); // nothing queued: no second request
  } finally {
    Deno.env.delete("OTEL_EXPORTER_OTLP_ENDPOINT");
    Deno.env.delete("OTEL_EXPORTER_OTLP_HEADERS");
    await server.shutdown();
  }
});
