import type { Metadata, Viewport } from "next";
import "@news/styles.css";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#c9b0ff" },
    { media: "(prefers-color-scheme: dark)", color: "#45297e" },
  ],
  viewportFit: "cover",
};

const description =
  "A daily digest of backend, cloud and AI news: ranked for a backend developer and summarised every morning, with every past day kept.";

export const metadata: Metadata = {
  title: "Tech news",
  description,
  alternates: { canonical: "/news/" },
  openGraph: {
    url: "/news/",
    title: "Tech news",
    description,
  },
};

export default function NewsLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="news-root site">
      {/* NewsApp renders the header, so it can show the day. */}
      {children}
    </div>
  );
}
