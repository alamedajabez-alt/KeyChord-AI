import { useEffect, useState } from "react";
import { audioUrl } from "./api";
import { computePeaks } from "./peaks";

// Decoding happens in the browser and the decoded buffer is many times the file size, so skip big files.
const MAX_BYTES_TO_DECODE = 30 * 1024 * 1024;

/**
 * Best-effort waveform. Returns null peaks on any failure (or for very large files) so the UI falls back to a
 * plain progress bar. Playback never depends on this.
 */
export function useWaveform(songId: string | undefined, sizeBytes = 0): { peaks: number[] | null; loading: boolean } {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setPeaks(null);
    if (!songId || sizeBytes > MAX_BYTES_TO_DECODE) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const ctrl = new AbortController();
    (async () => {
      try {
        const res = await fetch(audioUrl(songId), { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const result = await computePeaks(await res.arrayBuffer());
        if (!ctrl.signal.aborted) setPeaks(result);
      } catch {
        /* fall back to the progress bar */
      } finally {
        if (!ctrl.signal.aborted) setLoading(false);
      }
    })();
    return () => ctrl.abort();
  }, [songId, sizeBytes]);

  return { peaks, loading };
}
