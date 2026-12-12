import type { Metadata, Viewport } from "next";
import "@job-tracker/styles.css";

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#8db4ff" },
    { media: "(prefers-color-scheme: dark)", color: "#1d3b80" },
  ],
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: "Job tracker",
  description: "Private job application board",
  robots: { index: false, follow: false },
  alternates: { canonical: "/job-tracker/" },
};

export default function JobTrackerLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <div className="jt-root site">
      {/* JobTrackerApp renders the header, so it can show live numbers. */}
      {children}
    </div>
  );
}
