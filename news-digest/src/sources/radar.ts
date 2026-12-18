import { clip, plainText } from "../text.ts";
import type { CoinPrice, Fetcher, LeaderboardEntry, ModelEntry, Radar, TrendingModel } from "../types.ts";

/** OpenRouter's public model list: what it serves, when it was added, prices and benchmark scores. */
export type OpenRouterModel = {
  id: string;
  name: string;
  created: number;
  description?: string;
  context_length?: number | null;
  is_open_weight?: boolean;
  pricing?: { prompt?: string | number; completion?: string | number };
  architecture?: { modality?: string };
  benchmarks?: { artificial_analysis?: { intelligence_index?: number | null; coding_agent_index?: number | null } | null } | null;
};

type HfModel = { id: string; pipeline_tag?: string; likes?: number; downloads?: number; trendingScore?: number };

/** How far back a model counts as new. */
const NEW_WINDOW_MS = 48 * 3_600_000;
const MAX_NEW = 8;

/** "anthropic/claude-x:batch" and "anthropic/claude-x" are one model. */
export const baseId = (id: string) => id.split(":")[0]!;

/** "Anthropic: Claude Fable 5.2 (batch)" -> maker "Anthropic", name "Claude Fable 5.2". */
export function splitName(full: string): { maker: string; name: string } {
  const at = full.indexOf(": ");
  const maker = at > 0 ? full.slice(0, at) : "";
  const name = (at > 0 ? full.slice(at + 2) : full).replace(/\s*\((batch|free|beta|preview|extended)\)\s*$/i, "").trim();
  return { maker, name };
}

/** Per million tokens; OpenRouter gives dollars per token as a string. -1 means "varies". */
function perMillion(value: string | number | undefined): number | null {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n * 1e6 * 1000) / 1000;
}

/** One entry per base model, keeping the first listing (the plain one sorts before its variants). */
function unique(models: OpenRouterModel[]): OpenRouterModel[] {
  const seen = new Set<string>();
  return [...models]
    .sort((a, b) => a.id.length - b.id.length)
    .filter((m) => {
      const key = baseId(m.id);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function leaderboard(
  models: OpenRouterModel[],
  score: (m: OpenRouterModel) => number | null | undefined,
  size: number,
  previous: LeaderboardEntry[] | null,
): LeaderboardEntry[] {
  const before = new Map((previous ?? []).map((e) => [e.id, e.rank]));
  return models
    .filter((m) => score(m) != null)
    .sort((a, b) => score(b)! - score(a)! || a.name.localeCompare(b.name))
    .slice(0, size)
    .map((m, i) => {
      const { maker, name } = splitName(m.name);
      const id = baseId(m.id);
      const was = before.get(id);
      return {
        id,
        name,
        maker,
        score: score(m)!,
        rank: i + 1,
        change: previous ? (was != null ? was - (i + 1) : null) : null,
        isNew: Boolean(previous && was == null),
        url: `https://openrouter.ai/${id}`,
      };
    });
}

const intelligence = (m: OpenRouterModel) => m.benchmarks?.artificial_analysis?.intelligence_index;
const codingAgent = (m: OpenRouterModel) => m.benchmarks?.artificial_analysis?.coding_agent_index;

/**
 * New models, the leaderboards and the rank of each new model. `previous` is
 * the last digest's radar, for "moved up 2".
 */
export function modelRadar(
  all: OpenRouterModel[],
  now: Date,
  previous: Pick<Radar, "leaderboard" | "coding"> | null,
): Pick<Radar, "newModels" | "leaderboard" | "coding" | "rankedCount"> {
  const models = unique(all);
  const ranked = models.filter((m) => intelligence(m) != null).sort((a, b) => intelligence(b)! - intelligence(a)!);
  const rankOf = new Map(ranked.map((m, i) => [baseId(m.id), i + 1]));

  const newModels: ModelEntry[] = models
    .filter((m) => now.getTime() - m.created * 1000 <= NEW_WINDOW_MS && m.created * 1000 <= now.getTime())
    .sort((a, b) => b.created - a.created)
    .slice(0, MAX_NEW)
    .map((m) => {
      const { maker, name } = splitName(m.name);
      const id = baseId(m.id);
      return {
        id,
        name,
        maker,
        created: new Date(m.created * 1000).toISOString(),
        context: m.context_length ?? null,
        priceIn: perMillion(m.pricing?.prompt),
        priceOut: perMillion(m.pricing?.completion),
        openWeight: Boolean(m.is_open_weight),
        modality: m.architecture?.modality ?? "",
        intelligence: intelligence(m) ?? null,
        codingAgent: codingAgent(m) ?? null,
        rank: rankOf.get(id) ?? null,
        line: clip(plainText(m.description ?? "").split(/(?<=\.)\s/)[0] ?? "", 200),
        url: `https://openrouter.ai/${id}`,
      };
    });

  return {
    newModels,
    leaderboard: leaderboard(models, intelligence, 10, previous?.leaderboard ?? null),
    coding: leaderboard(models, codingAgent, 5, previous?.coding ?? null),
    rankedCount: ranked.length,
  };
}

/** Quantised and re-uploaded copies of a trending model are not news on their own. */
const COPY = /gguf|awq|gptq|exl2|mlx|bnb|4bit|8bit|fp8|uncensored|abliterated|quant/i;

export function trendingModels(models: HfModel[], size = 6): TrendingModel[] {
  return models
    .filter((m) => !COPY.test(m.id))
    .slice(0, size)
    .map((m) => ({
      id: m.id,
      task: m.pipeline_tag ?? null,
      likes: m.likes ?? 0,
      downloads: m.downloads ?? 0,
      url: `https://huggingface.co/${m.id}`,
    }));
}

const COINS: { id: string; coin: string; symbol: string }[] = [
  { id: "bitcoin", coin: "Bitcoin", symbol: "BTC" },
  { id: "ethereum", coin: "Ethereum", symbol: "ETH" },
  { id: "solana", coin: "Solana", symbol: "SOL" },
];

type CoinGecko = Record<string, { usd?: number; inr?: number; usd_24h_change?: number }>;

export function coinPrices(data: CoinGecko): CoinPrice[] {
  return COINS.flatMap(({ id, coin, symbol }) => {
    const row = data[id];
    if (!row || row.usd == null || row.inr == null) return [];
    return [{ coin, symbol, usd: row.usd, inr: row.inr, change24h: Math.round((row.usd_24h_change ?? 0) * 100) / 100 }];
  });
}

export async function fetchOpenRouter(http: Fetcher): Promise<OpenRouterModel[]> {
  return (await http.json<{ data: OpenRouterModel[] }>("https://openrouter.ai/api/v1/models")).data;
}

export async function fetchTrending(http: Fetcher): Promise<TrendingModel[]> {
  // A few extra, since quantised copies are filtered out.
  return trendingModels(await http.json<HfModel[]>("https://huggingface.co/api/models?sort=trendingScore&limit=20"));
}

export async function fetchCoins(http: Fetcher): Promise<CoinPrice[]> {
  const ids = COINS.map((c) => c.id).join(",");
  return coinPrices(
    await http.json<CoinGecko>(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=usd,inr&include_24hr_change=true`),
  );
}
