import { ArrowUpRight, MessageSquare } from "lucide-react";
import { hostOf } from "@news/lib/data";
import type { NewsItem } from "@news/lib/types";

/** One story: what happened, why it matters, how to bring it up, and terms explained. */
export function StoryCard({ item }: { item: NewsItem }) {
  const host = hostOf(item.url);
  return (
    <article className="news-card" aria-labelledby={`story-${item.id}`}>
      <div className="news-meta">
        <span className={`news-tag news-tag-${item.tag.toLowerCase()}`}>{item.tag}</span>
        <span>{item.source}</span>
        {host && host !== "news.ycombinator.com" ? <span className="news-host">{host}</span> : null}
      </div>

      <h3 id={`story-${item.id}`} className="news-title">
        <a href={item.url} target="_blank" rel="noopener">
          {item.title}
          <ArrowUpRight className="news-title-icon" aria-hidden="true" />
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </h3>

      {item.summary ? <p className="news-summary">{item.summary}</p> : null}

      {item.why_it_matters ? (
        <p className="news-why">
          <strong>{item.section === "talk" ? "Why people are talking." : "Why it matters."}</strong> {item.why_it_matters}
        </p>
      ) : null}

      {item.interview_angle ? (
        <p className="news-angle">
          <strong>In an interview.</strong> {item.interview_angle}
        </p>
      ) : null}

      {item.terms.length ? (
        <div className="news-terms">
          {item.terms.map((term) => (
            <details key={term.term} className="news-term">
              <summary>What is {term.term}?</summary>
              <p>{term.explanation}</p>
            </details>
          ))}
        </div>
      ) : null}

      {item.comments_url && item.points != null ? (
        <a href={item.comments_url} target="_blank" rel="noopener" className="news-discussion">
          <MessageSquare aria-hidden="true" />
          {item.points} points, {item.comments ?? 0} comments on Hacker News
        </a>
      ) : null}
    </article>
  );
}
