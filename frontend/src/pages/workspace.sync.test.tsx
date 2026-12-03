// @vitest-environment jsdom
// The studio's clock wiring, driven end to end: real Workspace, real hooks, a fake <audio> we control frame by frame.
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { displayChord } from "../lib/music";
import Workspace from "./Workspace";

vi.mock("../lib/useWaveform", () => ({ useWaveform: () => ({ peaks: null, loading: false }) }));
// displayChord is called once per chord block each time the chord lane renders: counting calls counts lane renders
vi.mock("../lib/music", async (original) => {
  const music = await original<typeof import("../lib/music")>();
  return { ...music, displayChord: vi.fn(music.displayChord) };
});

class FakeAudio extends EventTarget {
  static last: FakeAudio;
  static seekLag = 0; // how many seconds early the "browser" lands after a seek (mp3 seeks are not frame exact)
  src = ""; preload = ""; preservesPitch = true; playbackRate = 1; paused = true; ended = false; duration = 12;
  private t = 0;
  constructor() { super(); FakeAudio.last = this; }
  get currentTime() { return this.t; }
  set currentTime(v: number) { this.t = Math.max(0, v - FakeAudio.seekLag); this.dispatchEvent(new Event("seeked")); }
  play() { this.paused = false; this.dispatchEvent(new Event("playing")); return Promise.resolve(); }
  pause() { this.paused = true; this.dispatchEvent(new Event("pause")); }
  removeAttribute() {} load() {}
  /** the audio clock moving on its own (playback), without a seek */
  advanceTo(t: number) { this.t = t; }
}

const voicing = (lh: string[], rh: string[]) => ({ left_hand_notes: lh, right_hand_notes: rh, voicing_type: "suggested_basic" });
const chord = (id: string, name: string, root: string, quality: string, start: number, end: number, extra = {}) => ({
  id, chord_name: name, root_note: root, chord_quality: quality, bass_note: null, start_time: start, end_time: end, confidence: 0.8,
  inversion: 0, uncertain: false, source: "detected", voicing: voicing(["C2", "G2"], ["E4", "G4", "C5"]), ...extra,
});
const CHORDS = [chord("c1", "C", "C", "maj", 0, 4), chord("c2", "Am7", "A", "min7", 4, 8), chord("c3", "G", "G", "maj", 8, 12)];
const ANALYSIS = { id: "a1", song_id: "s1", status: "completed", stage: "done", progress: 1, error_message: null, tempo: 90, estimated_key: null, key_confidence: null, analysis_version: "t", created_at: "", started_at: null, completed_at: null };
const SONG = { id: "s1", original_filename: "demo.wav", duration: 12, audio_format: "wav", size_bytes: 100, created_at: "" };

let frames: FrameRequestCallback[] = [];
const runFrame = () => act(() => { const due = frames; frames = []; due.forEach((cb) => cb(0)); });
const at = (t: number) => { FakeAudio.last.advanceTo(t); runFrame(); }; // playback reaches time t, one animation frame later
const title = () => screen.getByTestId("chord-title").textContent;
const active = () => document.querySelector('button[aria-current="true"]')?.getAttribute("aria-label") ?? null;
const block = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}, `) });
const play = () => { fireEvent.click(screen.getByRole("button", { name: "Play" })); runFrame(); };

async function openStudio() {
  render(
    <MemoryRouter initialEntries={["/s/s1"]}>
      <Routes><Route path="/s/:songId" element={<Workspace />} /></Routes>
    </MemoryRouter>,
  );
  await screen.findByRole("button", { name: /^C, 0:00/ });
  act(() => { FakeAudio.last.dispatchEvent(new Event("loadedmetadata")); });
}

beforeEach(() => {
  frames = [];
  FakeAudio.seekLag = 0;
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  vi.stubGlobal("cancelAnimationFrame", () => undefined);
  vi.stubGlobal("fetch", async (url: string) => {
    const body = url.endsWith("/chords") ? CHORDS : url.endsWith("/notes") ? [] : url.endsWith("/analysis") || url.includes("/analyses/") ? ANALYSIS : SONG;
    return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
  });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("the active chord follows audio.currentTime", () => {
  it("starts on the first chord and shows it everywhere", async () => {
    await openStudio();
    expect(active()).toContain("C, 0:00");
    expect(title()).toBe("C");
    expect(screen.getByText("Chord now")).toBeTruthy();
  });

  it("auto-advances through the chords as playback moves, in the timeline and on the piano", async () => {
    await openStudio();
    play();
    at(3.9);
    expect(title()).toBe("C");
    at(4.0);
    expect(active()).toContain("Am7, 0:04");
    expect(title()).toBe("Am7");
    at(8.5);
    expect(active()).toContain("G, 0:08");
    expect(title()).toBe("G");
    expect(screen.getByText("Chord now")).toBeTruthy();       // still following, nothing pinned
  });

  it("keeps the chord while paused, follows scrubbing (a seek from the waveform), and clears at the end", async () => {
    await openStudio();
    act(() => { FakeAudio.last.currentTime = 5; });            // waveform scrub while paused
    expect(active()).toContain("Am7");
    expect(title()).toBe("Am7");
    act(() => { FakeAudio.last.currentTime = 1; });
    expect(title()).toBe("C");
    act(() => { FakeAudio.last.currentTime = 12; });           // the very end: no chord sounds any more
    expect(active()).toBeNull();
    expect(title()).toBe("—");
    expect(screen.getByText(/No chord at this moment/)).toBeTruthy();
  });
});

describe("click-to-seek", () => {
  it("jumps playback to the chord's start and pins it on the piano", async () => {
    await openStudio();
    fireEvent.click(block("G"));
    expect(FakeAudio.last.currentTime).toBe(8);
    expect(title()).toBe("G");
    expect(screen.getByText("Chord you picked")).toBeTruthy();
    expect(block("G").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("button", { name: "Follow playback" })).toBeTruthy();
  });

  it("a picked chord stays shown while paused, and 'Follow playback' returns to the clock", async () => {
    await openStudio();
    fireEvent.click(block("G"));
    runFrame();
    expect(title()).toBe("G");
    fireEvent.click(screen.getByRole("button", { name: "Follow playback" }));
    expect(screen.getByText("Chord now")).toBeTruthy();
    expect(title()).toBe("G");                                 // the clock is at 8 s, so following also shows G
    act(() => { FakeAudio.last.currentTime = 1; });
    expect(title()).toBe("C");
  });

  it("survives a seek that lands a few milliseconds BEFORE the chord starts (the browser is not frame-exact)", async () => {
    await openStudio();
    play();
    FakeAudio.seekLag = 0.03;
    fireEvent.click(block("G"));                               // asks for 8.00, the audio lands at 7.97 (inside Am7)
    runFrame();
    runFrame();
    expect(title()).toBe("G");                                 // the piano must not flip back to Am7
    expect(screen.getByText("Chord you picked")).toBeTruthy();
    expect(active()).toContain("G, 0:08");
  });

  it("while playing, a picked chord hands back to following as soon as playback moves past it", async () => {
    await openStudio();
    play();
    fireEvent.click(block("Am7"));
    at(4.01);
    expect(screen.getByText("Chord you picked")).toBeTruthy();
    at(7.9);
    expect(title()).toBe("Am7");
    expect(screen.getByText("Chord you picked")).toBeTruthy();
    at(8.2);                                                    // Am7 is over: auto-advance resumes
    expect(title()).toBe("G");
    expect(screen.getByText("Chord now")).toBeTruthy();
  });

  it("scrubbing somewhere else drops the pick instead of leaving the piano on a chord that is not playing", async () => {
    await openStudio();
    fireEvent.click(block("G"));
    expect(screen.getByText("Chord you picked")).toBeTruthy();
    act(() => { FakeAudio.last.currentTime = 1; });             // user drags the waveform back to the start
    expect(title()).toBe("C");
    expect(screen.getByText("Chord now")).toBeTruthy();
    act(() => { FakeAudio.last.currentTime = 9; });             // ... and later back into G: must not silently re-pin
    expect(screen.getByText("Chord now")).toBeTruthy();
  });

  it("every chord block seeks to its own start", async () => {
    await openStudio();
    for (const [name, start] of [["Am7", 4], ["C", 0], ["G", 8]] as const) {
      fireEvent.click(block(name));
      expect(FakeAudio.last.currentTime).toBe(start);
    }
    await waitFor(() => expect(title()).toBe("G"));
  });
});

describe("cost of following a 60 fps clock", () => {
  it("moving the playhead inside a chord does not re-render the chord blocks or the piano", async () => {
    await openStudio();
    play();
    at(1);
    const calls = () => vi.mocked(displayChord).mock.calls.length;
    const before = calls();
    for (let i = 0; i < 40; i++) at(1 + i * 0.05);                // 40 frames, 2 s of playback, all inside chord C
    expect(calls() - before).toBe(0);
    const beforeChange = calls();
    at(4.5);                                                      // crossing into Am7 changes the highlight: a re-render, once
    at(4.55);
    at(4.6);
    expect(calls() - beforeChange).toBeLessThanOrEqual(CHORDS.length * 2 + 1); // lane once, piano title once
    expect(title()).toBe("Am7");
  });
});
