import { useCallback, useEffect, useState } from "react";
import { listSongs, type Song } from "./api";

/** The current user's songs, newest first, straight from the API. */
export function useSongs(limit = 50) {
  const [songs, setSongs] = useState<Song[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    setError(null);
    listSongs(limit, ctrl.signal)
      .then(setSongs)
      .catch((e: unknown) => {
        if (ctrl.signal.aborted) return;
        setError(e instanceof Error ? e.message : "Couldn't load your songs.");
      });
    return () => ctrl.abort();
  }, [limit, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { songs, error, loading: songs === null && error === null, reload, setSongs };
}
