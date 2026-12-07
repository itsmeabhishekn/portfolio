import type { SourceAdapter } from "../types.ts";
import { ashby, greenhouse, lever } from "./ats.ts";
import { careers } from "./careers-page.ts";
import { cutshort } from "./cutshort.ts";
import { infopark } from "./infopark.ts";
import { instahyre } from "./instahyre.ts";
import { technopark } from "./technopark.ts";

/**
 * Every adapter, by id. To add a source: write a SourceAdapter in this
 * folder, add it here, and add its id to job_profile.sources.
 */
export const ADAPTERS: SourceAdapter[] = [infopark, technopark, cutshort, instahyre, greenhouse, lever, ashby, careers];

export function selectAdapters(enabled: string[], only?: string[]): SourceAdapter[] {
  const wanted = new Set(only && only.length > 0 ? only : enabled);
  return ADAPTERS.filter((adapter) => wanted.has(adapter.id));
}
