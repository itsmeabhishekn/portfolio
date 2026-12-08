import {
  about,
  contact,
  site,
  skillGroups,
  social,
} from "@/data/portfolio";

/** Canonical origin used for metadata, sitemap, robots, and JSON-LD. */
export function getSiteUrl(): string {
  const override = process.env.NEXT_PUBLIC_SITE_URL;
  if (override && /^https?:\/\//i.test(override)) {
    return override.replace(/\/$/, "");
  }

  return site.url;
}

/** Social preview image (see app/og.png/route.tsx). */
export const OG_IMAGE = {
  url: "/og.png",
  width: 1200,
  height: 630,
  alt: `${site.name}, ${site.role}`,
};

export function isIndexable(): boolean {
  const context = process.env.CONTEXT;
  return context !== "deploy-preview" && context !== "branch-deploy";
}

export const seo = {
  title: `${site.name} — ${site.role} | Node.js, NestJS`,
  description:
    "Abhishek N is a backend engineer in Kerala, India building Node.js and NestJS APIs, Kafka event flows and PostgreSQL/Redis data layers. Case studies with live demos. Open to backend roles.",
  keywords: [
    "Abhishek N",
    "Abhishek Codes",
    "backend engineer",
    "Node.js developer",
    "NestJS",
    "distributed systems",
    "Kafka",
    "Redis",
    "India",
    "hire backend engineer",
  ],
};

export function personJsonLd(url: string) {
  return {
    "@context": "https://schema.org",
    "@type": "Person",
    name: site.name,
    givenName: "Abhishek",
    familyName: "N",
    url,
    image: `${url}${OG_IMAGE.url}`,
    jobTitle: site.role,
    description: about.body,
    email: contact.email,
    address: {
      "@type": "PostalAddress",
      addressCountry: "IN",
    },
    sameAs: [social.github, social.linkedin],
    knowsAbout: skillGroups.flatMap((group) => group.items),
  };
}

export function websiteJsonLd(url: string) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    // Google shows this as the site name in results: short and consistent.
    name: site.name,
    alternateName: ["abhishekn.dev", "itsmeabhishekn"],
    url,
    description: seo.description,
    inLanguage: "en",
    publisher: {
      "@type": "Person",
      name: site.name,
    },
  };
}
