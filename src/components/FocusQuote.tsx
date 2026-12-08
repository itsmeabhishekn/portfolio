import { Sparkles } from "lucide-react";
import type { FocusQuote as FocusQuoteData } from "@/data/apps";
import "./focus-quote.css";

/**
 * Quote card under the apps bar. Colours come from --apps-accent / --apps-card,
 * which each app root sets in its own stylesheet.
 */
export function FocusQuote({ quote }: { quote: FocusQuoteData }) {
  const { text, highlight, label } = quote;
  const at = highlight ? text.indexOf(highlight) : -1;

  return (
    <figure className="focus-quote">
      <span className="focus-quote-mark" aria-hidden="true">
        &ldquo;
      </span>
      <figcaption className="focus-quote-label">
        <Sparkles aria-hidden="true" />
        {label}
      </figcaption>
      <blockquote className="focus-quote-text">
        {at === -1 ? (
          text
        ) : (
          <>
            {text.slice(0, at)}
            <mark>{highlight}</mark>
            {text.slice(at + highlight.length)}
          </>
        )}
      </blockquote>
    </figure>
  );
}
