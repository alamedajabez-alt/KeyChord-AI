import { describe, expect, it } from "vitest";
import { SEEK_TOLERANCE, holdsPick, resolveSelection } from "./followPlayback";

const chords = [
  { id: "a", start_time: 0, end_time: 4 },
  { id: "b", start_time: 4, end_time: 8 },
  { id: "gap", start_time: 10, end_time: 12 },
];

describe("resolveSelection", () => {
  it("follows the clock when nothing is picked", () => {
    const at = (t: number) => resolveSelection(chords, null, t).current?.id ?? null;
    expect([at(0), at(3.99), at(4), at(7.99), at(8), at(9.9), at(10), at(12), at(99)]).toEqual(["a", "a", "b", "b", null, null, "gap", null, null]);
    expect(resolveSelection(chords, null, 5)).toEqual({ active: chords[1], picked: null, current: chords[1] });
    expect(resolveSelection([], null, 1).current).toBeNull();
  });

  it("a pick holds while the clock is inside it, and wins over the active chord", () => {
    const s = resolveSelection(chords, "b", 5);
    expect(s.picked).toBe(chords[1]);
    expect(s.current).toBe(chords[1]);
  });

  it("a pick survives a seek that lands just before its start, but not a real move elsewhere", () => {
    expect(resolveSelection(chords, "b", 4 - 0.03).picked?.id).toBe("b");               // landed 30 ms early inside chord a
    expect(resolveSelection(chords, "b", 4 - 0.03).active?.id).toBe("a");               // ...where the exact clock still says a
    expect(resolveSelection(chords, "b", 4 - SEEK_TOLERANCE).picked?.id).toBe("b");
    expect(resolveSelection(chords, "b", 4 - SEEK_TOLERANCE - 0.01).picked).toBeNull();
    expect(resolveSelection(chords, "b", 1).current?.id).toBe("a");                     // scrubbed back: follow the clock
  });

  it("a pick lapses once the clock moves past the chord (auto-advance), including into a gap", () => {
    expect(resolveSelection(chords, "b", 7.99).picked?.id).toBe("b");
    expect(resolveSelection(chords, "b", 8).picked).toBeNull();
    expect(resolveSelection(chords, "b", 8).current).toBeNull();                         // the gap after b: nothing sounds
    expect(resolveSelection(chords, "b", 10).current?.id).toBe("gap");
  });

  it("ignores a pick that no longer exists", () => {
    expect(resolveSelection(chords, "deleted", 5).picked).toBeNull();
    expect(resolveSelection(chords, "deleted", 5).current?.id).toBe("b");
  });

  it("holdsPick is half-open: start - tolerance inclusive, end exclusive", () => {
    expect(holdsPick(chords[1], 4 - SEEK_TOLERANCE)).toBe(true);
    expect(holdsPick(chords[1], 8)).toBe(false);
    expect(holdsPick(chords[1], 7.999)).toBe(true);
  });
});
