import type { MetadataRoute } from "next";
import { caseStudies, caseStudyPath } from "@/data/case-studies";
import { getSiteUrl } from "@/lib/seo";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  const url = getSiteUrl();

  return [
    {
      // Match the canonical (trailingSlash: true): https://abhishekn.dev/
      url: `${url.replace(/\/$/, "")}/`,
      lastModified: new Date(),
      changeFrequency: "monthly",
      priority: 1,
    },
    {
      url: `${url.replace(/\/$/, "")}/news/`,
      lastModified: new Date(),
      changeFrequency: "daily",
      priority: 0.6,
    },
    {
      url: `${url.replace(/\/$/, "")}/privacy/`,
      lastModified: new Date(),
      changeFrequency: "yearly",
      priority: 0.2,
    },
    ...caseStudies.map((study) => ({
      url: `${url.replace(/\/$/, "")}${caseStudyPath(study.slug)}`,
      lastModified: new Date(),
      changeFrequency: "monthly" as const,
      priority: 0.8,
    })),
  ];
}
