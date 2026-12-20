import Link from "next/link";
import { ArrowLeft, Download, MessageCircle } from "lucide-react";
import { contact, site } from "@/data/portfolio";

/** Sticky header for /writing/ pages: a way back, the resume and contact. */
export function WritingHeader({ back }: { back: { href: string; label: string } }) {
  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[color-mix(in_oklab,var(--surface)_88%,transparent)] backdrop-blur-md">
      <div data-nosnippet="">
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <Link
            href={back.href}
            className="inline-flex items-center gap-2 text-sm font-medium text-[var(--muted)] transition-colors hover:text-[var(--foreground)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden />
            {back.label}
          </Link>
          <div className="flex items-center gap-2">
            <a href={site.resumeHref} download className="btn-secondary px-3.5! py-2! text-sm">
              <Download className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Resume</span>
            </a>
            <a href={`mailto:${contact.email}`} className="btn-primary px-3.5! py-2! text-sm">
              <MessageCircle className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">Contact</span>
            </a>
          </div>
        </nav>
      </div>
    </header>
  );
}
