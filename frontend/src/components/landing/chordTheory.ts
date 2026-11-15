const NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];

export const isBlackKey = (midi: number) => [1, 3, 6, 8, 10].includes(midi % 12);
export const noteName = (midi: number) => `${NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;

const SHAPES: { suffix: string; pcs: number[] }[] = [
  { suffix: "", pcs: [0, 4, 7] },
  { suffix: "m", pcs: [0, 3, 7] },
  { suffix: "dim", pcs: [0, 3, 6] },
  { suffix: "aug", pcs: [0, 4, 8] },
  { suffix: "maj7", pcs: [0, 4, 7, 11] },
  { suffix: "m7", pcs: [0, 3, 7, 10] },
  { suffix: "7", pcs: [0, 4, 7, 10] },
  { suffix: "sus2", pcs: [0, 2, 7] },
  { suffix: "sus4", pcs: [0, 5, 7] },
  { suffix: "add9", pcs: [0, 2, 4, 7] },
  { suffix: "6", pcs: [0, 4, 7, 9] },
  { suffix: "m6", pcs: [0, 3, 7, 9] },
  { suffix: "dim7", pcs: [0, 3, 6, 9] },
  { suffix: "m7♭5", pcs: [0, 3, 6, 10] },
];

/** Name the chord formed by the given MIDI notes, trying the lowest note as the root first. */
export function detectChord(midis: number[]): string | null {
  const sorted = [...midis].sort((a, b) => a - b);
  const pcs = new Set(sorted.map((m) => m % 12));
  if (pcs.size < 3) return null;
  for (const root of new Set(sorted.map((m) => m % 12))) {
    for (const s of SHAPES) {
      if (s.pcs.length === pcs.size && s.pcs.every((i) => pcs.has((root + i) % 12))) {
        const bass = sorted[0] % 12;
        return `${NAMES[root]}${s.suffix}${bass === root ? "" : `/${NAMES[bass]}`}`;
      }
    }
  }
  return null;
}
