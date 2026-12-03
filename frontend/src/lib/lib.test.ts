import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { keyboardLayout } from "./keyboard";
import {
  QUALITY_INTERVALS, activeIndex, chordPitchClasses, displayChord, midiName, notesWithin, parseNote, pcName, pitchClass, qualityLabel, stageLabel,
} from "./music";
import { blockRect, followScroll, rulerTicks, summary } from "./timeline";

const backend = (path: string) => readFileSync(new URL(`../../../backend/${path}`, import.meta.url), "utf8");

describe("music tables agree with the backend", () => {
  const rows = [...backend("app/audio/chords/definitions.py").matchAll(/ChordQuality\("([^"]+)", "([^"]*)", "([^"]+)", \(([\d, ]+)\)/g)];
  it("found the 12 qualities in definitions.py", () => expect(rows.length).toBe(12));
  it("same intervals, same labels, same chord-symbol suffixes", () => {
    for (const [, key, suffix, label, intervals] of rows) {
      expect(QUALITY_INTERVALS[key], key).toEqual(intervals.split(",").map(Number));
      expect(qualityLabel(key), key).toBe(label);
      // the UI writes the flat sign as ♭; everything else is identical to the backend's symbol
      expect(displayChord({ root_note: "C", chord_quality: key, bass_note: null }, "sharps").replace("♭", "b"), key).toBe(`C${suffix}`);
    }
    expect(Object.keys(QUALITY_INTERVALS).sort()).toEqual(rows.map((r) => r[1]).sort());
  });
  it("has a friendly label for every stage the worker reports", () => {
    const stages = [...backend("app/audio/features.py").match(/^STAGES = \(([^)]*)\)/m)![1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    for (const s of [...stages, "chord_decoding", "queued"]) expect(stageLabel(s), s).not.toBe("Working");
    expect(stageLabel(null)).toBe("Starting");
    expect(stageLabel("something_new")).toBe("Working");
  });
});

describe("note names", () => {
  it("parses pitch classes and notes, sharps and flats", () => {
    expect(["C", "C#", "C♯", "Db", "D♭", "B", "Cb"].map(pitchClass)).toEqual([0, 1, 1, 1, 1, 11, 11]);
    expect(["H", "", "c", "C##", "Cx"].map(pitchClass)).toEqual([null, null, null, null, null]);
    expect([parseNote("C4"), parseNote("C#4"), parseNote("A0"), parseNote("C2"), parseNote("G9"), parseNote("Bb3")]).toEqual([60, 61, 21, 36, 127, 58]);
    expect([parseNote("C"), parseNote("H4"), parseNote("C#"), parseNote("")]).toEqual([null, null, null, null]);
    expect(parseNote("A9")).toBeNull(); // MIDI 129
  });
  it("spells for the accidentals setting", () => {
    expect([61, 63, 66, 68, 70].map((m) => midiName(m, "sharps"))).toEqual(["C♯4", "D♯4", "F♯4", "G♯4", "A♯4"]);
    expect([61, 63, 66, 68, 70].map((m) => midiName(m, "flats"))).toEqual(["D♭4", "E♭4", "G♭4", "A♭4", "B♭4"]);
    expect([pcName(-1, "sharps"), pcName(13, "sharps")]).toEqual(["B", "C♯"]);
    for (let m = 21; m <= 108; m++) expect(parseNote(midiName(m, "sharps").replace("♯", "#"))).toBe(m);
  });
  it("rebuilds chord symbols with the right spelling, bass included", () => {
    const c = { root_note: "C#", chord_quality: "min7", bass_note: "G#" as string | null };
    expect(displayChord(c, "sharps")).toBe("C♯m7/G♯");
    expect(displayChord(c, "flats")).toBe("D♭m7/A♭");
    expect(displayChord({ root_note: "A", chord_quality: "maj", bass_note: null }, "sharps")).toBe("A");
    expect(displayChord({ root_note: "B", chord_quality: "m7b5", bass_note: null }, "sharps")).toBe("Bm7♭5");
    expect(displayChord({ root_note: "?", chord_quality: "weird", bass_note: null }, "sharps")).toBe("?weird"); // never throws
  });
  it("chord pitch classes", () => {
    expect(chordPitchClasses("A", "min7")).toEqual([9, 0, 4, 7]);
    expect(chordPitchClasses("G", "7")).toEqual([7, 11, 2, 5]);
    expect(chordPitchClasses("A#", "maj")).toEqual([10, 2, 5]);
    expect(chordPitchClasses("A", "nope")).toEqual([]);
    expect(chordPitchClasses("?", "maj")).toEqual([]);
  });
});

describe("time lookups", () => {
  const chords = [{ start_time: 1, end_time: 3 }, { start_time: 3, end_time: 4 }, { start_time: 6, end_time: 9 }];
  it("finds the chord sounding at a time, -1 in gaps", () => {
    const at = (t: number) => activeIndex(chords, t);
    expect([at(0), at(1), at(2.99), at(3), at(4), at(5.9), at(6), at(8.99), at(9), at(100)]).toEqual([-1, 0, 0, 1, -1, -1, 2, 2, -1, -1]);
    expect(activeIndex([], 1)).toBe(-1);
  });
  it("agrees with a linear scan on a long list", () => {
    const long = Array.from({ length: 500 }, (_, i) => ({ start_time: i * 2, end_time: i * 2 + 1.5 }));
    for (let t = -1; t < 1002; t += 0.37) {
      expect(activeIndex(long, t)).toBe(long.findIndex((c) => t >= c.start_time && t < c.end_time));
    }
  });
  it("selects notes overlapping a chord window", () => {
    const notes = [{ start_time: 0, end_time: 1 }, { start_time: 0.5, end_time: 2 }, { start_time: 2, end_time: 3 }, { start_time: 3, end_time: 4 }];
    expect(notesWithin(notes, 1, 3)).toEqual([notes[1], notes[2]]);
    expect(notesWithin([], 0, 1)).toEqual([]);
  });
});

describe("keyboard layout", () => {
  const k = keyboardLayout(36, 84);
  it("C2..C6 has 29 white and 20 black keys", () => {
    expect(k.whites.length).toBe(29);
    expect(k.blacks.length).toBe(20);
    expect(k.whites.reduce((s, w) => s + w.width, 0)).toBeCloseTo(100);
  });
  it("every black key straddles the boundary of its two neighbouring white keys", () => {
    for (const b of k.blacks) {
      const below = k.whites.find((w) => w.midi === b.midi - 1)!;
      const above = k.whites.find((w) => w.midi === b.midi + 1)!;
      expect(b.left + b.width / 2).toBeCloseTo(above.left);
      expect(above.left).toBeCloseTo(below.left + below.width);
    }
  });
  it("has no black key where the piano has none (E-F, B-C) and no key outside the range", () => {
    expect(k.blacks.some((b) => [4, 11].includes(b.midi % 12) || b.midi % 12 === 5 || b.midi % 12 === 0)).toBe(false);
    expect(k.blacks.every((b) => b.left >= 0 && b.left + b.width <= 100)).toBe(true);
    expect(keyboardLayout(60, 71).whites.length).toBe(7);
    expect(() => keyboardLayout(70, 60)).toThrow();
    expect(() => keyboardLayout(60.5, 70)).toThrow();
  });
});

describe("timeline geometry", () => {
  it("blocks scale with zoom and stay clickable when short", () => {
    expect(blockRect(2, 4, 48)).toEqual({ left: 96, width: 96 });
    expect(blockRect(2, 2.1, 48).width).toBe(14);
    expect(blockRect(-1, 1, 30)).toEqual({ left: 0, width: 30 });
  });
  it("ruler labels stay at least 64px apart at every zoom", () => {
    for (const z of [24, 48, 96]) {
      const t = rulerTicks(120, z);
      expect(t[0].time).toBe(0);
      expect((t[1].time - t[0].time) * z).toBeGreaterThanOrEqual(64);
    }
    expect(rulerTicks(0, 48)).toEqual([]);
    expect(rulerTicks(10, 0)).toEqual([]);
  });
  it("scrolls only when the playhead nears an edge", () => {
    expect(followScroll(300, 0, 600)).toBeNull();
    expect(followScroll(590, 0, 600)).toBe(410);
    expect(followScroll(10, 500, 600)).toBe(0);
    expect(followScroll(100, 0, 0)).toBeNull();
  });
  it("summarises", () => {
    expect(summary([])).toBe("0 chords");
    expect(summary([{ uncertain: false }])).toBe("1 chord");
    expect(summary([{ uncertain: true }, { uncertain: false }, { uncertain: true }])).toBe("3 chords · 2 uncertain");
  });
});
