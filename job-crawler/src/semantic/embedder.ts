import { fileURLToPath } from "node:url";

/** Turns texts into unit vectors, in order. */
export type Embed = (texts: string[]) => Promise<number[][]>;

export const EMBEDDING_MODEL = "Xenova/bge-small-en-v1.5";
const BATCH = 16;

/**
 * bge-small running on this machine's CPU: no API key, and no job or resume
 * text leaves the runner. The weights (~34 MB) are downloaded on first use.
 */
export async function createLocalEmbedder(): Promise<Embed> {
  // Loaded lazily: tests and failed runs never pay for the ONNX runtime.
  const { env, pipeline } = await import("@huggingface/transformers");
  env.cacheDir = fileURLToPath(new URL("../../.model-cache/", import.meta.url));
  const extract = await pipeline("feature-extraction", EMBEDDING_MODEL, { dtype: "q8" });
  return async (texts) => {
    const vectors: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH) {
      const output = await extract(texts.slice(i, i + BATCH), { pooling: "cls", normalize: true });
      vectors.push(...(output.tolist() as number[][]));
    }
    return vectors;
  };
}
