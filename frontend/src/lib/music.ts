// Pure music helpers for the studio (no React, no DOM): note spelling, chord display, time lookups.

export type Accidentals = "sharps" | "flats";

const SHARP_NAMES = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
const FLAT_NAMES = ["C", "D♭", "D", "E♭", "E", "F", "G♭", "G", "A♭", "A", "B♭", "B"];
const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Intervals above the root for the 12 detector qualities (same table as the backend, backend/app/audio/chords/definitions.py). */
export const QUALITY_INTERVALS: Record<string, readonly number[]> = {
  maj: [0, 4, 7],
  min: [0, 3, 7],
  dim: [0, 3, 6],
  aug: [0, 4, 8],
  sus2: [0, 2, 7],
  sus4: [0, 5, 7],
  "7": [0, 4, 7, 10],
  maj7: [0, 4, 7, 11],
  min7: [0, 3, 7, 10],
  dim7: [0, 3, 6, 9],
  m7b5: [0, 3, 6, 10],
  mMaj7: [0, 3, 7, 11],
};
const SUFFIX: Record<string, string> = {
  maj: "", min: "m", dim: "dim", aug: "aug", sus2: "sus2", sus4: "sus4", "7": "7", maj7: "maj7", min7: "m7",
  dim7: "dim7", m7b5: "m7♭5", mMaj7: "mMaj7",
};
const QUALITY_LABEL: Record<string, string> = {
  maj: "Major", min: "Minor", dim: "Diminished", aug: "Augmented", sus2: "Suspended 2nd", sus4: "Suspended 4th",
  "7": "Dominant 7th", maj7: "Major 7th", min7: "Minor 7th", dim7: "Diminished 7th", m7b5: "Half-diminished 7th", mMaj7: "Minor-major 7th",
};
export const qualityLabel = (quality: string) => QUALITY_LABEL[quality] ?? quality;

/** "C", "C#", "C♯", "Db", "D♭" -> 0..11, or null if it is not a note name. */
export function pitchClass(name: string): number | null {
  const m = /^([A-G])([#♯b♭]?)$/.exec(name.trim());
  if (!m) return null;
  const shift = m[2] === "#" || m[2] === "♯" ? 1 : m[2] === "b" || m[2] === "♭" ? -1 : 0;
  return (LETTER_PC[m[1]] + shift + 12) % 12;
}

/** "C#4" -> 61 (C4 = 60). null for anything that is not a note name with an octave. */
export function parseNote(name: string): number | null {
  const m = /^([A-G][#♯b♭]?)(-?\d)$/.exec(name.trim());
  if (!m) return null;
  const pc = pitchClass(m[1]);
  if (pc === null) return null;
  const midi = (Number(m[2]) + 1) * 12 + pc;
  return midi >= 0 && midi <= 127 ? midi : null;
}

export const pcName = (pc: number, acc: Accidentals) => (acc === "sharps" ? SHARP_NAMES : FLAT_NAMES)[((pc % 12) + 12) % 12];
export const midiName = (midi: number, acc: Accidentals) => `${pcName(midi, acc)}${Math.floor(midi / 12) - 1}`;
export const isBlackKey = (midi: number) => [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);

/** Pitch-class names spelled for the user's accidentals setting: ["C","E","G"] / ["D♭","F","A♭"]. */
export function chordPitchClasses(rootNote: string, quality: string): number[] {
  const root = pitchClass(rootNote);
  const intervals = QUALITY_INTERVALS[quality];
  if (root === null || !intervals) return [];
  return intervals.map((i) => (root + i) % 12);
}

interface ChordLike { root_note: string; chord_quality: string; bass_note: string | null }

/** "C♯m7/G♯" or "D♭m7/A♭": rebuilt from root, quality and bass so the spelling follows the setting. */
export function displayChord(c: ChordLike, acc: Accidentals): string {
  const root = pitchClass(c.root_note);
  if (root === null) return c.root_note + (SUFFIX[c.chord_quality] ?? c.chord_quality);
  const bass = c.bass_note === null ? null : pitchClass(c.bass_note);
  return `${pcName(root, acc)}${SUFFIX[c.chord_quality] ?? c.chord_quality}${bass === null ? "" : `/${pcName(bass, acc)}`}`;
}

/** Index of the chord sounding at time t (binary search over start-sorted chords), or -1 in a gap / before the first. */
export function activeIndex(chords: readonly { start_time: number; end_time: number }[], t: number): number {
  let lo = 0;
  let hi = chords.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (t < chords[mid].start_time) hi = mid - 1;
    else if (t >= chords[mid].end_time) lo = mid + 1;
    else return mid;
  }
  return -1;
}

/** Notes that sound at any moment inside [start, end). */
export function notesWithin<T extends { start_time: number; end_time: number }>(notes: readonly T[], start: number, end: number): T[] {
  return notes.filter((n) => n.start_time < end && n.end_time > start);
}

/** Friendly text for the worker's stage names. */
export function stageLabel(stage: string | null): string {
  const labels: Record<string, string> = {
    queued: "Waiting for a free worker",
    decoding: "Reading the audio",
    harmonic_separation: "Separating harmony from drums",
    tuning: "Checking the tuning",
    chroma: "Analyzing harmony",
    bass_chroma: "Listening to the bass",
    beats: "Finding the beat",
    chord_decoding: "Deciding the chords",
    done: "Done",
  };
  return stage ? labels[stage] ?? "Working" : "Starting";
}
