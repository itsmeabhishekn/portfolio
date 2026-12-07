import type { Metadata, Viewport } from "next";
import "@job-tracker/styles.css";

export const viewport: Viewport = {
  themeColor: "#f2f0eb",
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
  return <div className="jt-root">{children}</div>;
}
