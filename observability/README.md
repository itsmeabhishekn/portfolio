# Monitoring (Grafana Cloud + OpenTelemetry)

Logs, metrics, alerts and uptime checks for the background parts of the site,
on Grafana Cloud's free tier. Nothing here runs on a server of ours.

```
job-crawler, news-digest (GitHub Actions) ── OTel SDK, OTLP/protobuf ─┐
Edge functions (Supabase)  ──────── OTLP/JSON via fetch ──────────────┼─► Grafana Cloud: Loki (logs), Mimir (metrics),
Site (optional, off)  ──────────── Faro web SDK ──────────────────────┘    alerts, dashboard, Synthetic Monitoring
```

Everything is **off until the secrets below are set**. Without them each part
behaves exactly as before. Telemetry never fails a run: every send has a
timeout and its errors are printed, not thrown.

| Part | Code | Sends |
|---|---|---|
| Job crawler | `job-crawler/src/telemetry.ts`, `job-crawler/src/main.ts` | every log line; per-run and per-source gauges |
| News digest | `news-digest/src/telemetry.ts` (same file), `news-digest/src/main.ts` | every log line; per-run and per-feed gauges |
| Edge functions | `supabase/functions/_shared/telemetry.ts` | one line per request, plus send outcomes, dispatches and errors |
| Site | `src/instrumentation-client.ts` | errors, Web Vitals, page timings (only with `NEXT_PUBLIC_FARO_URL`) |
| Grafana setup | `observability/grafana/` | `rules.json` (alerts), `dashboard.json`, `push.mjs` (creates both) |

## Setup (once, about 20 minutes)

1. **Grafana Cloud stack.** Sign up at grafana.com (free), create a stack, pick
   the region nearest the GitHub runners and Supabase (any works).

2. **OTLP credentials.** In the Cloud portal: your stack > **OpenTelemetry** >
   **Configure** > generate a token. Copy the two environment variables it
   shows: `OTEL_EXPORTER_OTLP_ENDPOINT` and `OTEL_EXPORTER_OTLP_HEADERS`
   (the second looks like `Authorization=Basic%20<base64>`; keep it as shown).

3. **GitHub secrets** (both workflows read them):
   ```bash
   gh secret set OTEL_EXPORTER_OTLP_ENDPOINT --body 'https://otlp-gateway-prod-<region>.grafana.net/otlp'
   gh secret set OTEL_EXPORTER_OTLP_HEADERS --body 'Authorization=Basic%20<base64>'
   ```

4. **Supabase secrets, then deploy the three functions** (same values):
   ```bash
   npx supabase secrets set OTEL_EXPORTER_OTLP_ENDPOINT='https://otlp-gateway-prod-<region>.grafana.net/otlp' \
     OTEL_EXPORTER_OTLP_HEADERS='Authorization=Basic%20<base64>'
   npx supabase functions deploy send-applications --no-verify-jwt
   npx supabase functions deploy habit-widget --no-verify-jwt
   npx supabase functions deploy job-crawl-trigger
   ```

5. **First data.** Press **Run crawl now** on /job-tracker, and run the
   news-digest workflow from the Actions tab. In Grafana > **Explore**:
   - Loki: `{service_name="job-crawler"}` shows the run's log.
   - Prometheus: `job_crawl_last_run_timestamp_seconds` has a value.
   If nothing arrives, the Actions log has a `telemetry:` or OTLP export line
   saying why (usually a 401: the headers secret is wrong).

6. **Alerts and dashboard.** Grafana > Administration > Users and access >
   **Service accounts** > add one with role **Admin** > add a token. Then:
   ```bash
   GRAFANA_URL=https://<stack>.grafana.net GRAFANA_TOKEN=glsa_... ALERT_EMAIL=you@example.com \
     node observability/grafana/push.mjs
   ```
   It creates the **Portfolio ops** folder, 10 alert rules, the dashboard, and
   a route that sends this project's alerts to `ALERT_EMAIL`. Run it again
   after editing `rules.json` or `dashboard.json`; it updates in place.
   Do this after step 5: the two "missed" alerts fire until the first run
   reports.

7. **Uptime checks.** Grafana > Testing & synthetics > **Synthetic Monitoring**
   > initialise it once, then add these HTTP checks (frequency 5 min, 3 probe
   locations, e.g. Mumbai, Singapore, Sydney). The **job name must start with
   `portfolio-`**: the alert and dashboard select on that.

   | Job name | Target | Extra |
   |---|---|---|
   | `portfolio-site` | `https://abhishekn.dev/` | |
   | `portfolio-news` | `https://abhishekn.dev/news/` | body contains `Tech news` |
   | `portfolio-job-tracker` | `https://abhishekn.dev/job-tracker/` | |
   | `portfolio-resume-backend` | `https://abhishekn.dev/Abhishek_N_Backend.pdf` | header `Content-Type` matches `application/pdf` |
   | `portfolio-resume-full-stack` | `https://abhishekn.dev/Abhishek_N_Full_Stack.pdf` | header `Content-Type` matches `application/pdf` |
   | `portfolio-habit-widget` | `https://<project-ref>.supabase.co/functions/v1/habit-widget` | GET; body contains `"state"` (returns before any database work) |

   The resumes matter: send-applications attaches them, and switches sending
   off if it cannot read one.

8. **Faro (optional).** Only after updating `/privacy/`: section 7 says the
   site uses no analytics, and Faro records errors, Web Vitals and per-tab
   sessions. Then create an app in Grafana > Frontend > **Frontend
   Observability**, copy its collector URL, and build with it:
   ```bash
   NEXT_PUBLIC_FARO_URL=https://faro-collector-prod-<region>.grafana.net/collect/<key> npm run deploy:s3
   ```
   Kept small: no console capture, no stored session id, Supabase calls not
   tracked, query strings removed from every URL.

## Alerts (`grafana/rules.json`)

| Alert | Fires when | Severity |
|---|---|---|
| Job crawl missed | no crawl finished (succeeded, partial or skipped) for 26 h | critical |
| Job crawl failed | a crawl ended `failed` in the last hour | warning |
| Job source found nothing twice | a source returned 0 jobs in every run (2+) of the last 50 h | warning |
| News digest missed | no digest saved or skipped for 26 h | critical |
| News digest failed | a digest run failed in the last hour | warning |
| News digest saved without Gemini | the day was saved keyword-only | info |
| News feed failing | a feed errored in every run (2+) of the last 50 h | warning |
| Application email failed | send-applications logged an error (failed send, sending switched off, crash) | critical |
| Edge function errors | job-crawl-trigger or habit-widget logged an error | warning |
| Site check failing | a `portfolio-*` uptime check failed most probes for 10 min | critical |

The "missed" alerts are what catch GitHub's late schedules and a stopped
pg_cron: the heartbeat gauge `*_last_run_timestamp_seconds` stops moving.

## What is recorded

Each GitHub run is its own `instance` (`service.instance.id` = run id), so
runs never overwrite each other. Gauges are set once at the end of a run; read
them with `last_over_time(...[7d])`. Dry runs (`DRY_RUN=1`) send logs only, so
a local test never hides a missed production run.

- Crawler: `job_crawl_last_run_timestamp_seconds{status}`, `job_crawl_run_duration_seconds{status}`,
  `job_crawl_jobs_found`, `_jobs_kept`, `_jobs_new`, `_sources_failed`, `_errors`, `_http_requests`;
  per source: `job_crawl_source_jobs_found{source}`, `_jobs_kept`, `_jobs_new`, `_failed`, `_warnings`, `_duration_seconds`.
- Digest: `news_digest_last_run_timestamp_seconds{status}`, `news_digest_run_duration_seconds`,
  `news_digest_stories_saved`, `_articles_collected`, `_sources_failed`, `_ai_used`, `_gemini_fallbacks`, `_new_models`;
  per feed: `news_digest_source_items{source}`, `news_digest_source_failed{source}`.
- Logs: `{service_name="job-crawler" | "news-digest" | "send-applications" | "job-crawl-trigger" | "habit-widget"}`,
  with `severity_text`, and where relevant `source`, `event`, `status`, `outcome` as structured metadata
  (filter with `| source="himalayas"`).

Useful queries:

```promql
# hours since the last good crawl
(time() - max(last_over_time(job_crawl_last_run_timestamp_seconds{status!="failed"}[7d]))) / 3600
# jobs found per source in the newest run
last_over_time(job_crawl_source_jobs_found[7d])
  and on (instance) topk(1, max by (instance) (last_over_time(job_crawl_last_run_timestamp_seconds[7d])))
```

```logql
{service_name="job-crawler"} | severity_text=~"WARN|ERROR"
sum by (outcome) (count_over_time({service_name="send-applications"} | event="send_attempt" [1d]))
```

## Try it locally

`grafana/otel-lgtm` is the whole stack in one container:

```bash
docker run -d --name lgtm -p 3000:3000 -p 4318:4318 grafana/otel-lgtm
export OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318
(cd job-crawler && DRY_RUN=1 ONLY_SOURCES=himalayas npm run crawl)   # logs at localhost:3000 > Explore > Loki
# alerts and dashboard: create a service account token in the local Grafana (admin/admin), then
GRAFANA_URL=http://localhost:3000 GRAFANA_TOKEN=glsa_... node observability/grafana/push.mjs
```

## Free tier

Roughly 10k metric series, 50 GB logs, 50 GB traces, 14 days retention (check
grafana.com/pricing). This project uses a few hundred series and well under
1 GB of logs a month. The edge functions add one log line per call; most are
send-applications' cron call every 2 minutes in office hours.

## Not covered yet

- `squat/` (Vite app) and `squat-api/` (runs locally only so far).
- Traces (Tempo): the next step for learning is a span per crawler source.
