import { useMemo, useRef } from "react";
import { cn } from "../../lib/cn";
import { keyboardLayout } from "../../lib/keyboard";
import { midiName, type Accidentals } from "../../lib/music";

/** What a marked key means. Each tone has its own look AND its own letter, so colour is never the only cue. */
export type Tone = "chord" | "note" | "lh" | "rh";
export interface KeyMark { tone: Tone; label?: string }

const TONE_DESCRIPTION: Record<Tone, string> = {
  chord: "detected chord tone",
  note: "transcribed note",
  lh: "suggested left hand",
  rh: "suggested right hand",
};
// Fills for the layers that name exact notes. The detected chord (pitch classes, no octave) is a dot, not a fill.
const FILL: Record<Exclude<Tone, "chord">, { white: string; black: string }> = {
  note: { white: "bg-sky-300", black: "bg-sky-500" },
  lh: { white: "bg-amber-300", black: "bg-amber-500" },
  rh: { white: "bg-violet-300", black: "bg-violet-500" },
};

interface Props {
  label: string; // accessible name of this keyboard
  accidentals: Accidentals;
  from?: number; // MIDI, should be a white key
  to?: number;
  marks?: ReadonlyMap<number, KeyMark>; // exact notes (with octave)
  pitchClassMarks?: ReadonlyMap<number, KeyMark>; // pitch classes: marks that key in EVERY octave
  onPlay?: (midi: number) => void;
}

/** One 49-key keyboard (C2..C6 by default). Keys are real buttons: click, or arrow keys + Enter/Space. */
export default function PianoKeys({ label, accidentals, from = 36, to = 84, marks, pitchClassMarks, onPlay }: Props) {
  const layout = useMemo(() => keyboardLayout(from, to), [from, to]);
  const box = useRef<HTMLDivElement>(null);
  const markOf = (midi: number): KeyMark | undefined => marks?.get(midi) ?? pitchClassMarks?.get(midi % 12);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    const keys = [...(box.current?.querySelectorAll<HTMLButtonElement>("button[data-midi]") ?? [])].sort((a, b) => Number(a.dataset.midi) - Number(b.dataset.midi));
    const i = keys.findIndex((k) => k === document.activeElement);
    const next = keys[i + (e.key === "ArrowRight" ? 1 : -1)];
    if (i >= 0 && next) {
      e.preventDefault();
      next.focus();
    }
  };

  const key = (midi: number, left: number, width: number, black: boolean) => {
    const mark = markOf(midi);
    const fill = mark && mark.tone !== "chord" ? FILL[mark.tone][black ? "black" : "white"] : null;
    const name = midiName(midi, accidentals);
    return (
      <button
        key={midi}
        type="button"
        data-midi={midi}
        data-tone={mark?.tone}
        tabIndex={midi === from ? 0 : -1}
        aria-label={mark ? `${name}, ${TONE_DESCRIPTION[mark.tone]}` : name}
        title={name}
        onClick={() => onPlay?.(midi)}
        style={{ left: `${left}%`, width: `${width}%` }}
        className={cn(
          "absolute flex flex-col items-center justify-end pb-1 text-[9px] font-bold leading-none transition-colors",
          black
            ? "top-0 z-10 h-[62%] rounded-b-[3px] border border-black/60 text-black"
            : "top-0 h-full border-r border-[#b8bdb8] text-black/70",
          fill ?? (black ? "bg-[#151916] hover:bg-[#2a312c]" : "bg-[#f4f4f0] hover:bg-[#e4e6df]"),
        )}
      >
        {mark?.tone === "chord" && (
          <span
            aria-hidden
            className="mb-0.5 grid h-3.5 w-3.5 place-items-center rounded-full border-2 border-brand bg-[#061108] text-[8px] text-brand"
          >
            {mark.label}
          </span>
        )}
        {mark && mark.tone !== "chord" && <span aria-hidden>{mark.label}</span>}
      </button>
    );
  };

  return (
    <div ref={box} role="group" aria-label={label} onKeyDown={onKeyDown} className="relative h-24 w-full min-w-[620px] select-none overflow-hidden rounded-lg border border-white/10 bg-[#e9e9e5]">
      {layout.whites.map((k) => key(k.midi, k.left, k.width, false))}
      {layout.blacks.map((k) => key(k.midi, k.left, k.width, true))}
    </div>
  );
}

/** Marks for a list of exact MIDI notes. */
export function marksFor(midis: readonly number[], tone: Tone, label: (midi: number) => string): Map<number, KeyMark> {
  return new Map(midis.map((m) => [m, { tone, label: label(m) }]));
}
