// Which chord is "current": the one under the audio clock, or the one the user picked (pure, unit-tested).
import { activeIndex } from "./music";

/**
 * A browser does not seek frame-exactly: asking for 8.00 s can land at 7.97 s. A picked chord therefore still
 * counts as "held" for this long before its start, so that click-to-seek never bounces back to the previous chord.
 */
export const SEEK_TOLERANCE = 0.15; // seconds

interface Timed { id: string; start_time: number; end_time: number }

export interface Selection<T extends Timed> {
  active: T | null; // the chord sounding at the clock (exact; null in a gap, before the first chord, or after the last)
  picked: T | null; // the user's pick, but only while the clock is still inside it
  current: T | null; // what the piano and the highlight show: the pick if it still holds, otherwise the active chord
}

/** A pick holds while the clock is inside the chord (allowing for an early seek). Once the clock leaves it, it lapses. */
export const holdsPick = (picked: Timed, t: number) => t >= picked.start_time - SEEK_TOLERANCE && t < picked.end_time;

export function resolveSelection<T extends Timed>(chords: readonly T[], pickedId: string | null, t: number): Selection<T> {
  const active = chords[activeIndex(chords, t)] ?? null;
  const pick = pickedId === null ? undefined : chords.find((c) => c.id === pickedId);
  const picked = pick && holdsPick(pick, t) ? pick : null;
  return { active, picked, current: picked ?? active };
}
