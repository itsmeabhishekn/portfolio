import { ImageResponse } from "next/og";
import { site } from "@/data/portfolio";
import { OG_IMAGE } from "@/lib/seo";

/**
 * Social preview image, exported as a real /og.png file.
 *
 * Not opengraph-image.tsx: that convention exports an extension-less file
 * (/opengraph-image), which the CloudFront URL rewrite turns into
 * /opengraph-image/index.html, so link previews got a 403.
 */
export const dynamic = "force-static";

export function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#f4f6f8",
          padding: "72px 80px",
          color: "#0f1419",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          {/* Same mark as public/icon.svg, so previews match the favicon. */}
          <svg width="64" height="64" viewBox="0 0 64 64">
            <rect width="64" height="64" rx="14" fill="#0f1419" />
            <path
              d="M15 20 L29 32 L15 44"
              fill="none"
              stroke="#2fd3a7"
              strokeWidth="7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <rect x="33" y="40" width="17" height="7" rx="3.5" fill="#ffffff" />
          </svg>
          <div
            style={{
              display: "flex",
              fontSize: 22,
              fontWeight: 600,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              color: "#0a6b60",
            }}
          >
            {site.role}
          </div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div
            style={{
              display: "flex",
              fontSize: 72,
              fontWeight: 700,
              letterSpacing: "-0.04em",
              lineHeight: 1.05,
            }}
          >
            {site.name}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 24,
              maxWidth: 820,
              fontSize: 28,
              lineHeight: 1.4,
              color: "#5a6472",
            }}
          >
            {site.headline}
          </div>
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            fontSize: 22,
            color: "#5a6472",
          }}
        >
          <span>
            {site.location} · {site.availability}
          </span>
          <span>Node.js · NestJS · PostgreSQL · Kafka</span>
        </div>
      </div>
    ),
    { width: OG_IMAGE.width, height: OG_IMAGE.height },
  );
}
