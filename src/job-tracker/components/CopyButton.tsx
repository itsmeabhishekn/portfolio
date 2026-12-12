"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

export function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked (http, permissions); the text is still visible to select.
    }
  }

  return (
    <button type="button" className="jt-icon-btn" onClick={() => void copy()} aria-label={copied ? "Copied" : `Copy ${text}`}>
      {copied ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}
