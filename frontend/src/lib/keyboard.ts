// Piano keyboard geometry (pure): which keys are white/black and where the black keys sit, as percentages of the width.
import { isBlackKey } from "./music";

export interface KeyboardLayout {
  whites: { midi: number; left: number; width: number }[]; // percent of the keyboard width
  blacks: { midi: number; left: number; width: number }[];
}

const BLACK_RATIO = 0.62; // black key width relative to a white key

/** Layout for MIDI notes from..to inclusive. The range should start and end on white keys. */
export function keyboardLayout(from: number, to: number): KeyboardLayout {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from > to) throw new Error("invalid keyboard range");
  const whiteMidis: number[] = [];
  for (let m = from; m <= to; m++) if (!isBlackKey(m)) whiteMidis.push(m);
  const w = 100 / whiteMidis.length;
  const whites = whiteMidis.map((midi, i) => ({ midi, left: i * w, width: w }));
  const blacks: KeyboardLayout["blacks"] = [];
  let whitesSoFar = 0;
  for (let m = from; m <= to; m++) {
    if (!isBlackKey(m)) {
      whitesSoFar++;
      continue;
    }
    if (whitesSoFar === 0) continue; // a black key before the first white key would hang off the left edge
    blacks.push({ midi: m, left: whitesSoFar * w - (w * BLACK_RATIO) / 2, width: w * BLACK_RATIO });
  }
  return { whites, blacks };
}
