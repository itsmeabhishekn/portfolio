import { describeError } from "./http.ts";

/** Stable free-tier Flash model. Override with the GEMINI_MODEL repo variable. */
export const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";

/** Reply length limit, in tokens. Thinking counts toward it. */
export const MAX_OUTPUT_TOKENS = 32_768;

export type GeminiConfig = {
  apiKey: string;
  model?: string;
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
  timeoutMs?: number;
};

export class GeminiError extends Error {}

type Part = { text?: string; thought?: boolean };
type Response = {
  candidates?: { content?: { parts?: Part[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** The JSON object in a reply, with or without a ```json fence around it. */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = (fenced ? fenced[1]! : text).trim();
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new GeminiError("reply has no JSON object");
  try {
    return JSON.parse(body.slice(start, end + 1));
  } catch (error) {
    throw new GeminiError(`reply is not valid JSON: ${describeError(error)}`);
  }
}

/**
 * One generateContent call that must come back as a JSON object. Retries once
 * on a rate limit or server error; anything else throws, and the caller falls
 * back to the no-AI digest.
 */
export async function geminiJson(config: GeminiConfig, system: string, prompt: string): Promise<unknown> {
  const model = config.model || DEFAULT_GEMINI_MODEL;
  const doFetch = config.fetchImpl ?? fetch;
  const sleep = config.sleep ?? defaultSleep;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  // Low thinking: judging headlines needs little, and full thinking took over 7 minutes.
  // A model that refuses the setting gets the request again without it.
  let lowThinking = true;
  const body = () =>
    JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      // Judging ~50 stories is a long reply, and thinking counts toward the limit: leave plenty of room.
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.4,
        maxOutputTokens: MAX_OUTPUT_TOKENS,
        ...(lowThinking ? { thinkingConfig: { thinkingLevel: "LOW" } } : {}),
      },
    });

  for (let attempt = 1; ; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? 300_000);
    let res: globalThis.Response;
    try {
      res = await doFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": config.apiKey },
        body: body(),
        signal: controller.signal,
      });
    } catch (error) {
      if (attempt < 2) {
        await sleep(15_000);
        continue;
      }
      throw new GeminiError(`request failed: ${describeError(error)}`);
    } finally {
      clearTimeout(timer);
    }

    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await sleep(30_000);
      continue;
    }
    if (!res.ok) {
      // Error bodies carry a reason but never the key; keep the first line short.
      const detail = (await res.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 300);
      if (res.status === 400 && lowThinking && /thinking/i.test(detail)) {
        lowThinking = false;
        attempt -= 1; // not the model's fault: this retry is free
        continue;
      }
      throw new GeminiError(`HTTP ${res.status} from ${model}: ${detail}`);
    }

    const data = (await res.json()) as Response;
    if (data.promptFeedback?.blockReason) throw new GeminiError(`prompt blocked: ${data.promptFeedback.blockReason}`);
    const candidate = data.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
      .filter((part) => !part.thought && typeof part.text === "string")
      .map((part) => part.text)
      .join("");
    if (!text) throw new GeminiError(`empty reply (finishReason ${candidate?.finishReason ?? "none"})`);
    // A reply cut off at the length limit is half a JSON object: say so, rather than "not valid JSON".
    if (candidate?.finishReason === "MAX_TOKENS") {
      throw new GeminiError(`reply cut off at the output limit after ${text.length} characters`);
    }
    return extractJson(text);
  }
}
