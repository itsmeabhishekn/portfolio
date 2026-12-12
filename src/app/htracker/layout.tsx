import type { Metadata, Viewport } from "next";
import "@htracker/styles.css";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#74dca6" },
    { media: "(prefers-color-scheme: dark)", color: "#0f5135" },
  ],
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "Habit Logs",
  description: "Private habit dashboard",
  robots: { index: false, follow: false },
  alternates: { canonical: "/htracker/" },
  openGraph: {
    url: "/htracker/",
    title: "Habit Logs",
    description: "Private habit dashboard",
  },
};

export default function HtrackerLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="htracker-root site">
      {/* HtrackerApp renders the header, so it can show live numbers. */}
      {children}
    </div>
  );
}
