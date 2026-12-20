// Frontend errors and Web Vitals to Grafana Cloud Frontend Observability (Faro).
// Runs before hydration (Next's instrumentation-client convention).
//
// Off unless NEXT_PUBLIC_FARO_URL is set at build time (the collector URL from
// Grafana Cloud > Frontend Observability > your app). Without it nothing is
// loaded: the SDK is a separate chunk that is only fetched when switched on.
//
// Before switching it on, update the privacy page: it says the site uses no
// analytics. Kept small on purpose: no console capture, no stored session id
// (sessions live in memory for one tab), Supabase calls are not tracked (their
// URLs can hold ids), and query strings are dropped from page URLs.

const FARO_URL = process.env.NEXT_PUBLIC_FARO_URL;

function withoutQuery(url: string | undefined): string | undefined {
  return url?.replace(/[?#].*$/, "");
}

if (FARO_URL && typeof window !== "undefined" && !/^(localhost|127\.|\[::1\])/.test(window.location.hostname)) {
  import("@grafana/faro-web-sdk")
    .then(({ initializeFaro, getWebInstrumentations }) => {
      initializeFaro({
        url: FARO_URL,
        app: { name: "portfolio-site", namespace: "portfolio", environment: "production" },
        instrumentations: getWebInstrumentations({ captureConsole: false }),
        sessionTracking: { enabled: true, persistent: false },
        ignoreUrls: [/supabase\.co/, /grafana\.net/],
        beforeSend(item) {
          const page = item.meta.page;
          if (page?.url) page.url = withoutQuery(page.url)!;
          // Navigation and resource timings carry the full URL in their attributes.
          const attributes = (item.payload as { attributes?: Record<string, unknown> }).attributes;
          if (attributes) {
            for (const [key, value] of Object.entries(attributes)) {
              if (typeof value === "string" && /^https?:\/\//.test(value)) attributes[key] = withoutQuery(value);
            }
          }
          return item;
        },
      });
    })
    .catch(() => {
      // Monitoring must never break the site.
    });
}
