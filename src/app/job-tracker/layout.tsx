import type { Metadata, Viewport } from "next";
import "@job-tracker/styles.css";
import { AppsBar } from "@/components/AppsBar";
import { JOB_HUNT_CHALLENGE } from "@/data/apps";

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
  return (
    <div className="jt-root">
      <AppsBar current="job-tracker" challenge={JOB_HUNT_CHALLENGE} />
      {children}
    </div>
  );
}
