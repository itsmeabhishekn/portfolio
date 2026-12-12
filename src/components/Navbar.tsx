"use client";

import { useState } from "react";
import { Menu, X } from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { navLinks, site } from "@/data/portfolio";

export function Navbar() {
  const [open, setOpen] = useState(false);

  return (
    <header
      className="sticky top-0 z-50 border-b border-line bg-page"
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      {/* Keep the menu out of Google's result snippets. */}
      <div data-nosnippet="">
        <nav aria-label="Main" className="shell flex h-16 items-center gap-6">
          <a href="#hero" className="mr-auto inline-flex min-h-11 items-center text-lg font-semibold tracking-[-0.02em]">
            {site.name}
          </a>
          <div className="hidden items-center gap-6 md:flex">
            {navLinks.map((link) => (
              <a key={link.id} href={`#${link.id}`} className="inline-flex min-h-11 items-center hover:text-accent">
                {link.label}
              </a>
            ))}
          </div>
          <div className="-mr-2.5 flex items-center">
            <ThemeToggle />
            <button
              type="button"
              className="inline-flex size-11 items-center justify-center rounded-lg hover:bg-elevated md:hidden"
              aria-expanded={open}
              aria-controls="mobile-menu"
              aria-label={open ? "Close menu" : "Open menu"}
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <X className="size-5" aria-hidden="true" /> : <Menu className="size-5" aria-hidden="true" />}
            </button>
          </div>
        </nav>

        <div id="mobile-menu" hidden={!open} className="border-t border-line md:hidden">
          <div className="shell flex flex-col py-2">
            {navLinks.map((link) => (
              <a
                key={link.id}
                href={`#${link.id}`}
                className="flex min-h-12 items-center text-lg font-medium"
                onClick={() => setOpen(false)}
              >
                {link.label}
              </a>
            ))}
          </div>
        </div>
      </div>
    </header>
  );
}
