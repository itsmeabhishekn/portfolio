/** Re-checks the clock, so an open page moves on when the day does. */
export function subscribeClock(onChange: () => void): () => void {
  const timer = window.setInterval(onChange, 30_000);
  document.addEventListener("visibilitychange", onChange);
  return () => {
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
  };
}
