#!/usr/bin/env node
/**
 * Creates or updates, in your Grafana (Cloud or local):
 *   - the "Portfolio ops" folder
 *   - every alert rule in rules.json (Grafana-managed, editable in the UI)
 *   - the dashboard in dashboard.json
 *   - optionally an email contact point and a route for this project's alerts
 * Safe to run again: everything has a fixed uid and is updated in place.
 *
 *   GRAFANA_URL=https://<stack>.grafana.net GRAFANA_TOKEN=glsa_... node observability/grafana/push.mjs
 *
 * GRAFANA_TOKEN    a service account token (Administration > Users and access >
 *                  Service accounts), role Admin (Editor cannot change routes).
 * ALERT_EMAIL      optional: send this project's alerts to this address. Without
 *                  it, alerts go to your stack's default contact point. Grafana
 *                  Cloud only accepts addresses of members of your organization.
 * GRAFANA_PROM_UID / GRAFANA_LOKI_UID   optional: data source uids, when the
 *                  guess (grafanacloud-prom / grafanacloud-logs) is wrong.
 * DRY_RUN=1        print what would be sent; change nothing.
 *
 * No dependencies: Node 20 or later.
 */
import { readFileSync } from "node:fs";

const here = (name) => new URL(`./${name}`, import.meta.url);
const config = JSON.parse(readFileSync(here("rules.json"), "utf8"));
const dashboard = JSON.parse(readFileSync(here("dashboard.json"), "utf8"));

const base = process.env.GRAFANA_URL?.replace(/\/+$/, "");
const token = process.env.GRAFANA_TOKEN;
const dryRun = process.env.DRY_RUN === "1";
if (!base || !token) {
  console.error("Set GRAFANA_URL and GRAFANA_TOKEN (see the top of this file).");
  process.exit(1);
}

async function api(method, path, body) {
  if (dryRun && method !== "GET") {
    console.log(`DRY_RUN ${method} ${path}\n${JSON.stringify(body, null, 2)}\n`);
    return {};
  }
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      // Leaves the rules editable in the UI; this script still overwrites them.
      "X-Disable-Provenance": "true",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) {
    const error = new Error(`${method} ${path}: HTTP ${res.status} ${text.slice(0, 500)}`);
    error.status = res.status;
    throw error;
  }
  return text ? JSON.parse(text) : {};
}

/** Grafana Cloud names them grafanacloud-prom and grafanacloud-logs; otel-lgtm prometheus and loki. */
async function dataSources() {
  const all = await api("GET", "/api/datasources");
  const pick = (type, preferred, override) => {
    if (override) return override;
    const ofType = all.filter((ds) => ds.type === type);
    const found =
      ofType.find((ds) => ds.uid === preferred) ??
      ofType.find((ds) => !/usage|alert-state|ml-metrics/i.test(`${ds.uid} ${ds.name}`)) ??
      ofType[0];
    if (!found) throw new Error(`No ${type} data source in this Grafana.`);
    return found.uid;
  };
  return {
    prometheus: pick("prometheus", "grafanacloud-prom", process.env.GRAFANA_PROM_UID),
    loki: pick("loki", "grafanacloud-logs", process.env.GRAFANA_LOKI_UID),
  };
}

const seconds = (text) => {
  const match = /^(\d+)([smhd])$/.exec(text);
  if (!match) throw new Error(`Bad duration: ${text}`);
  return Number(match[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[match[2]];
};

/** A short rule from rules.json -> Grafana's provisioning format: query A, threshold C. */
function toGrafanaRule(rule, group, uids) {
  const datasourceUid = uids[rule.datasource];
  if (!datasourceUid) throw new Error(`${rule.uid}: unknown datasource ${rule.datasource}`);
  const query =
    rule.datasource === "loki"
      ? { refId: "A", expr: rule.expr, queryType: "instant", editorMode: "code" }
      : { refId: "A", expr: rule.expr, instant: true, range: false, editorMode: "code" };
  return {
    uid: rule.uid,
    title: rule.title,
    folderUID: config.folder.uid,
    ruleGroup: group.name,
    condition: "C",
    for: rule.for,
    noDataState: rule.noData,
    execErrState: "Error",
    labels: { ...config.labels, severity: rule.severity },
    annotations: { summary: rule.summary, description: rule.description },
    data: [
      { refId: "A", relativeTimeRange: { from: rule.range, to: 0 }, datasourceUid, model: { ...query, intervalMs: 60_000, maxDataPoints: 43_200 } },
      {
        refId: "C",
        relativeTimeRange: { from: 0, to: 0 },
        datasourceUid: "__expr__",
        model: {
          refId: "C",
          type: "threshold",
          expression: "A",
          conditions: [{ evaluator: { type: rule.threshold.op, params: [rule.threshold.value] } }],
        },
      },
    ],
  };
}

async function upsertFolder() {
  try {
    await api("GET", `/api/folders/${config.folder.uid}`);
  } catch (error) {
    if (error.status !== 404) throw error;
    await api("POST", "/api/folders", config.folder);
    console.log(`folder: created ${config.folder.title}`);
    return;
  }
  console.log(`folder: ${config.folder.title} exists`);
}

async function upsertRules(uids) {
  for (const group of config.groups) {
    for (const rule of group.rules) {
      const body = toGrafanaRule(rule, group, uids);
      try {
        await api("PUT", `/api/v1/provisioning/alert-rules/${rule.uid}`, body);
        console.log(`rule: updated ${rule.title}`);
      } catch (error) {
        if (error.status !== 404) throw error;
        await api("POST", "/api/v1/provisioning/alert-rules", body);
        console.log(`rule: created ${rule.title}`);
      }
    }
    // The group's evaluation interval (rules are created with the default).
    const path = `/api/v1/provisioning/folder/${config.folder.uid}/rule-groups/${encodeURIComponent(group.name)}`;
    const current = dryRun ? { rules: [] } : await api("GET", path);
    await api("PUT", path, { ...current, title: group.name, folderUid: config.folder.uid, interval: seconds(group.interval) });
  }
}

async function upsertEmailRoute(email) {
  const name = "portfolio-email";
  const points = await api("GET", "/api/v1/provisioning/contact-points");
  const existing = points.find((p) => p.name === name);
  const point = { name, type: "email", settings: { addresses: email, singleEmail: true }, disableResolveMessage: false };
  if (existing) await api("PUT", `/api/v1/provisioning/contact-points/${existing.uid}`, { ...point, uid: existing.uid });
  else await api("POST", "/api/v1/provisioning/contact-points", point);
  console.log(`contact point: ${name} -> ${email}`);

  // Add (or replace) one route for team=portfolio; every other route is kept.
  const tree = await api("GET", "/api/v1/provisioning/policies");
  const matcher = ["team", "=", config.labels.team];
  const route = {
    receiver: name,
    object_matchers: [matcher],
    group_by: ["alertname", "source"],
    group_wait: "30s",
    group_interval: "5m",
    repeat_interval: "12h",
  };
  const routes = (tree.routes ?? []).filter((r) => r.receiver !== name);
  await api("PUT", "/api/v1/provisioning/policies", { ...tree, routes: [route, ...routes] });
  console.log("notification policy: team=portfolio -> portfolio-email");
}

async function upsertDashboard() {
  await api("POST", "/api/dashboards/db", { dashboard: { ...dashboard, id: null }, folderUid: config.folder.uid, overwrite: true, message: "push.mjs" });
  console.log(`dashboard: ${dashboard.title} -> ${base}/d/${dashboard.uid}`);
}

const uids = await dataSources();
console.log(`data sources: prometheus=${uids.prometheus} loki=${uids.loki}`);
await upsertFolder();
await upsertRules(uids);
await upsertDashboard();
if (process.env.ALERT_EMAIL?.trim()) {
  try {
    await upsertEmailRoute(process.env.ALERT_EMAIL.trim());
  } catch (error) {
    // Grafana Cloud only emails members of the organization.
    console.error(`email route: not set (${error.message.slice(0, 200)})`);
    console.error("  Use the address you sign in to Grafana with, or invite this one first (Administration > Users).");
    console.error("  Until then, alerts go to the default contact point (your sign-in address).");
    process.exitCode = 1;
  }
}
console.log(dryRun ? "Dry run: nothing changed." : "Done.");
