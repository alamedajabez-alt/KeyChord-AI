import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vitest";
import type { Analysis, Chord, TranscribedNote } from "../../lib/api";
import type { AnalysisState } from "../../lib/useAnalysis";
import PianoKeys, { marksFor } from "./PianoKeys";
import PianoPanel from "./PianoPanel";
import TimelinePanel from "./TimelinePanel";

const chord = (over: Partial<Chord> = {}): Chord => ({
  id: "c1", chord_name: "Am7", root_note: "A", chord_quality: "min7", bass_note: null, start_time: 4, end_time: 8, confidence: 0.82,
  inversion: 0, uncertain: false, source: "detected",
  voicing: { left_hand_notes: ["A2", "E3"], right_hand_notes: ["C4", "E4", "G4", "A4"], voicing_type: "suggested_basic" }, ...over,
});
const note = (pitch: number, start: number, end: number): TranscribedNote => ({
  id: `n${pitch}${start}`, pitch, note_name: "x", octave: 4, start_time: start, end_time: end, confidence: 0.9, estimated_hand: "right",
});
const count = (html: string, re: RegExp) => (html.match(re) ?? []).length;
const noop = () => undefined;

describe("PianoKeys", () => {
  it("renders 49 real buttons with note names, only the first one tabbable", () => {
    const html = renderToStaticMarkup(<PianoKeys label="kb" accidentals="sharps" />);
    expect(count(html, /<button/g)).toBe(49);
    expect(count(html, /tabindex="0"/g)).toBe(1);
    expect(html).toContain('aria-label="C2"');
    expect(html).toContain('aria-label="C♯4"');
    expect(html).toContain('role="group"');
  });
  it("follows the accidentals setting", () => {
    expect(renderToStaticMarkup(<PianoKeys label="kb" accidentals="flats" />)).toContain('aria-label="D♭4"');
  });
  it("marks exact notes only where given, and pitch classes in every octave", () => {
    const exact = renderToStaticMarkup(<PianoKeys label="kb" accidentals="sharps" marks={marksFor([60, 64], "rh", () => "R")} />);
    expect(count(exact, /data-tone="rh"/g)).toBe(2);
    const pcs = renderToStaticMarkup(<PianoKeys label="kb" accidentals="sharps" pitchClassMarks={new Map([[0, { tone: "chord", label: "R" }]])} />);
    expect(count(pcs, /data-tone="chord"/g)).toBe(5); // C2 C3 C4 C5 C6
    expect(pcs).toContain("detected chord tone");
  });
});

describe("PianoPanel: three clearly separate things", () => {
  const render = (props: Partial<Parameters<typeof PianoPanel>[0]> = {}) =>
    renderToStaticMarkup(<PianoPanel chord={chord()} pinned={false} onFollow={noop} notes={[]} analysisDone {...props} />);

  it("has a detected-chord, a transcribed-notes and a suggested-voicing section, each with its own keyboard and badge", () => {
    const html = render();
    for (const h of ["Detected chord", "Transcribed notes", "Suggested voicing"]) expect(html).toContain(`>${h}<`);
    expect(count(html, /<section/g)).toBe(3);
    expect(count(html, /<button[^>]*data-midi/g)).toBe(3 * 49);
    expect(html).toContain("From the audio");
    expect(html).toContain("Our suggestion");
    expect(html).toContain("It is not what the player played");
  });
  it("shows the detected chord as dots on its pitch classes (A C E G in every octave), root and slash bass labelled", () => {
    const html = render({ chord: chord({ bass_note: "G" }) });
    expect(count(html, /data-tone="chord"/g)).toBe(17); // C2..C6 holds 5 C, 4 E, 4 G and 4 A keys
    expect(html).toContain("A C E G");
    expect(html).toContain("bass G");
    expect(html).toContain(">R<");
    expect(html).toContain(">B<");
    expect(html).toContain("Minor 7th");
  });
  it("shows the suggested voicing as exact L / R keys, never as chord dots", () => {
    const html = render();
    expect(count(html, /data-tone="lh"/g)).toBe(2);
    expect(count(html, /data-tone="rh"/g)).toBe(4);
    expect(html).toContain("A2 E3");
    expect(html).toContain("C4 E4 G4 A4");
    expect(html).toContain("Hear this voicing");
  });
  it("says transcription is unavailable instead of faking notes, and never fills that layer from the chord", () => {
    const html = render();
    expect(html).toContain("Note transcription isn&#x27;t available yet");
    expect(count(html, /data-tone="note"/g)).toBe(0);
    expect(html).toContain("Not available yet");
  });
  it("shows real transcribed notes that overlap the chord, as their own marks", () => {
    const html = render({ notes: [note(57, 4, 6), note(64, 5, 7), note(72, 9, 10)] });
    expect(count(html, /data-tone="note"/g)).toBe(2);   // the note at 9-10 s is outside the 4-8 s chord
    expect(html).toContain("A3 E4");
    expect(count(html, /data-tone="rh"/g)).toBe(4);     // the voicing is unchanged by the transcription
  });
  it("flags an uncertain chord and reports a missing voicing", () => {
    expect(render({ chord: chord({ uncertain: true }) })).toContain("Uncertain: the analysis wasn&#x27;t sure");
    expect(render({ chord: chord({ voicing: null }) })).toContain("No voicing was stored for this chord");
  });
  it("is calm with no chord, and offers to resume following playback when pinned", () => {
    const none = render({ chord: null });
    expect(none).toContain("No chord selected.");
    expect(none).toContain("No chord at this moment");
    expect(count(none, /data-tone=/g)).toBe(0);
    expect(render({ chord: null, analysisDone: false })).toContain("once the song is analyzed");
    expect(render({ pinned: true })).toContain("Follow playback</button>");
    expect(render({ pinned: true })).toContain("Chord you picked");
    expect(render()).toContain("Chord now");
  });
  it("ignores note names it cannot parse instead of crashing", () => {
    const html = render({ chord: chord({ voicing: { left_hand_notes: ["??"], right_hand_notes: ["C4", "x9"], voicing_type: "suggested_basic" } }) });
    expect(count(html, /data-tone="rh"/g)).toBe(1);
  });
});

describe("TimelinePanel", () => {
  const analysis = (over: Partial<AnalysisState> = {}): AnalysisState => ({
    phase: "completed", analysis: { id: "a1", status: "completed", progress: 1, stage: "done", tempo: 90, error_message: null } as Analysis,
    chords: [chord({ id: "c1", chord_name: "C", root_note: "C", chord_quality: "maj", start_time: 0, end_time: 4 }),
             chord({ id: "c2", start_time: 4, end_time: 8, uncertain: true, confidence: 0.1 }),
             chord({ id: "c3", chord_name: "G/B", root_note: "G", chord_quality: "maj", bass_note: "B", start_time: 8, end_time: 12 })],
    notes: [], error: null, starting: false, start: vi.fn(), ...over,
  });
  const player = { currentTime: 5, duration: 12, playing: false, seek: noop };
  const render = (a: AnalysisState, songId = "s1", extra: { activeId?: string | null; pinnedId?: string | null } = {}) =>
    renderToStaticMarkup(
      <MemoryRouter>
        <TimelinePanel songId={songId || undefined} analysis={a} player={player} activeId={extra.activeId ?? null} pinnedId={extra.pinnedId ?? null} onSelect={noop} />
      </MemoryRouter>,
    );

  it("lays out every chord as a button with name, time and confidence, in time order", () => {
    const html = render(analysis());
    expect(count(html, /<li /g)).toBe(3);
    expect(html).toContain("C, 0:00 to 0:04, confidence 82%");
    expect(html).toContain("Am7, 0:04 to 0:08, confidence 10%, uncertain");
    expect(html).toContain("G/B");
    expect(html).toContain("3 chords · 1 uncertain");
    expect(html.indexOf(">C<")).toBeLessThan(html.indexOf("Am7"));
  });
  it("marks uncertain chords (dashed, warning icon) and the playing / picked chords", () => {
    const html = render(analysis(), "s1", { activeId: "c2", pinnedId: "c3" });
    expect(count(html, /data-uncertain="true"/g)).toBe(1);
    expect(count(html, /aria-current="true"/g)).toBe(1);
    expect(count(html, /aria-pressed="true"/g)).toBeGreaterThanOrEqual(2); // picked chord + selected zoom
  });
  it("draws the playhead at currentTime x zoom (5 s x 48 px = 240 px)", () => {
    expect(render(analysis())).toContain('style="left:240px" data-testid="playhead"');
  });
  it("spells chords with the saved accidentals (default sharps) and warns that detection can be wrong", () => {
    const html = render(analysis({ chords: [chord({ root_note: "C#", chord_quality: "maj" })] }));
    expect(html).toContain("C♯");
    expect(html).toContain("Detected from the audio, so it can be wrong");
  });
  it("covers every other state without chords on screen", () => {
    expect(render(analysis({ phase: "loading", chords: [] }))).toContain("Loading analysis");
    const none = render(analysis({ phase: "none", analysis: null, chords: [] }));
    expect(none).toContain("Analyze chords");
    expect(render(analysis({ phase: "none", analysis: null, chords: [], starting: true }))).toContain("disabled");
    const active = render(analysis({ phase: "active", chords: [], analysis: { id: "a", status: "running", stage: "chroma", progress: 0.42 } as Analysis }));
    expect(active).toContain("Analyzing harmony");
    expect(active).toContain('aria-valuenow="42"');
    expect(render(analysis({ phase: "active", chords: [], analysis: { id: "a", status: "queued", stage: null, progress: 0 } as Analysis }))).toContain("Waiting for a free worker");
    const failed = render(analysis({ phase: "failed", chords: [], analysis: { id: "a", status: "failed", error_message: "This audio has no chords I can read." } as Analysis }));
    expect(failed).toContain("The analysis didn&#x27;t finish");
    expect(failed).toContain("This audio has no chords I can read.");
    expect(render(analysis({ phase: "error", analysis: null, chords: [], error: "Couldn't reach the server." }))).toContain("Couldn&#x27;t load the analysis");
    expect(render(analysis({ chords: [] }))).toContain("No chords were found");
    expect(render(analysis(), "")).toContain("Start with a song");
    for (const s of [none, active, failed]) expect(s).not.toContain("<ol");
  });
});
