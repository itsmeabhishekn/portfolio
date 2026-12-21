import { useCallback, useEffect, useRef, useState } from "react";
import {
  currentEpoch,
  onInvalidate,
  readCache,
  writeCache,
} from "@/lib/queryCache";

interface AsyncState<T> {
  data: T | null;
  error: Error | null;
  loading: boolean;
  reload: () => void;
}

interface Result<T> {
  key: string;
  data: T | null;
  error: Error | null;
}

interface Options {
  /**
   * Cache the value under `key` (stale-while-revalidate). Only for data that
   * does not depend on route params: the key must identify the data fully.
   */
  cache?: boolean;
  /** Refetch in the background when a write to the API invalidates the cache. */
  refetchOnInvalidate?: boolean;
}

export function useAsyncValue<T>(
  loader: () => Promise<T>,
  key = "default",
  { cache = false, refetchOnInvalidate = false }: Options = {},
): AsyncState<T> {
  const loaderRef = useRef(loader);
  const [nonce, setNonce] = useState(0);
  const requestKey = `${key}:${nonce}`;
  const [result, setResult] = useState<Result<T>>(() => {
    const hit = cache ? readCache<T>(key) : null;
    // key "" never matches a request, so a cached value still gets revalidated
    // unless it is fresh (see the effect below).
    return { key: "", data: hit?.data ?? null, error: null };
  });
  // A fresh cache hit is shown without asking the server again, once.
  const skipFetch = useRef(cache ? readCache<T>(key)?.fresh === true : false);

  useEffect(() => {
    loaderRef.current = loader;
  });

  useEffect(() => {
    if (skipFetch.current) {
      skipFetch.current = false;
      return;
    }
    let cancelled = false;
    const startedAt = currentEpoch();

    void loaderRef
      .current()
      .then((data) => {
        if (cache) {
          writeCache(key, data, startedAt);
        }
        if (!cancelled) {
          setResult({ key: requestKey, data, error: null });
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          const error =
            caught instanceof Error ? caught : new Error("Something went wrong.");
          // A cached value whose refresh failed (no signal, say) stays on
          // screen: an older answer beats none.
          setResult((current) =>
            cache && current.data !== null
              ? { key: requestKey, data: current.data, error: null }
              : { key: requestKey, data: null, error },
          );
        }
      });

    return () => {
      cancelled = true;
    };
  }, [requestKey, cache, key]);

  useEffect(() => {
    if (!refetchOnInvalidate) {
      return;
    }
    return onInvalidate(() => setNonce((value) => value + 1));
  }, [refetchOnInvalidate]);

  const reload = useCallback(() => {
    setNonce((value) => value + 1);
  }, []);

  // Cached data stays on screen while it revalidates.
  const stale = cache && result.data !== null;
  const loading = result.key !== requestKey && !stale;

  return {
    data: loading ? null : result.data,
    error: loading ? null : result.error,
    loading,
    reload,
  };
}
