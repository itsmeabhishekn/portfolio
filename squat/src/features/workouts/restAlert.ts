/**
 * The end-of-rest signal: a short vibration and two beeps. Browsers only let a
 * page make sound after a user gesture, so `primeRestAlert` must run inside a
 * tap (Complete set) to unlock audio for the beep that comes later.
 */

let audio: AudioContext | null = null;

function audioContextClass(): typeof AudioContext | null {
  if (typeof window === "undefined") {
    return null;
  }
  const legacy = (window as Window & { webkitAudioContext?: typeof AudioContext })
    .webkitAudioContext;
  return window.AudioContext ?? legacy ?? null;
}

export function primeRestAlert(): void {
  try {
    if (audio === null) {
      const Context = audioContextClass();
      if (Context === null) {
        return;
      }
      audio = new Context();
    }
    if (audio.state === "suspended") {
      void audio.resume();
    }
  } catch {
    audio = null;
  }
}

function beep(context: AudioContext, at: number): void {
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = "sine";
  oscillator.frequency.value = 880;
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(0.25, at + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.18);
  oscillator.connect(gain).connect(context.destination);
  oscillator.start(at);
  oscillator.stop(at + 0.2);
}

export function playRestAlert(): void {
  try {
    navigator.vibrate?.([200, 100, 200]);
  } catch {
    // Vibration is optional.
  }
  if (audio === null || audio.state !== "running") {
    return;
  }
  try {
    const start = audio.currentTime + 0.01;
    beep(audio, start);
    beep(audio, start + 0.3);
  } catch {
    // Sound is optional.
  }
}
