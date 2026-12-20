import { ArchitectureDiagram } from "@/components/ArchitectureDiagram";
import { C, Callout, H2, H3, Li, Ol, P, Pre, Table, Ul } from "@/components/writing/Prose";
import type { DiagramLayer } from "@/data/case-studies";

export const toc = [
  { id: "at-a-glance", label: "At a glance" },
  { id: "problem", label: "The problem" },
  { id: "choosing", label: "Choosing the tools" },
  { id: "otel", label: "OpenTelemetry in five minutes" },
  { id: "architecture", label: "Architecture" },
  { id: "batch-jobs", label: "Instrumenting batch jobs" },
  { id: "edge", label: "Edge functions without the SDK" },
  { id: "alerts", label: "Alerts as code" },
  { id: "dashboard-uptime", label: "Dashboard and uptime" },
  { id: "frontend", label: "Frontend, switched off" },
  { id: "verify", label: "Verifying before production" },
  { id: "what-broke", label: "What broke" },
  { id: "cost", label: "What it costs" },
  { id: "next", label: "What I'd do next" },
  { id: "glossary", label: "Glossary" },
];

const architecture: DiagramLayer[] = [
  {
    label: "Producers (no server of mine)",
    nodes: [
      { name: "job-crawler, news-digest", detail: "Node.js on GitHub Actions. OpenTelemetry SDK: logs + gauges, OTLP/protobuf" },
      { name: "3 Supabase Edge Functions", detail: "Deno. A 155-line OTLP/JSON log sender, flushed after the response" },
      { name: "Website (static on S3 + CloudFront)", detail: "Grafana Faro for errors and Web Vitals. Built, switched off" },
    ],
  },
  {
    label: "Transport",
    nodes: [
      { name: "OTLP over HTTPS", detail: "Standard OTEL_EXPORTER_OTLP_ENDPOINT / _HEADERS variables, Basic auth" },
      { name: "Synthetic Monitoring probes", detail: "6 HTTP checks from 3 locations every 5 minutes" },
    ],
  },
  {
    label: "Grafana Cloud (free tier)",
    nodes: [
      { name: "Loki", detail: "Logs, labelled by service_name; attributes as structured metadata" },
      { name: "Mimir", detail: "Prometheus-compatible metrics: heartbeats and per-source counts" },
      { name: "Grafana Alerting", detail: "10 rules from rules.json, routed to email by a team label" },
      { name: "Dashboard", detail: "26 panels in 4 rows, from dashboard.json" },
    ],
  },
];

export function Content() {
  return (
    <>
      <H2 id="at-a-glance">At a glance</H2>
      <P>
        This site has a few parts that run without anyone watching: a <strong>job crawler</strong> that collects postings
        every morning, a <strong>news digest</strong> that summarises the day’s tech news with Gemini, and an{" "}
        <strong>email sender</strong> that sends job applications I have approved. None of them runs on a server I
        manage. The crawler and digest are GitHub Actions workflows started by <C>pg_cron</C> in Supabase; the sender is
        a Supabase Edge Function that pg_cron calls every two minutes in office hours.
      </P>
      <P>
        That is cheap and simple, but it had one real weakness: <strong>when something failed, nothing told me</strong>.
        This is how I fixed that, for $0 a month, with OpenTelemetry and Grafana Cloud.
      </P>
      <Table
        head={["What", "Result"]}
        rows={[
          ["Services instrumented", "5: job-crawler, news-digest, send-applications, job-crawl-trigger, habit-widget"],
          ["Alert rules", "10, kept as code in observability/grafana/rules.json"],
          ["Dashboard", "26 panels in 4 rows, kept as code in dashboard.json"],
          ["Uptime checks", "6 (site pages, both resume PDFs, one edge function)"],
          ["Servers added", "0"],
          ["Monthly cost", "$0, a small fraction of Grafana Cloud’s free tier"],
          ["Effect on the jobs", "Off without credentials; never fails a run; at most 15 s at exit to flush"],
        ]}
      />
      <Callout title="Status when I wrote this">
        <p>
          Crawler and digest telemetry, the alerts, the dashboard and the uptime checks are live. The edge-function code
          is merged and tested and goes out with the next function deploy. Frontend monitoring is built but switched off
          (the reason is below).
        </p>
      </Callout>

      <H2 id="problem">The problem: failures nobody sees</H2>
      <P>
        Background jobs fail quietly. Before this work, every one of these could happen and I would only notice days
        later, by chance:
      </P>
      <Table
        head={["Failure", "Why it was invisible"]}
        rows={[
          ["The crawl never starts", "GitHub’s own cron has started it 11 to 15 hours late. If pg_cron also stopped, nothing ran, so nothing failed."],
          ["A scraper breaks", "A site changes its HTML, the adapter returns 0 jobs, and the run still ends “succeeded”."],
          ["The digest loses its AI step", "If every Gemini model is busy, the day is saved keyword-only. Correct behaviour, but I wanted to know."],
          ["An application email fails", "If Gmail’s sign-in expires, the sender switches itself off. The only sign was a red row in a tab I might not open."],
          ["A resume PDF goes missing", "The sender refuses to attach an HTML error page, so applications stop."],
          ["The site goes down", "No one checks a portfolio site at 3 a.m."],
        ]}
      />
      <P>
        The pattern: two of the worst cases are <strong>absences</strong> (a job that never ran, a source that found
        nothing). Error trackers never see an absence, because no error is thrown. So I needed more than error
        reporting.
      </P>

      <H2 id="choosing">Choosing the tools</H2>
      <P>I compared three realistic options, all free:</P>
      <Table
        head={["Option", "Good", "Not so good"]}
        rows={[
          [
            "A mix: Sentry + Healthchecks.io + UptimeRobot",
            "Each tool is best at its one job; least code",
            "Three accounts and three alert systems; no place to see trends such as jobs per source over time",
          ],
          [
            "Self-hosted LGTM (Loki, Grafana, Tempo, Mimir)",
            "Full control; teaches operating the stack",
            "Needs an always-on VM with about 1.5 to 2 GB of RAM, plus TLS, auth, backups and upgrades. More work running the monitoring than the project",
          ],
          [
            "Grafana Cloud free tier + OpenTelemetry",
            "Same LGTM stack, hosted; logs, metrics, alerts, dashboards and uptime checks in one place",
            "More setup than one-purpose tools; 14-day retention; Sentry is still better at grouping errors",
          ],
        ]}
      />
      <P>
        I chose the third. The deciding reason was <strong>OpenTelemetry</strong>: the code I write sends a vendor-neutral
        format, so moving to Datadog, New Relic or a self-hosted SigNoz later means changing two environment variables,
        not the instrumentation.
      </P>

      <H2 id="otel">OpenTelemetry in five minutes</H2>
      <P>Four terms carry most of this article:</P>
      <Ul>
        <Li>
          <strong>OpenTelemetry (OTel)</strong> is a standard and a set of SDKs for producing telemetry: logs, metrics and
          traces.
        </Li>
        <Li>
          <strong>OTLP</strong> is its wire protocol. It is plain HTTP: a POST to <C>/v1/logs</C> or <C>/v1/metrics</C>{" "}
          with a protobuf or JSON body. Any OTel backend accepts it, the way any mail server accepts SMTP.
        </Li>
        <Li>
          A <strong>resource</strong> describes who sent the data (<C>service.name</C>, <C>service.instance.id</C>). In
          Grafana it becomes labels such as <C>service_name</C>, <C>job</C> and <C>instance</C>.
        </Li>
        <Li>
          A <strong>gauge</strong> is a metric that holds a current value (“jobs found this run: 36”), unlike a{" "}
          <strong>counter</strong>, which only goes up.
        </Li>
      </Ul>
      <P>
        Every OTel SDK reads the same environment variables. Grafana Cloud gives you two, and they are all my code
        needs:
      </P>
      <Pre title="the only configuration">{`
OTEL_EXPORTER_OTLP_ENDPOINT=https://otlp-gateway-prod-<region>.grafana.net/otlp
OTEL_EXPORTER_OTLP_HEADERS=Authorization=Basic%20<base64 of instanceId:token>
`}</Pre>

      <H2 id="architecture">Architecture</H2>
      <P>
        Data only flows one way: from code I already run, straight to Grafana Cloud. There is no collector or agent in
        between, because there is no machine of mine to run one on.
      </P>
      <div className="mt-6">
        <ArchitectureDiagram layers={architecture} />
      </div>

      <H2 id="batch-jobs">Instrumenting short batch jobs</H2>
      <P>
        Most OpenTelemetry examples assume a long-running web server. A crawl is different: it starts, works for a few
        minutes and exits. Four design rules came out of that.
      </P>

      <H3>1. Off by default, and never the reason a run fails</H3>
      <P>
        The helper, <C>job-crawler/src/telemetry.ts</C>, returns a do-nothing object unless the endpoint variable is set,
        and it only loads the SDK then. Every call is wrapped so it cannot throw, and shutdown gives up after 15 seconds
        if Grafana does not answer. Export errors are printed through OTel’s diagnostic logger, so a wrong token shows up
        as a clear line in the Actions log instead of failing silently.
      </P>
      <Pre title="job-crawler/src/telemetry.ts (shortened)">{`
export async function startTelemetry(serviceName: string): Promise<Telemetry> {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim()) return noop;
  diag.setLogger(new DiagConsoleLogger(), DiagLogLevel.WARN);
  const resource = resourceFromAttributes({
    "service.name": serviceName,
    // One instance per run, so two runs never overwrite each other's series.
    "service.instance.id": \`gha-\${process.env.GITHUB_RUN_ID}-\${process.env.GITHUB_RUN_ATTEMPT}\`,
  });
  // Endpoint and headers come from the OTEL_EXPORTER_OTLP_* variables.
  const loggerProvider = new LoggerProvider({ resource, processors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })] });
  const meterProvider = new MeterProvider({ resource, readers: [new PeriodicExportingMetricReader({ exporter: new OTLPMetricExporter() })] });
  // ...log() and gauge() wrap emit() and record() in try/catch
}
`}</Pre>

      <H3>2. Gauges, not counters</H3>
      <P>
        A counter is the textbook choice for “jobs found”, but counters are cumulative <em>per process</em>. Every crawl
        is a new process, so each run would start a fresh counter at zero, and functions like <C>increase()</C> would
        be guessing. Instead, each run records <strong>gauges once, at the end</strong>: jobs found, kept and new, per
        source and in total.
      </P>

      <H3>3. A heartbeat for the failure that throws no error</H3>
      <P>
        The most important metric is a timestamp: <C>job_crawl_last_run_timestamp_seconds</C>, set to “now” with a{" "}
        <C>status</C> label when a run ends. “No crawl for 26 hours” then becomes arithmetic:
      </P>
      <Pre title="PromQL: hours since the last good crawl">{`
(time() - max(last_over_time(job_crawl_last_run_timestamp_seconds{status!="failed"}[7d]))) / 3600
`}</Pre>
      <P>
        This catches every way a run can go missing: pg_cron stopped, the GitHub dispatch failed, <C>npm ci</C> broke, or
        the runner timed out. All of them stop the heartbeat.
      </P>

      <H3>4. Each run is its own instance; dry runs send no metrics</H3>
      <P>
        Because <C>service.instance.id</C> is the GitHub run id, every run is a separate series. That makes “the newest
        run” a query of its own: take the run with the latest heartbeat, and join on <C>instance</C>.
      </P>
      <Pre title="PromQL: jobs found per source, newest run only">{`
last_over_time(job_crawl_source_jobs_found[7d])
  and on (instance) topk(1, max by (instance) (last_over_time(job_crawl_last_run_timestamp_seconds[7d])))
`}</Pre>
      <P>
        Local dry runs still send logs but record no metrics, so testing on my laptop can never hide a missed production
        crawl. Metric names carry their unit (<C>_seconds</C>) and set no OTel unit, so the name in Grafana is exactly the
        name in the code, with no suffix added by the conversion to Prometheus.
      </P>

      <H2 id="edge">Edge functions without the SDK</H2>
      <P>
        The full OTel SDK is too heavy for an edge function’s cold start, and these functions only need logs. So{" "}
        <C>supabase/functions/_shared/telemetry.ts</C> builds the OTLP/JSON body by hand (155 lines) and wraps each
        handler:
      </P>
      <Pre title="supabase/functions/send-applications/index.ts">{`
const telemetry = edgeTelemetry("send-applications");

Deno.serve(telemetry.serve(async (req) => {
  // ...unchanged handler...
  const { outcome, level } = outcomeOf(result); // sent | failed | switched_off | idle | held
  telemetry.log(level, result, { event: "send_attempt", outcome });
}));
`}</Pre>
      <P>
        <C>serve()</C> logs one line per request (method, status, duration, cron or user caller), turns an unhandled throw
        into a clean 500 plus an error line, and sends the buffered lines <strong>after</strong> the response through{" "}
        <C>EdgeRuntime.waitUntil</C>. The caller never waits for Grafana, and a failed send is printed and dropped.
      </P>

      <H2 id="alerts">Alerts as code</H2>
      <P>
        Clicking ten alert rules together in a UI is not reproducible. Each rule is a few lines in{" "}
        <C>rules.json</C>, and <C>push.mjs</C> (200 lines, no dependencies) expands them into Grafana’s provisioning
        format and creates or updates them through the HTTP API. Running it twice changes nothing; every object has a
        fixed uid.
      </P>
      <Pre title="observability/grafana/rules.json (one rule)">{`
{
  "uid": "job-crawl-source-empty",
  "title": "Job source found nothing twice",
  "datasource": "prometheus",
  "expr": "count by (source) (count_over_time(job_crawl_source_jobs_found[50h])) >= 2
           unless on (source) max by (source) (max_over_time(job_crawl_source_jobs_found[50h])) > 0",
  "threshold": { "op": "gt", "value": 0 },
  "severity": "warning",
  "summary": "Source {{ $labels.source }} found 0 jobs in every run of the last 2 days."
}
`}</Pre>
      <P>
        That query reads: “sources with at least two runs in 50 hours, <strong>unless</strong> any of those runs found
        something”. Because each run is its own series, counting series counts runs. The result is one alert per broken
        source, which a single “something is wrong” alert could not give me.
      </P>
      <Table
        head={["Alert", "Fires when"]}
        rows={[
          ["Job crawl missed / News digest missed", "the heartbeat is older than 26 hours"],
          ["Job crawl failed / News digest failed", "a run ended with status failed in the last hour"],
          ["Job source found nothing twice", "a source returned 0 jobs in every run of the last 50 hours"],
          ["News feed failing", "a feed errored in every run of the last 50 hours (0 items can be normal for a quiet feed)"],
          ["News digest saved without Gemini", "the day was saved keyword-only"],
          ["Application email failed", "send-applications logged an error: a failed send, a crash, or sending switched off (LogQL)"],
          ["Edge function errors", "the crawl trigger or the habit widget logged an error (LogQL)"],
          ["Site check failing", "most probes failed a portfolio-* uptime check for 10 minutes"],
        ]}
      />
      <P>
        Every rule carries a <C>team=portfolio</C> label, and the script adds one notification route that sends that
        label to my email. The rest of the stack’s routing is left as it was.
      </P>

      <H2 id="dashboard-uptime">Dashboard and uptime checks</H2>
      <P>
        The dashboard has a row per area: crawler, digest, edge functions and uptime. The top of each row answers “is it
        healthy?” (hours since the last run, last status, new items); the middle shows trends per source; the bottom shows
        warnings and errors from Loki. Its data sources are template variables, so the same JSON works on Grafana Cloud
        and on a local Grafana.
      </P>
      <P>
        Uptime comes from Grafana Synthetic Monitoring: six HTTP checks from three probe locations every five minutes. Two
        of them check my resume PDFs, because the email sender cannot apply without them. The checks’ own alerting is off;
        my single “Site check failing” rule covers all six, and only fires when most probes fail for 10 minutes, not on
        one network blip.
      </P>

      <H2 id="frontend">Frontend monitoring, and why it is off</H2>
      <P>
        Grafana Faro would report JavaScript errors and Web Vitals from visitors’ browsers. It is wired in through Next.js’s{" "}
        <C>instrumentation-client.ts</C>, which runs before hydration, and it loads lazily: without{" "}
        <C>NEXT_PUBLIC_FARO_URL</C> at build time no page fetches the 40 KB (gzipped) SDK.
      </P>
      <P>
        It stays off because my privacy page says this site uses <strong>no analytics</strong>, and that page backs the
        Google sign-in consent screen for my apps. Faro records sessions and page timings, which is close enough to
        analytics that the policy should change first. Turning it on is a decision about what I promise visitors, not a
        technical one.
      </P>
      <P>
        Even switched off, it is built to collect little: no console capture, no stored session id, no tracking of
        Supabase calls (their URLs can contain ids), and query strings stripped from every URL.
      </P>

      <H2 id="verify">How I verified it before production</H2>
      <P>
        I did not want the first real test to be production, so I ran the whole pipeline locally against{" "}
        <C>grafana/otel-lgtm</C>, a single Docker image with Grafana, Loki, Prometheus, Tempo and an OTel Collector.
      </P>
      <Ol>
        <li>
          <strong>Real code paths.</strong> I ran the crawler and digest (a dry run, and a failing run with no database
          configured) and the send-applications function under Deno, calling it without a sign-in, with a wrong cron
          secret, and with its configuration missing so it crashed. Then I checked each line and metric in Loki and
          Prometheus by name.
        </li>
        <li>
          <strong>Alerts that actually fire.</strong> I sent simulated runs through the same helper: a source with 0 jobs
          twice, a digest saved without Gemini, a failing uptime probe. Then I read each rule’s state from Grafana’s own
          alert engine and checked that every firing alert routed to the email contact point.
        </li>
        <li>
          <strong>Every dashboard query.</strong> A small script ran each panel’s query through Grafana’s API and failed
          on any error.
        </li>
        <li>
          <strong>The browser.</strong> I built the site with Faro pointed at a mock collector and loaded it in headless
          Chromium, to see exactly what a visitor’s browser would send.
        </li>
        <li>
          <strong>The commit, alone.</strong> Before pushing, I checked the commit out into a clean worktree and ran{" "}
          <C>npm ci</C>, the type check and the tests there, exactly as CI does, so unrelated uncommitted work on my laptop
          could not make it pass.
        </li>
      </Ol>

      <H2 id="what-broke">What broke, and what it taught me</H2>
      <P>Testing found real problems. These are the ones worth remembering.</P>

      <H3>“authentication error: no credentials provided”</H3>
      <P>
        The first production crawl ran fine, but every export got a 401. The message was precise: not “wrong token” but
        “no credentials”, so the <C>Authorization</C> header was not being sent at all. I fed likely secret values into
        the SDK’s own header parser to see which ones lose the header:
      </P>
      <Table
        head={["Secret value", "What the SDK sends"]}
        rows={[
          [<C key="a">Authorization=Basic%20xxx</C>, "Authorization: Basic xxx (correct)"],
          [<C key="b">OTEL_EXPORTER_OTLP_HEADERS=Authorization=…</C>, "a header named OTEL_EXPORTER_OTLP_HEADERS, and no Authorization"],
          [<C key="c">Basic%20xxx</C>, "nothing"],
          [<C key="d">Authorization: Basic xxx</C>, "nothing"],
        ]}
      />
      <P>
        The real cause was simpler: the secret had been saved under the name <C>AUTHORIZATION</C>, so the workflow’s{" "}
        <C>OTEL_EXPORTER_OTLP_HEADERS</C> was empty.
      </P>
      <Callout tone="lesson" title="Lesson">
        <p>
          Read the error text literally before guessing. “No credentials” and “bad credentials” point at different
          bugs. A one-line test of the parser settled in a minute what reading code would not.
        </p>
      </Callout>

      <H3>A query string in the telemetry</H3>
      <P>
        My first Faro filter stripped query strings from the page URL. The headless-browser test still found a test
        value in the payload: navigation and resource timings carry the full URL in their own attributes. The fix strips
        every URL-like attribute. Without that test, the first version would have shipped.
      </P>

      <H3>Panels empty for fresh data</H3>
      <P>
        Over seven days Grafana chose a 20-minute step. A sample from ten minutes ago belongs to a step that has not ended
        yet, so brand-new runs looked missing. The query was right; the reason was step alignment. Separately, panels
        created through the API need <C>range: true</C> set explicitly, which the UI normally adds for you.
      </P>

      <H3>Alert emails must belong to the organisation</H3>
      <P>
        Grafana Cloud refused an email contact point for an address that was not a member of the stack. The script had
        created the rules but stopped before uploading the dashboard. I changed the order and made a refused address a
        warning instead of a crash.
      </P>

      <H3>A token in the wrong window</H3>
      <P>
        During setup an access token ended up pasted into a chat. I revoked it and made a new one. My helper command had
        used zsh-only <C>read</C> syntax, so in bash the paste ran as a command instead of going into a hidden prompt. I
        replaced it with a small bash script that reads the token without echoing it, builds the header, and tests it
        against Grafana before printing anything.
      </P>
      <Callout tone="lesson" title="Lesson">
        <p>
          Treat any secret that left its intended place as leaked: rotate first, investigate after. Then make the safe
          path the easy one.
        </p>
      </Callout>

      <H2 id="cost">What it costs</H2>
      <Ul>
        <Li>
          <strong>Money:</strong> $0. Grafana Cloud’s free tier allows roughly 10k metric series and 50 GB of logs a
          month; this uses a few hundred series and well under 1 GB.
        </Li>
        <Li>
          <strong>Jobs:</strong> a few megabytes of SDK on the runner, and up to 15 seconds at exit to flush. The edge
          functions send after responding, so callers see no difference.
        </Li>
        <Li>
          <strong>Site visitors:</strong> nothing while Faro is off.
        </Li>
        <Li>
          <strong>Code:</strong> one commit of about 3,600 added lines across 25 files, most of it the dashboard JSON,
          lockfiles and tests.
        </Li>
      </Ul>

      <H2 id="next">What I’d do next</H2>
      <Ul>
        <Li>
          <strong>Traces with Tempo:</strong> one span per crawler source, to see where a slow run spends its time.
        </Li>
        <Li>
          <strong>Service-level objectives:</strong> “the digest is saved by 08:00 IST on 99% of days”, measured from the
          heartbeat, with an error budget instead of single alerts.
        </Li>
        <Li>
          <strong>Faro,</strong> after rewriting the privacy page in plain terms.
        </Li>
        <Li>
          <strong>Alert tests in CI:</strong> run the local stack in GitHub Actions and assert that the simulated failures
          still fire, so a rule edit cannot silently break an alert.
        </Li>
      </Ul>

      <H2 id="glossary">Glossary</H2>
      <Table
        head={["Term", "Meaning"]}
        rows={[
          ["OpenTelemetry", "Vendor-neutral standard and SDKs for logs, metrics and traces"],
          ["OTLP", "OpenTelemetry’s HTTP or gRPC protocol for sending telemetry"],
          ["LGTM", "Grafana’s stack: Loki (logs), Grafana (UI), Tempo (traces), Mimir (metrics)"],
          ["PromQL / LogQL", "Query languages for Prometheus-style metrics and for Loki logs"],
          ["Gauge", "A metric holding a current value; set, not incremented"],
          ["Heartbeat", "A timestamp metric that should keep moving; when it stops, something stopped"],
          ["Structured metadata", "Loki’s per-line attributes, filterable without becoming index labels"],
          ["Synthetic monitoring", "Probes that load your URLs on a schedule from several places"],
        ]}
      />
    </>
  );
}
