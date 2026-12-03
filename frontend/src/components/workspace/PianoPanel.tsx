import { AlertTriangle, Volume2 } from "lucide-react";
import { memo, useMemo } from "react";
import type { Chord, TranscribedNote } from "../../lib/api";
import { formatTime } from "../../lib/format";
import { chordPitchClasses, displayChord, midiName, notesWithin, parseNote, pcName, pitchClass, qualityLabel, type Accidentals } from "../../lib/music";
import { playNotes } from "../../lib/pianoSound";
import { useSettings } from "../../lib/useSettings";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { Card } from "../ui/Card";
import PianoKeys, { marksFor, type KeyMark } from "./PianoKeys";

interface Props {
  chord: Chord | null; // the chord being shown (playing now, or the one the user picked)
  pinned: boolean; // true when the user picked it, so it no longer follows playback
  onFollow: () => void; // go back to following playback
  notes: TranscribedNote[];
  analysisDone: boolean;
}

function Section({ id, title, badge, tone, description, children }: {
  id: string; title: string; badge: string; tone: "ok" | "neutral" | "warn"; description: string; children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="rounded-xl bg-white/[.035] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={id} className="text-sm">{title}</h3>
        <Badge tone={tone}>{badge}</Badge>
      </div>
      <p className="mb-3 mt-1 text-xs text-mutedfg">{description}</p>
      <div className="overflow-x-auto pb-1">{children}</div>
    </section>
  );
}

const names = (notes: string[], acc: Accidentals) =>
  notes.map((n) => { const m = parseNote(n); return m === null ? n : midiName(m, acc); });

function PianoPanel({ chord, pinned, onFollow, notes, analysisDone }: Props) {
  const { settings } = useSettings();
  const acc = settings.accidentals;

  const detected = useMemo(() => {
    if (!chord) return null;
    const root = pitchClass(chord.root_note);
    const bass = chord.bass_note === null ? null : pitchClass(chord.bass_note);
    const marks = new Map<number, KeyMark>();
    for (const pc of chordPitchClasses(chord.root_note, chord.chord_quality)) marks.set(pc, { tone: "chord", label: "" });
    if (root !== null) marks.set(root, { tone: "chord", label: "R" });
    if (bass !== null && bass !== root) marks.set(bass, { tone: "chord", label: "B" });
    return { marks, pcs: chordPitchClasses(chord.root_note, chord.chord_quality), root, bass };
  }, [chord]);

  const heard = useMemo(() => (chord ? notesWithin(notes, chord.start_time, chord.end_time) : []), [chord, notes]);
  const heardPitches = useMemo(() => [...new Set(heard.map((n) => n.pitch))].sort((a, b) => a - b), [heard]);

  const voicing = useMemo(() => {
    const parse = (xs: string[]) => xs.map(parseNote).filter((m): m is number => m !== null);
    return chord?.voicing ? { lh: parse(chord.voicing.left_hand_notes), rh: parse(chord.voicing.right_hand_notes) } : null;
  }, [chord]);
  const voicingMarks = useMemo(() => voicing ? new Map([...marksFor(voicing.lh, "lh", () => "L"), ...marksFor(voicing.rh, "rh", () => "R")]) : undefined, [voicing]);

  const play = (m: number) => void playNotes([m]);
  const title = chord ? displayChord(chord, acc) : "—";

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[.07] px-5 py-4">
        <div>
          <h2 className="text-sm">Piano</h2>
          <p className="mt-1 text-xs text-mutedfg">Three separate things: what was detected, what was heard, and what we suggest you play.</p>
        </div>
        {pinned ? (
          <Button variant="secondary" size="sm" onClick={onFollow}>Follow playback</Button>
        ) : (
          <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-mutedfg">
            <span className="h-2 w-2 rounded-full bg-brand" aria-hidden /> Following playback
          </span>
        )}
      </div>

      <div className="space-y-4 p-5">
        <div className="rounded-xl border border-white/10 p-4" aria-live="polite">
          <p className="label">{pinned ? "Chord you picked" : "Chord now"}</p>
          <p className="mt-2 font-mono text-3xl font-medium text-brand" data-testid="chord-title">{title}</p>
          {chord ? (
            <p className="mt-1 text-xs text-mutedfg">
              {qualityLabel(chord.chord_quality)} · {formatTime(chord.start_time)}–{formatTime(chord.end_time)}
            </p>
          ) : (
            <p className="mt-1 text-xs text-mutedfg">
              {analysisDone ? "No chord at this moment. Press play, or pick a chord on the timeline." : "Chords you pick on the timeline will show up here once the song is analyzed."}
            </p>
          )}
        </div>

        {/* 1 — detected chord: a label from the audio, so it has pitch classes but no octave */}
        <Section
          id="piano-detected" title="Detected chord" badge="From the audio" tone="ok"
          description="The chord the analysis heard. A chord name has no octave, so every key of these notes is marked."
        >
          <PianoKeys label="Detected chord tones" accidentals={acc} pitchClassMarks={detected?.marks} onPlay={play} />
          <div className="mt-3 text-sm">
            {chord && detected ? (
              <>
                <p>
                  <span className="font-mono font-bold">{displayChord(chord, acc)}</span>
                  <span className="text-mutedfg"> = {detected.pcs.map((pc) => pcName(pc, acc)).join(" ")}</span>
                  {detected.bass !== null && detected.bass !== detected.root && <span className="text-mutedfg"> · bass {pcName(detected.bass, acc)}</span>}
                </p>
                <p className="mt-1 text-xs text-mutedfg">
                  Confidence {Math.round(chord.confidence * 100)}% (relative, not a probability). R = root{detected.bass !== null && detected.bass !== detected.root ? ", B = bass" : ""}.
                </p>
                {chord.uncertain && (
                  <p role="status" className="mt-2 flex items-start gap-2 text-xs text-amber-300">
                    <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden /> Uncertain: the analysis wasn't sure about this chord. Check it by ear.
                  </p>
                )}
              </>
            ) : <p className="text-xs text-mutedfg">No chord selected.</p>}
          </div>
        </Section>

        {/* 2 — transcribed notes: exact pitches (with octave) heard in the audio */}
        <Section
          id="piano-notes" title="Transcribed notes" badge={notes.length ? "From the audio" : "Not available yet"} tone={notes.length ? "ok" : "neutral"}
          description="The exact notes picked out of the recording during this chord."
        >
          <PianoKeys label="Transcribed notes" accidentals={acc} marks={marksFor(heardPitches, "note", (m) => midiName(m, acc).replace(/\d/, ""))} onPlay={play} />
          <div className="mt-3 text-sm">
            {notes.length === 0 ? (
              <p className="text-xs text-mutedfg">Note transcription isn't available yet, so nothing is shown here. It will never be filled in from the chord.</p>
            ) : chord ? (
              heardPitches.length ? <p className="font-mono">{heardPitches.map((m) => midiName(m, acc)).join(" ")}</p> : <p className="text-xs text-mutedfg">No notes were transcribed during this chord.</p>
            ) : <p className="text-xs text-mutedfg">No chord selected.</p>}
          </div>
        </Section>

        {/* 3 — suggested voicing: an arrangement we propose, NOT what was played */}
        <Section
          id="piano-voicing" title="Suggested voicing" badge="Our suggestion" tone="warn"
          description="A playable left-hand and right-hand arrangement of the detected chord, smoothed from one chord to the next. It is not what the player played."
        >
          <PianoKeys label="Suggested voicing" accidentals={acc} marks={voicingMarks} onPlay={play} />
          <div className="mt-3 text-sm">
            {chord && voicing ? (
              <>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                  <dt className="text-amber-300">L · Left hand</dt>
                  <dd className="font-mono">{names(chord.voicing!.left_hand_notes, acc).join(" ")}</dd>
                  <dt className="text-violet-300">R · Right hand</dt>
                  <dd className="font-mono">{names(chord.voicing!.right_hand_notes, acc).join(" ")}</dd>
                </dl>
                <Button variant="secondary" size="sm" className="mt-3" onClick={() => void playNotes([...voicing.lh, ...voicing.rh])}>
                  <Volume2 size={14} aria-hidden /> Hear this voicing
                </Button>
              </>
            ) : chord ? <p className="text-xs text-mutedfg">No voicing was stored for this chord.</p> : <p className="text-xs text-mutedfg">No chord selected.</p>}
          </div>
        </Section>
        <p className="text-[11px] text-mutedfg">Click or tap any key to hear it. Keys are marked in different ways on purpose: dots = detected chord tones, blue = transcribed notes, amber L / violet R = suggested hands.</p>
      </div>
    </Card>
  );
}

// The workspace re-renders on every animation frame while the song plays; the piano only needs to when its inputs change.
export default memo(PianoPanel);
