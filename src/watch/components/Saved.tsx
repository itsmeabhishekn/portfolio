"use client";

import { Play, X } from "lucide-react";
import { Tile } from "@watch/components/Row";
import { entryKey } from "@watch/lib/engine";
import type { Title } from "@watch/lib/types";
import type { WatchLog } from "@watch/lib/useWatchLog";

export function Saved({ log, onOpen }: { log: WatchLog; onOpen: (title: Title, note?: string) => void }) {
  const wanted = [...log.entries.values()].filter((e) => e.state === "want");
  if (wanted.length === 0) {
    return (
      <section className="wt-empty is-page">
        <h1>Nothing saved yet</h1>
        <p>Titles you save, or mark “Want to watch”, wait here.</p>
      </section>
    );
  }
  return (
    <section className="wt-page">
      <h1>Saved</h1>
      <ul className="wt-posters">
        {wanted.map((e) => (
          <Tile
            key={entryKey(e)}
            title={e.meta}
            caption={e.picked_at ? "Picked for tonight" : undefined}
            onOpen={onOpen}
            quick={[
              ...(e.picked_at ? [] : [{ label: "Watching tonight", Icon: Play, run: () => log.pickTonight(e.meta) }]),
              { label: "Remove", Icon: X, run: () => log.answer(e.meta, "unseen") },
            ]}
          />
        ))}
      </ul>
    </section>
  );
}
