"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/**
 * Avoid SSR painting Framer Motion's opacity:0 initial state.
 * False during the server render and hydration, true afterwards.
 */
export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}
