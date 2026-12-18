import { ArrowDown, ArrowUp, Download, Heart } from "lucide-react";
import { formatCompact, formatContext, formatInr, formatPrice, formatUsd } from "@news/lib/data";
import type { CoinPrice, LeaderboardEntry, Radar, Rejected } from "@news/lib/types";

/** BTC, ETH and SOL with the 24-hour change, from CoinGecko at digest time. */
export function Ticker({ market }: { market: CoinPrice[] }) {
  if (!market.length) return null;
  return (
    <ul className="news-ticker" aria-label="Crypto prices at digest time">
      {market.map((c) => {
        const up = c.change24h >= 0;
        return (
          <li key={c.symbol}>
            <strong>{c.symbol}</strong>
            <span>{formatUsd(c.usd)}</span>
            <span className="news-ticker-inr">{formatInr(c.inr)}</span>
            <span className={up ? "news-up" : "news-down"}>
              {up ? "+" : ""}
              {c.change24h.toFixed(2)}%<span className="sr-only"> in 24 hours</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function Movement({ entry }: { entry: LeaderboardEntry }) {
  if (entry.isNew) return <span className="news-move news-up">New</span>;
  if (!entry.change) return <span className="news-move" aria-label="No change">–</span>;
  const up = entry.change > 0;
  return (
    <span className={`news-move ${up ? "news-up" : "news-down"}`} aria-label={`${up ? "Up" : "Down"} ${Math.abs(entry.change)}`}>
      {up ? <ArrowUp aria-hidden="true" /> : <ArrowDown aria-hidden="true" />}
      {Math.abs(entry.change)}
    </span>
  );
}

function Board({ title, note, entries }: { title: string; note: string; entries: LeaderboardEntry[] }) {
  if (!entries.length) return null;
  return (
    <div className="news-panel">
      <h4>{title}</h4>
      <p className="news-panel-note">{note}</p>
      <ol className="news-board">
        {entries.map((e) => (
          <li key={e.id}>
            <span className="news-board-rank">{e.rank}</span>
            <a href={e.url} target="_blank" rel="noopener" className="news-board-name">
              {e.name}
              <span>{e.maker}</span>
            </a>
            <span className="news-board-score">{e.score}</span>
            <Movement entry={e} />
          </li>
        ))}
      </ol>
    </div>
  );
}

/** New models, leaderboards and trending open models: numbers from public APIs, not written by the AI. */
export function RadarPanels({ radar }: { radar: Radar }) {
  return (
    <div className="news-radar">
      <div className="news-panel news-panel-wide">
        <h4>New models, last 48 hours</h4>
        {radar.newModels.length ? (
          <ul className="news-models">
            {radar.newModels.map((m) => (
              <li key={m.id}>
                <div className="news-model-head">
                  <a href={m.url} target="_blank" rel="noopener">
                    {m.name}
                  </a>
                  <span>{m.maker}</span>
                  {m.openWeight ? <span className="news-chip">Open weights</span> : null}
                </div>
                {m.line ? <p>{m.line}</p> : null}
                <dl className="news-model-facts">
                  {m.intelligence != null ? (
                    <div>
                      <dt>Intelligence</dt>
                      <dd>
                        {m.intelligence}
                        {m.rank ? ` (#${m.rank} of ${radar.rankedCount})` : ""}
                      </dd>
                    </div>
                  ) : null}
                  {m.codingAgent != null ? (
                    <div>
                      <dt>Coding agent</dt>
                      <dd>{m.codingAgent}</dd>
                    </div>
                  ) : null}
                  <div>
                    <dt>Price</dt>
                    <dd>{formatPrice(m.priceIn, m.priceOut)}</dd>
                  </div>
                  {m.context ? (
                    <div>
                      <dt>Context</dt>
                      <dd>{formatContext(m.context)}</dd>
                    </div>
                  ) : null}
                </dl>
              </li>
            ))}
          </ul>
        ) : (
          <p className="news-panel-note">No new models were listed on OpenRouter in the last 48 hours.</p>
        )}
      </div>

      <Board
        title="Smartest models"
        note="Artificial Analysis Intelligence Index, via OpenRouter. Arrows show movement since the last digest."
        entries={radar.leaderboard}
      />
      <Board title="Best for coding agents" note="Artificial Analysis coding-agent score." entries={radar.coding} />

      {radar.trending.length ? (
        <div className="news-panel">
          <h4>Trending open models</h4>
          <p className="news-panel-note">Hugging Face, by trend score.</p>
          <ol className="news-trending">
            {radar.trending.map((t) => (
              <li key={t.id}>
                <a href={t.url} target="_blank" rel="noopener">
                  {t.id}
                </a>
                <span>
                  {t.task ? `${t.task.replace(/-/g, " ")} · ` : ""}
                  <Heart aria-label="Likes" /> {formatCompact(t.likes)} · <Download aria-label="Downloads" /> {formatCompact(t.downloads)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

/** Stories the judge left out, and why. Folded away: it's for checking the judging. */
export function LeftOut({ rejected }: { rejected: Rejected[] }) {
  if (!rejected.length) return null;
  return (
    <details className="news-leftout">
      <summary>Left out today ({rejected.length})</summary>
      <ul>
        {rejected.map((r) => (
          <li key={`${r.url}-${r.title}`}>
            <a href={r.url} target="_blank" rel="noopener">
              {r.title}
            </a>
            <span>
              {r.source} · <em>{r.verdict.replace("_", " ")}</em>
              {r.reason ? `: ${r.reason}` : ""}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
