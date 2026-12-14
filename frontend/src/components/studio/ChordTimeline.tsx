import { useEffect, useRef } from 'react';
import { AlertTriangle, Crosshair, ZoomIn, ZoomOut } from 'lucide-react';
import type { AccidentalPreference, ChordEvent } from '../../types/music';
import { formatChordSymbol, formatTimestampPrecise } from '../../utils/musicTheory';

interface ChordTimelineProps {
  chords: ChordEvent[];
  duration: number;
  currentTime: number;
  selectedChordId: string | null;
  followPlayback: boolean;
  zoomLevel: number;
  accidentalPreference: AccidentalPreference;
  onSelectChord: (chord: ChordEvent) => void;
  onToggleFollow: () => void;
  onZoomChange: (zoom: number) => void;
}

const BASE_PX_PER_SEC = 54;

export function ChordTimeline({
  chords,
  duration,
  currentTime,
  selectedChordId,
  followPlayback,
  zoomLevel,
  accidentalPreference,
  onSelectChord,
  onToggleFollow,
  onZoomChange,
}: ChordTimelineProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const blockRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const totalDuration = Math.max(
    duration || 1,
    chords.length > 0 ? chords[chords.length - 1].endTime : 1
  );
  const pxPerSec = BASE_PX_PER_SEC * zoomLevel;
  const trackWidth = Math.max(680, Math.round(totalDuration * pxPerSec));

  const playingChord = chords.find((c) => currentTime >= c.startTime && currentTime < c.endTime) ?? null;

  // Auto-scroll active chord into view when following playback
  useEffect(() => {
    if (!followPlayback || !playingChord) return;
    const container = scrollContainerRef.current;
    const el = blockRefs.current[playingChord.id];
    if (!container || !el) return;

    const elLeft = el.offsetLeft;
    const elRight = elLeft + el.offsetWidth;
    const viewLeft = container.scrollLeft;
    const viewRight = viewLeft + container.clientWidth;

    if (elLeft < viewLeft + 48 || elRight > viewRight - 48) {
      container.scrollTo({
        left: Math.max(0, elLeft - container.clientWidth * 0.25),
        behavior: 'smooth',
      });
    }
  }, [followPlayback, playingChord?.id]);

  // Ruler ticks every 2 or 4 seconds depending on zoom
  const tickInterval = zoomLevel >= 1.5 ? 2 : 4;
  const ticks: number[] = [];
  for (let t = 0; t <= totalDuration; t += tickInterval) {
    ticks.push(t);
  }

  const playheadLeftPx = Math.max(0, Math.min(trackWidth, currentTime * pxPerSec));

  return (
    <section
      aria-label="Interactive chord timeline"
      className="rounded-2xl border border-[#252F28] bg-[#151C17] p-4 sm:p-5 space-y-4"
    >
      {/* Timeline Header Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <h2 className="font-[var(--font-display)] text-base font-bold text-[#F4F7F2]">
            Chord Timeline
          </h2>
          <p className="text-xs text-[#8A9690]">
            Click any chord block to jump playback and inspect its piano voicing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onToggleFollow}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              followPlayback
                ? 'border-[#B7F34A]/50 bg-[#101511] text-[#B7F34A]'
                : 'border-[#252F28] bg-[#101511] text-[#8A9690] hover:text-[#F4F7F2]'
            }`}
          >
            <Crosshair className="h-3.5 w-3.5" />
            {followPlayback ? 'Following Playhead' : 'Follow Playhead'}
          </button>

          <div className="flex items-center gap-1 rounded-lg border border-[#252F28] bg-[#101511] p-1">
            <button
              type="button"
              onClick={() => onZoomChange(Math.max(0.75, Number((zoomLevel - 0.25).toFixed(2))))}
              aria-label="Zoom out timeline"
              className="inline-flex h-7 w-7 items-center justify-center rounded text-[#8A9690] hover:text-[#F4F7F2]"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="px-1.5 font-mono text-xs tabular-nums text-[#F4F7F2]">
              {Math.round(zoomLevel * 100)}%
            </span>
            <button
              type="button"
              onClick={() => onZoomChange(Math.min(2.5, Number((zoomLevel + 0.25).toFixed(2))))}
              aria-label="Zoom in timeline"
              className="inline-flex h-7 w-7 items-center justify-center rounded text-[#8A9690] hover:text-[#F4F7F2]"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Scrollable Horizontal Timeline Track */}
      {chords.length === 0 ? (
        <div className="rounded-xl border border-[#252F28] bg-[#101511] p-8 text-center text-xs text-[#8A9690]">
          Chord blocks will appear here once analysis completes.
        </div>
      ) : (
        <div
          ref={scrollContainerRef}
          className="studio-scroll overflow-x-auto rounded-xl border border-[#252F28] bg-[#0A0D0B] p-3"
        >
          <div className="relative" style={{ width: `${trackWidth}px` }}>
            {/* Time Ruler */}
            <div className="relative h-6 border-b border-[#252F28] mb-3">
              {ticks.map((t) => (
                <div
                  key={t}
                  className="absolute top-0 flex flex-col items-start"
                  style={{ left: `${t * pxPerSec}px` }}
                >
                  <span className="font-mono text-[11px] tabular-nums text-[#8A9690]">
                    {formatTimestampPrecise(t).replace('.0', '')}
                  </span>
                </div>
              ))}
            </div>

            {/* Chord Blocks Row */}
            <div className="relative h-28">
              {chords.map((chord) => {
                const leftPx = chord.startTime * pxPerSec;
                const widthPx = Math.max(64, (chord.endTime - chord.startTime) * pxPerSec - 4);
                const isSelected = selectedChordId === chord.id;
                const isPlayingHere = playingChord?.id === chord.id;
                const displayChord = formatChordSymbol(chord.chordName, accidentalPreference);
                const confidencePct = Math.round(chord.confidence * 100);

                return (
                  <button
                    key={chord.id}
                    ref={(el) => {
                      blockRefs.current[chord.id] = el;
                    }}
                    type="button"
                    onClick={() => onSelectChord(chord)}
                    style={{ left: `${leftPx}px`, width: `${widthPx}px` }}
                    className={`absolute top-0 bottom-0 flex flex-col justify-between rounded-xl border p-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] ${
                      isSelected
                        ? 'border-[#B7F34A] bg-[#182419]'
                        : isPlayingHere
                        ? 'border-[#B7F34A]/60 bg-[#151C17]'
                        : chord.uncertain
                        ? 'border-amber-500/40 bg-[#151C17] hover:border-amber-400'
                        : 'border-[#252F28] bg-[#151C17] hover:border-[#36453A]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-1">
                      <span
                        className={`font-[var(--font-display)] text-base sm:text-lg font-bold tracking-tight truncate ${
                          isSelected ? 'text-[#B7F34A]' : 'text-[#F4F7F2]'
                        }`}
                      >
                        {displayChord}
                      </span>
                      {chord.uncertain && (
                        <AlertTriangle
                          className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5"
                          aria-label="Uncertain chord detection"
                        />
                      )}
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-1 font-mono text-[10px] tabular-nums text-[#8A9690]">
                        <span className="truncate">
                          {formatTimestampPrecise(chord.startTime)}–{formatTimestampPrecise(chord.endTime)}
                        </span>
                        <span className={chord.uncertain ? 'text-amber-300' : 'text-[#8A9690]'}>
                          {confidencePct}%
                        </span>
                      </div>
                      <div className="h-1 w-full rounded-full bg-[#0A0D0B] overflow-hidden">
                        <div
                          className={`h-full ${chord.uncertain ? 'bg-amber-400' : 'bg-[#B7F34A]'}`}
                          style={{ width: `${confidencePct}%` }}
                        />
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Playhead Line Across Ruler + Chords */}
            <div
              className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-[#B7F34A]"
              style={{ left: `${playheadLeftPx}px` }}
            >
              <div className=" -ml-[4px] h-2.5 w-2.5 rounded-full bg-[#B7F34A]" />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
