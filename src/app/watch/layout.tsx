import type { Metadata, Viewport } from "next";
import "@watch/styles.css";

export const viewport: Viewport = {
  themeColor: "#0c0b0e",
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "What to watch",
  description: "Private film and series log with recommendations",
  robots: { index: false, follow: false },
  alternates: { canonical: "/watch/" },
};

export default function WatchLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <div className="wt-root site">{children}</div>;
}
