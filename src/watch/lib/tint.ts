import { imageUrl } from "@watch/components/art";

const SIZE = 16;
const known = new Map<string, Promise<string | null>>();

/** A dark colour taken from a poster, to sit behind white text. Null when it has no colour to speak of. */
export function tintOf(poster: string): Promise<string | null> {
  const old = known.get(poster);
  if (old) return old;
  const reading = read(imageUrl(poster, "w92")).catch(() => null);
  known.set(poster, reading);
  return reading;
}

async function read(src: string): Promise<string | null> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = src;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, SIZE, SIZE);
  return tintFrom(ctx.getImageData(0, 0, SIZE, SIZE).data);
}

/** The average hue, where strong colours count for more than greys. */
export function tintFrom(pixels: ArrayLike<number>): string | null {
  let x = 0;
  let y = 0;
  let total = 0;
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b] = [pixels[i], pixels[i + 1], pixels[i + 2]];
    const max = Math.max(r, g, b);
    const chroma = max - Math.min(r, g, b);
    if (chroma === 0) continue;
    const hue = max === r ? ((g - b) / chroma) % 6 : max === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
    const angle = (hue * Math.PI) / 3;
    const weight = chroma / 255;
    x += Math.cos(angle) * weight;
    y += Math.sin(angle) * weight;
    total++;
  }
  const strength = Math.hypot(x, y) / (pixels.length / 4);
  if (total === 0 || strength < 0.03) return null;
  const hue = Math.round(((Math.atan2(y, x) * 180) / Math.PI + 360) % 360);
  return `hsl(${hue} ${Math.round(Math.min(38, 16 + strength * 90))}% 13%)`;
}
