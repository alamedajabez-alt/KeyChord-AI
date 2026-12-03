import { useCallback, useEffect, useRef, useState } from "react";
import {
  ApiError, getAnalysis, getChords, getLatestAnalysis, getNotes, startAnalysis,
  type Analysis, type Chord, type TranscribedNote,
} from "./api";

const POLL_MS = 1500;

export interface AnalysisState {
  /** loading: asking the server · none: never analyzed · active: queued/running · completed · failed · error: couldn't reach the API */
  phase: "loading" | "none" | "active" | "completed" | "failed" | "error";
  analysis: Analysis | null;
  chords: Chord[];
  notes: TranscribedNote[];
  error: string | null;
  starting: boolean;
  start: () => void;
}

const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : "Couldn't reach the server.");

/** The latest analysis of a song: loads it, polls while it runs, fetches chords and notes once it completes. */
export function useAnalysis(songId: string | undefined): AnalysisState {
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [chords, setChords] = useState<Chord[]>([]);
  const [notes, setNotes] = useState<TranscribedNote[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [attempt, setAttempt] = useState(0); // bumped by start(): re-runs the effect for the new analysis
  const startingRef = useRef(false);

  // 1) find the latest analysis (and again after start())
  useEffect(() => {
    setAnalysis(null);
    setChords([]);
    setNotes([]);
    setError(null);
    setLoaded(false);
    if (!songId) return;
    const ctrl = new AbortController();
    getLatestAnalysis(songId, ctrl.signal)
      .then((a) => !ctrl.signal.aborted && setAnalysis(a))
      .catch((e: unknown) => !ctrl.signal.aborted && setError(messageOf(e)))
      .finally(() => !ctrl.signal.aborted && setLoaded(true));
    return () => ctrl.abort();
  }, [songId, attempt]);

  // 2) while queued/running, poll for progress
  const id = analysis?.id;
  const status = analysis?.status;
  useEffect(() => {
    if (!id || (status !== "queued" && status !== "running")) return;
    const ctrl = new AbortController();
    let timer: number | undefined;
    const poll = () => {
      getAnalysis(id, ctrl.signal)
        .then((a) => {
          if (ctrl.signal.aborted) return;
          setAnalysis(a);
          if (a.status === "queued" || a.status === "running") timer = window.setTimeout(poll, POLL_MS);
        })
        .catch((e: unknown) => {
          if (ctrl.signal.aborted) return;
          setError(messageOf(e));
        });
    };
    timer = window.setTimeout(poll, POLL_MS);
    return () => {
      ctrl.abort();
      window.clearTimeout(timer);
    };
  }, [id, status]);

  // 3) when it completes, load the chords and the notes (separate endpoints, separate state)
  useEffect(() => {
    if (!id || status !== "completed") return;
    const ctrl = new AbortController();
    Promise.all([getChords(id, ctrl.signal), getNotes(id, ctrl.signal)])
      .then(([c, n]) => {
        if (ctrl.signal.aborted) return;
        setChords(c);
        setNotes(n);
      })
      .catch((e: unknown) => !ctrl.signal.aborted && setError(messageOf(e)));
    return () => ctrl.abort();
  }, [id, status]);

  const start = useCallback(() => {
    if (!songId || startingRef.current) return; // a double click must not queue twice
    startingRef.current = true;
    setStarting(true);
    setError(null);
    startAnalysis(songId)
      .then(() => setAttempt((n) => n + 1))
      .catch((e: unknown) => setError(messageOf(e)))
      .finally(() => {
        startingRef.current = false;
        setStarting(false);
      });
  }, [songId]);

  const phase: AnalysisState["phase"] =
    !songId || !loaded ? "loading"
    : analysis === null ? (error ? "error" : "none")
    : analysis.status === "failed" ? "failed"
    : analysis.status === "completed" ? "completed"
    : "active";
  return { phase: songId ? phase : "none", analysis, chords, notes, error, starting, start };
}
