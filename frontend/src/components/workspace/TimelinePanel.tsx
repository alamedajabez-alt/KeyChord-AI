import { AlertCircle, AlertTriangle, AudioWaveform, Clock3, Loader2, Sparkles } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import type { Chord } from "../../lib/api";
import { cn } from "../../lib/cn";
import { formatTime } from "../../lib/format";
import { displayChord, stageLabel, type Accidentals } from "../../lib/music";
import { blockRect, followScroll, rulerTicks, summary, ZOOMS, type Zoom } from "../../lib/timeline";
import type { AnalysisState } from "../../lib/useAnalysis";
import { useSettings } from "../../lib/useSettings";
import { Button, ButtonLink } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";

export interface TimelinePlayer {
  currentTime: number;
  duration: number;
  playing: boolean;
  seek: (seconds: number) => void;
}

interface Props {
  songId?: string;
  analysis: AnalysisState;
  player: TimelinePlayer;
  activeId: string | null; // chord sounding now
  pinnedId: string | null; // chord the user picked
  onSelect: (chord: Chord) => void;
}

function Header({ right }: { right?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[.07] px-5 py-4">
      <div className="flex items-center gap-2">
        <AudioWaveform size={17} className="text-brand" aria-hidden />
        <h2 className="text-sm">Chord timeline</h2>
      </div>
      {right ?? (
        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-mutedfg">
          <Clock3 size={13} aria-hidden /> Timestamped
        </span>
      )}
    </div>
  );
}

function Shell({ children, right }: { children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <Card className="flex min-h-[260px] flex-col overflow-hidden">
      <Header right={right} />
      <div className="flex flex-1 flex-col justify-center">{children}</div>
    </Card>
  );
}


const WORKER_HINT_AFTER_MS = 20_000; // a worker claims a queued job within ~2 s, so this long means none is running

/** Shown while an analysis is still "queued" after 20 s: the usual cause is that the worker program is not running. */
function WorkerHint() {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setLate(true), WORKER_HINT_AFTER_MS);
    return () => window.clearTimeout(t);
  }, []);
  if (!late) return null;
  return (
    <div role="note" className="mt-4 rounded-lg border border-amber-400/40 bg-amber-400/10 p-3 text-xs text-amber-200">
      <p className="font-bold">Still waiting? The analysis worker may not be running.</p>
      <p className="mt-1 text-amber-200/80">Chords are found by a separate program. Start it in a terminal, then this page will pick it up on its own:</p>
      <code className="mt-2 block overflow-x-auto whitespace-pre rounded bg-black/40 px-2 py-1.5 font-mono text-[11px] text-fg">
        cd backend &amp;&amp; source .venv/bin/activate &amp;&amp; python -m app.worker
      </code>
    </div>
  );
}

const USER_SCROLL_GRACE_MS = 2500; // after the user scrolls the timeline themselves, auto-follow stays out of the way

/** All chord blocks. Memoised: while the song plays only the playhead (and the highlighted block) change, not 500 blocks per frame. */
const ChordLane = memo(function ChordLane({ chords, zoom, acc, activeId, pinnedId, onSelect }: {
  chords: Chord[]; zoom: number; acc: Accidentals; activeId: string | null; pinnedId: string | null; onSelect: (chord: Chord) => void;
}) {
  return (
    <ol className="relative mt-2 h-20" aria-label="Detected chords">
      {chords.map((c) => {
        const r = blockRect(c.start_time, c.end_time, zoom);
        const active = c.id === activeId;
        const pinned = c.id === pinnedId;
        const name = displayChord(c, acc);
        return (
          <li key={c.id} className="absolute top-0 h-full" style={{ left: r.left, width: r.width }}>
            <button
              type="button"
              onClick={() => onSelect(c)}
              aria-current={active ? "true" : undefined}
              aria-pressed={pinned}
              aria-label={`${name}, ${formatTime(c.start_time)} to ${formatTime(c.end_time)}, confidence ${Math.round(c.confidence * 100)}%${c.uncertain ? ", uncertain" : ""}`}
              title={`${name} · ${Math.round(c.confidence * 100)}% confidence${c.uncertain ? " · uncertain: check by ear" : ""}`}
              data-uncertain={c.uncertain || undefined}
              className={cn(
                "relative flex h-full w-full flex-col items-start justify-center overflow-hidden rounded-lg border px-2 text-left font-mono text-sm transition",
                "mx-px",
                active ? "border-brand bg-brand/15 text-brand" : "border-white/10 bg-white/[.045] text-fg hover:border-brand/50",
                c.uncertain && !active && "border-dashed border-amber-400/60",
                pinned && "ring-2 ring-fg/70",
              )}
            >
              <span className="flex items-center gap-1 truncate font-medium">
                {r.width >= 34 ? name : "·"}
                {c.uncertain && <AlertTriangle size={12} className="shrink-0 text-amber-300" aria-hidden />}
              </span>
              <span aria-hidden className="absolute inset-x-0 bottom-0 h-[3px] bg-white/10">
                <span className="block h-full bg-brand/70" style={{ width: `${Math.round(c.confidence * 100)}%` }} />
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
});

const Ruler = memo(function Ruler({ ticks, zoom }: { ticks: { time: number }[]; zoom: number }) {
  return (
    <div className="relative h-6 border-b border-white/10" aria-hidden>
      {ticks.map((t) => (
        <span key={t.time} className="absolute top-0 border-l border-white/15 pl-1 font-mono text-[10px] text-mutedfg" style={{ left: t.time * zoom }}>
          {formatTime(t.time)}
        </span>
      ))}
    </div>
  );
});

export default function TimelinePanel({ songId, analysis, player, activeId, pinnedId, onSelect }: Props) {
  const { settings } = useSettings();
  const acc = settings.accidentals;
  const [zoom, setZoom] = useState<Zoom>(48);
  const scroller = useRef<HTMLDivElement>(null);
  const lastUserScroll = useRef(0);
  const { phase, chords } = analysis;

  const end = useMemo(() => Math.max(player.duration, chords.length ? chords[chords.length - 1].end_time : 0), [player.duration, chords]);
  const ticks = useMemo(() => rulerTicks(end, zoom), [end, zoom]);
  const playheadX = player.currentTime * zoom;

  // keep the playhead in view: as it plays, and when a seek (waveform, a click) jumps it off screen. Not for a moment after
  // the user scrolled the timeline themselves.
  useEffect(() => {
    const el = scroller.current;
    if (!el || Date.now() - lastUserScroll.current < USER_SCROLL_GRACE_MS) return;
    const target = followScroll(playheadX, el.scrollLeft, el.clientWidth);
    if (target !== null) el.scrollLeft = target;
  }, [playheadX]);
  const userScrolled = () => { lastUserScroll.current = Date.now(); };

  if (!songId) {
    return (
      <Shell>
        <EmptyState
          className="items-center text-center" icon={AudioWaveform} title="Start with a song"
          description="Pick a song from your library, or upload a new one, to open it in the studio."
          action={<ButtonLink to="/upload">Upload a song</ButtonLink>}
        />
      </Shell>
    );
  }

  if (phase === "loading") {
    return (
      <Shell>
        <p role="status" className="flex items-center justify-center gap-2 p-10 text-sm text-mutedfg"><Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Loading analysis…</p>
      </Shell>
    );
  }

  if (phase === "none" || phase === "error") {
    return (
      <Shell>
        <EmptyState
          className="items-center text-center" icon={Sparkles}
          title={phase === "error" ? "Couldn't load the analysis" : "Find the chords in this song"}
          description={phase === "error"
            ? analysis.error ?? "Couldn't reach the server."
            : "Analysis detects the chords over time and suggests a left- and right-hand piano voicing for each one. It usually takes a minute or two."}
          action={
            <>
              <Button onClick={analysis.start} disabled={analysis.starting}>
                {analysis.starting ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Sparkles size={16} aria-hidden />}
                {phase === "error" ? "Try again" : "Analyze chords"}
              </Button>
              {phase === "none" && analysis.error && <p role="alert" className="mt-3 text-sm text-danger">{analysis.error}</p>}
            </>
          }
        />
      </Shell>
    );
  }

  if (phase === "active") {
    const pct = Math.round((analysis.analysis?.progress ?? 0) * 100);
    return (
      <Shell>
        <div className="mx-auto w-full max-w-md p-8">
          <p className="flex items-center gap-2 text-sm font-bold" role="status">
            <Loader2 size={16} className="animate-spin text-brand" aria-hidden /> {stageLabel(analysis.analysis?.status === "queued" ? "queued" : analysis.analysis?.stage ?? null)}…
          </p>
          <div
            role="progressbar" aria-label="Analysis progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}
            className="mt-4 h-2 overflow-hidden rounded-full bg-white/10"
          >
            <div className="h-full rounded-full bg-brand transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-3 text-xs text-mutedfg">{pct}% · you can keep playing the song meanwhile.</p>
          {analysis.error && <p role="alert" className="mt-3 text-xs text-danger">{analysis.error}</p>}
          {analysis.analysis?.status === "queued" && <WorkerHint />}
        </div>
      </Shell>
    );
  }

  if (phase === "failed") {
    return (
      <Shell>
        <div className="mx-auto max-w-md p-8 text-center">
          <p role="alert" className="flex items-center justify-center gap-2 text-sm font-bold text-danger"><AlertCircle size={16} aria-hidden /> The analysis didn't finish</p>
          <p className="mt-2 text-sm text-mutedfg">{analysis.analysis?.error_message ?? "Something went wrong while analyzing this song."}</p>
          <Button className="mt-5" onClick={analysis.start} disabled={analysis.starting}>Try again</Button>
        </div>
      </Shell>
    );
  }

  if (chords.length === 0) {
    return (
      <Shell>
        <EmptyState
          className="items-center text-center" icon={AudioWaveform} title="No chords were found"
          description="The analysis finished but didn't hear any chords. It works best on harmonic music with a clear beat."
          action={<Button variant="secondary" onClick={analysis.start} disabled={analysis.starting}>Analyze again</Button>}
        />
      </Shell>
    );
  }

  return (
    <Card className="flex flex-col overflow-hidden">
      <Header
        right={
          <div className="flex items-center gap-3">
            <span className="text-[11px] text-mutedfg" data-testid="timeline-summary">{summary(chords)}</span>
            <div role="group" aria-label="Timeline zoom" className="flex gap-1">
              {ZOOMS.map((z, i) => (
                <button
                  key={z} type="button" onClick={() => setZoom(z)} aria-pressed={zoom === z} aria-label={`Zoom ${i + 1} of ${ZOOMS.length}`}
                  className={cn("rounded-full border px-2.5 py-1 font-mono text-[11px] transition", zoom === z ? "border-brand bg-brand text-brand-ink" : "border-white/10 text-mutedfg hover:text-fg")}
                >
                  {["1×", "2×", "4×"][i]}
                </button>
              ))}
            </div>
          </div>
        }
      />
      <div ref={scroller} className="relative overflow-x-auto px-5 pb-2 pt-4" role="region" aria-label="Chords over time (scrolls sideways)" tabIndex={0}
        onWheel={userScrolled} onTouchStart={userScrolled} onPointerDown={userScrolled}>
        <div className="relative" style={{ width: end * zoom + 24 }}>
          <Ruler ticks={ticks} zoom={zoom} />
          <ChordLane chords={chords} zoom={zoom} acc={acc} activeId={activeId} pinnedId={pinnedId} onSelect={onSelect} />
          <div aria-hidden className="pointer-events-none absolute bottom-0 top-0 w-px bg-brand" style={{ left: playheadX }} data-testid="playhead" />
        </div>
      </div>
      <p className="border-t border-white/[.07] px-5 py-3 text-[11px] text-mutedfg">
        Detected from the audio, so it can be wrong. Dashed chords with <AlertTriangle size={11} className="inline text-amber-300" aria-label="warning" /> are the ones the analysis is least sure of. The thin bar under each chord is its confidence. Click a chord to jump there and see it on the piano.
      </p>
    </Card>
  );
}
