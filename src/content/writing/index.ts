import type { ComponentType } from "react";
import * as monitoring from "./monitoring-with-opentelemetry-and-grafana";

/** Each article's text and table of contents, by slug (metadata is in src/data/writing.ts). */
export const articleContent: Record<string, { Content: ComponentType; toc: { id: string; label: string }[] }> = {
  "monitoring-with-opentelemetry-and-grafana": monitoring,
};
