import Link from "next/link";
import { APPS_HUB_PATH } from "@/data/apps";
import { site, social } from "@/data/portfolio";

const linkClass = "inline-flex min-h-11 items-center underline-offset-4 hover:underline";

export function Footer() {
  return (
    <footer className="on-color bg-[var(--band)] text-white">
      <div data-nosnippet="" className="shell flex flex-wrap items-center gap-x-7 py-5">
        <a href={social.github} target="_blank" rel="me noopener" className={linkClass}>
          GitHub
        </a>
        <a href={social.linkedin} target="_blank" rel="me noopener" className={linkClass}>
          LinkedIn
        </a>
        <a href={site.resumeHref} download className={linkClass}>
          Resume (PDF)
        </a>
        <Link href={APPS_HUB_PATH} className={linkClass}>
          Apps
        </Link>
        {/* A separate static game, so a full page load. */}
        <a href="/throttle/" className={linkClass}>
          Throttle Club
        </a>
        <Link href="/writing/" className={linkClass}>
          Writing
        </Link>
        <Link href="/privacy/" className={linkClass}>
          Privacy
        </Link>
        <p className="text-[#c3c6cc] sm:ml-auto">
          © {new Date().getFullYear()} {site.name}
        </p>
      </div>
      <div aria-hidden="true" className="flex h-3.5">
        <span className="flex-1 bg-[var(--jobs-mark)]" />
        <span className="flex-1 bg-[var(--habits-mark)]" />
        <span className="flex-1 bg-[var(--squat-mark)]" />
        <span className="flex-1 bg-[var(--news-mark)]" />
      </div>
    </footer>
  );
}
