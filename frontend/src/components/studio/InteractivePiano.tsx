import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Hand, Music, Piano, Volume2 } from 'lucide-react';
import type {
  AccidentalPreference,
  ChordEvent,
  NotationStyle,
  PianoVoicing,
  TranscribedNote,
} from '../../types/music';
import {
  formatChordSymbol,
  formatNoteName,
  formatPitchWithOctave,
  formatTimestampPrecise,
  midiToNoteLabel,
} from '../../utils/musicTheory';
import { pianoSynth } from '../../utils/pianoSynth';

interface InteractivePianoProps {
  activeChord: ChordEvent | null;
  activeVoicing: PianoVoicing | null;
  transcribedNotes: TranscribedNote[];
  currentTime: number;
  accidentalPreference: AccidentalPreference;
  notationStyle: NotationStyle;
}

interface PianoKeySpec {
  midi: number;
  isBlack: boolean;
  pitchClass: number;
  octave: number;
}

const START_MIDI = 36; // C2
const END_MIDI = 83; // B5 (4 full octaves, 48 keys)
const BLACK_PITCH_CLASSES = new Set([1, 3, 6, 8, 10]);

const ALL_KEYS: PianoKeySpec[] = Array.from({ length: END_MIDI - START_MIDI + 1 }, (_, i) => {
  const midi = START_MIDI + i;
  const pitchClass = midi % 12;
  const octave = Math.floor(midi / 12) - 1;
  return {
    midi,
    isBlack: BLACK_PITCH_CLASSES.has(pitchClass),
    pitchClass,
    octave,
  };
});

const WHITE_KEYS = ALL_KEYS.filter((k) => !k.isBlack);

const NOTE_TO_PC: Record<string, number> = {
  C: 0,
  'B#': 0,
  'C#': 1,
  Db: 1,
  D: 2,
  'D#': 3,
  Eb: 3,
  E: 4,
  Fb: 4,
  F: 5,
  'E#': 5,
  'F#': 6,
  Gb: 6,
  G: 7,
  'G#': 8,
  Ab: 8,
  A: 9,
  'A#': 10,
  Bb: 10,
  B: 11,
  Cb: 11,
};

export function InteractivePiano({
  activeChord,
  activeVoicing,
  transcribedNotes,
  currentTime,
  accidentalPreference,
  notationStyle,
}: InteractivePianoProps) {
  const [keyboardLayer, setKeyboardLayer] = useState<'voicing' | 'transcribed'>('voicing');
  const [noteScope, setNoteScope] = useState<'active' | 'chord-window' | 'all'>('chord-window');

  // Active transcribed notes sounding right now at currentTime
  const soundingNotes = useMemo(
    () => transcribedNotes.filter((n) => currentTime >= n.startTime && currentTime <= n.endTime),
    [transcribedNotes, currentTime]
  );

  // Notes within the currently selected chord's time span
  const visibleTranscribedNotes = useMemo(() => {
    if (noteScope === 'active') return soundingNotes;
    if (noteScope === 'chord-window' && activeChord) {
      return transcribedNotes.filter(
        (n) => n.endTime >= activeChord.startTime && n.startTime <= activeChord.endTime
      );
    }
    return transcribedNotes.slice(0, 32);
  }, [noteScope, soundingNotes, activeChord, transcribedNotes]);

  const leftHandSet = useMemo(() => {
    if (keyboardLayer === 'voicing') {
      return new Set(activeVoicing?.leftHandMidi ?? []);
    }
    return new Set(soundingNotes.filter((n) => n.hand === 'left').map((n) => n.midi));
  }, [keyboardLayer, activeVoicing, soundingNotes]);

  const rightHandSet = useMemo(() => {
    if (keyboardLayer === 'voicing') {
      return new Set(activeVoicing?.rightHandMidi ?? []);
    }
    return new Set(soundingNotes.filter((n) => n.hand === 'right').map((n) => n.midi));
  }, [keyboardLayer, activeVoicing, soundingNotes]);

  const rootPitchClass = activeChord ? NOTE_TO_PC[activeChord.root] ?? -1 : -1;
  const bassPitchClass = activeChord ? NOTE_TO_PC[activeChord.bass] ?? -1 : -1;

  // Identify lowest sounding bass MIDI key for precise "B" bass indicator
  const lowestHighlightedMidi = useMemo(() => {
    const all = [...leftHandSet, ...rightHandSet].sort((a, b) => a - b);
    return all[0] ?? null;
  }, [leftHandSet, rightHandSet]);

  const handleAuditionVoicing = () => {
    if (!activeVoicing) return;
    pianoSynth.playChord([...activeVoicing.leftHandMidi, ...activeVoicing.rightHandMidi]);
  };

  // Precompute white-key index for accurate black key positioning
  const whiteKeyIndexByMidi = useMemo(() => {
    const map = new Map<number, number>();
    WHITE_KEYS.forEach((wk, i) => map.set(wk.midi, i));
    return map;
  }, []);

  const totalWhiteKeys = WHITE_KEYS.length;

  return (
    <section aria-label="Interactive piano and harmonic breakdown" className="space-y-5">
      {/* Three Strictly Separated Musical Concepts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* 1. DETECTED CHORD */}
        <div className="lg:col-span-4 rounded-2xl border border-[#252F28] bg-[#151C17] p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Music className="h-4 w-4 text-[#B7F34A]" />
                <h3 className="text-xs font-semibold tracking-wide text-[#8A9690]">
                  1. Detected Chord
                </h3>
              </div>
              {activeChord && (
                <span className="font-mono text-xs tabular-nums text-[#8A9690]">
                  {Math.round(activeChord.confidence * 100)}% confidence
                </span>
              )}
            </div>

            {activeChord ? (
              <div className="space-y-4">
                <div>
                  <p className="font-[var(--font-display)] text-3xl font-extrabold tracking-tight text-[#F4F7F2]">
                    {formatChordSymbol(activeChord.chordName, accidentalPreference)}
                  </p>
                  {notationStyle === 'explicit' && (
                    <p className="mt-0.5 text-xs text-[#8A9690]">{activeChord.quality}</p>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="rounded-xl border border-[#252F28] bg-[#101511] p-3">
                    <p className="text-[#8A9690]">Root Note</p>
                    <p className="mt-1 font-mono text-base font-bold text-[#F4F7F2]">
                      {formatNoteName(activeChord.root, accidentalPreference)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#252F28] bg-[#101511] p-3">
                    <p className="text-[#8A9690]">Bass Note</p>
                    <p className="mt-1 font-mono text-base font-bold text-[#38BDF8]">
                      {formatNoteName(activeChord.bass, accidentalPreference)}
                    </p>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-xs text-[#8A9690]">Chord Tones</p>
                  <p className="font-mono text-sm font-semibold text-[#F4F7F2]">
                    {activeChord.tones
                      .map((t) => formatNoteName(t, accidentalPreference))
                      .join(' · ')}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#8A9690]">Select or play a chord to inspect its harmony.</p>
            )}
          </div>

          {activeChord && (
            <div
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-xs ${
                activeChord.uncertain
                  ? 'border-amber-500/40 bg-amber-950/20 text-amber-200'
                  : 'border-[#252F28] bg-[#101511] text-[#8A9690]'
              }`}
            >
              {activeChord.uncertain ? (
                <>
                  <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
                  <span>Uncertain detection — verify upper extensions by ear</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4 text-[#B7F34A] shrink-0" />
                  <span>High harmonic confidence</span>
                </>
              )}
            </div>
          )}
        </div>

        {/* 2. TRANSCRIBED NOTES */}
        <div className="lg:col-span-4 rounded-2xl border border-[#252F28] bg-[#151C17] p-5 flex flex-col space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Hand className="h-4 w-4 text-[#B7F34A]" />
              <h3 className="text-xs font-semibold tracking-wide text-[#8A9690]">
                2. Transcribed Notes
              </h3>
            </div>

            <div className="flex items-center gap-1 rounded-lg border border-[#252F28] bg-[#101511] p-0.5 text-[11px]">
              {(
                [
                  { id: 'active', label: 'Live' },
                  { id: 'chord-window', label: 'Chord' },
                  { id: 'all', label: 'All' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setNoteScope(tab.id)}
                  className={`rounded-md px-2 py-1 font-medium transition-colors ${
                    noteScope === tab.id
                      ? 'bg-[#151C17] text-[#B7F34A]'
                      : 'text-[#8A9690] hover:text-[#F4F7F2]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="studio-scroll max-h-60 overflow-y-auto rounded-xl border border-[#252F28] bg-[#101511] divide-y divide-[#252F28]">
            {visibleTranscribedNotes.length === 0 ? (
              <div className="p-5 text-center text-xs text-[#8A9690]">
                {noteScope === 'active'
                  ? 'No transcribed notes sounding at this exact timestamp.'
                  : 'No transcribed notes in this section.'}
              </div>
            ) : (
              visibleTranscribedNotes.map((note) => {
                const isSounding = currentTime >= note.startTime && currentTime <= note.endTime;
                const displayPitch = `${formatNoteName(note.noteName, accidentalPreference)}${note.octave}`;
                return (
                  <button
                    key={note.id}
                    type="button"
                    onClick={() => pianoSynth.playNote(note.midi)}
                    className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-xs transition-colors hover:bg-[#151C17] ${
                      isSounding ? 'bg-[#182419]' : ''
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`font-mono font-bold tabular-nums w-9 ${
                          isSounding ? 'text-[#B7F34A]' : 'text-[#F4F7F2]'
                        }`}
                      >
                        {displayPitch}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#8A9690]">
                        MIDI {note.midi}
                      </span>
                    </div>

                    <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] tabular-nums">
                      <span className="text-[#8A9690]">
                        {formatTimestampPrecise(note.startTime)}–{formatTimestampPrecise(note.endTime)}
                      </span>
                      <span
                        className={`font-sans font-semibold w-10 text-right ${
                          note.hand === 'left' ? 'text-[#38BDF8]' : 'text-[#B7F34A]'
                        }`}
                      >
                        {note.hand === 'left' ? 'LH' : 'RH'}
                      </span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
          <p className="text-[11px] text-[#8A9690]">
            Click any note row to hear its exact MIDI pitch.
          </p>
        </div>

        {/* 3. SUGGESTED PIANO VOICING */}
        <div className="lg:col-span-4 rounded-2xl border border-[#252F28] bg-[#151C17] p-5 flex flex-col justify-between space-y-4">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Piano className="h-4 w-4 text-[#B7F34A]" />
                <h3 className="text-xs font-semibold tracking-wide text-[#8A9690]">
                  3. Suggested Piano Voicing
                </h3>
              </div>
              {activeVoicing && (
                <button
                  type="button"
                  onClick={handleAuditionVoicing}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#252F28] bg-[#101511] px-2.5 py-1.5 text-xs font-semibold text-[#F4F7F2] hover:border-[#B7F34A] hover:text-[#B7F34A] transition-colors whitespace-nowrap shrink-0"
                >
                  <Volume2 className="h-3.5 w-3.5 text-[#B7F34A]" />
                  Play Voicing
                </button>
              )}
            </div>

            {activeVoicing ? (
              <div className="space-y-3.5">
                <div>
                  <p className="text-xs text-[#8A9690]">Voicing Pattern</p>
                  <p className="mt-0.5 font-[var(--font-display)] text-lg font-bold text-[#F4F7F2]">
                    {activeVoicing.voicingType}
                  </p>
                </div>

                <div className="rounded-xl border border-[#252F28] bg-[#101511] p-3 space-y-1">
                  <p className="text-xs font-medium text-[#38BDF8]">Left Hand (Bass / Shell)</p>
                  <p className="font-mono text-sm font-semibold text-[#F4F7F2]">
                    {activeVoicing.leftHandNotes
                      .map((n) => formatPitchWithOctave(n, accidentalPreference))
                      .join(' · ')}
                  </p>
                </div>

                <div className="rounded-xl border border-[#252F28] bg-[#101511] p-3 space-y-1">
                  <p className="text-xs font-medium text-[#B7F34A]">Right Hand (Color / Extensions)</p>
                  <p className="font-mono text-sm font-semibold text-[#F4F7F2]">
                    {activeVoicing.rightHandNotes
                      .map((n) => formatPitchWithOctave(n, accidentalPreference))
                      .join(' · ')}
                  </p>
                </div>
              </div>
            ) : (
              <p className="text-sm text-[#8A9690]">No piano voicing available for this selection.</p>
            )}
          </div>

          <p className="text-[11px] text-[#8A9690]">
            Suggested voicings optimize hand span and voice leading across consecutive chords.
          </p>
        </div>
      </div>

      {/* Interactive 4-Octave Studio Piano Keyboard */}
      <div className="rounded-2xl border border-[#252F28] bg-[#151C17] p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-4 text-xs">
            <span className="font-[var(--font-display)] text-sm font-bold text-[#F4F7F2]">
              Piano Keyboard (C2 – B5)
            </span>
            <div className="flex flex-wrap items-center gap-4 text-xs text-[#8A9690]">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-[#38BDF8] inline-block" />
                Left Hand
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-3 w-3 rounded-sm bg-[#B7F34A] inline-block" />
                Right Hand
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[#F4F7F2]">
                <strong>R</strong> Root
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[#38BDF8]">
                <strong>B</strong> Bass
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-[#252F28] bg-[#101511] p-1 text-xs">
            <button
              type="button"
              onClick={() => setKeyboardLayer('voicing')}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors whitespace-nowrap ${
                keyboardLayer === 'voicing'
                  ? 'bg-[#151C17] text-[#B7F34A]'
                  : 'text-[#8A9690] hover:text-[#F4F7F2]'
              }`}
            >
              Suggested Voicing
            </button>
            <button
              type="button"
              onClick={() => setKeyboardLayer('transcribed')}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors whitespace-nowrap ${
                keyboardLayer === 'transcribed'
                  ? 'bg-[#151C17] text-[#B7F34A]'
                  : 'text-[#8A9690] hover:text-[#F4F7F2]'
              }`}
            >
              Live Transcribed Notes
            </button>
          </div>
        </div>

        {/* Scrollable Keyboard Bed */}
        <div className="studio-scroll overflow-x-auto rounded-xl border border-[#252F28] bg-[#0A0D0B] p-3">
          <div className="relative h-48 min-w-[920px] select-none">
            {/* White Keys */}
            <div className="flex h-full gap-[2px]">
              {WHITE_KEYS.map((key) => {
                const isLH = leftHandSet.has(key.midi);
                const isRH = rightHandSet.has(key.midi);
                const isRoot = (isLH || isRH) && key.pitchClass === rootPitchClass;
                const isBass =
                  (isLH || isRH) &&
                  (key.midi === lowestHighlightedMidi ||
                    (bassPitchClass !== rootPitchClass && key.pitchClass === bassPitchClass));
                const labelInfo = midiToNoteLabel(key.midi, accidentalPreference);

                let keyStyle = 'bg-[#F4F7F2] text-[#151C17] hover:bg-[#e3e9df]';
                if (isRH && isLH) {
                  keyStyle = 'bg-[#B7F34A] text-[#0A0D0B] ring-2 ring-inset ring-[#38BDF8]';
                } else if (isRH) {
                  keyStyle = 'bg-[#B7F34A] text-[#0A0D0B]';
                } else if (isLH) {
                  keyStyle = 'bg-[#38BDF8] text-[#0A0D0B]';
                }

                return (
                  <button
                    key={key.midi}
                    type="button"
                    onClick={() => pianoSynth.playNote(key.midi)}
                    aria-label={`Piano key ${labelInfo.full}`}
                    className={`relative flex-1 rounded-b-lg border border-[#252F28] flex flex-col items-center justify-end pb-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] ${keyStyle}`}
                  >
                    {(isRoot || isBass) && (
                      <span className="mb-1 rounded bg-[#0A0D0B] px-1 py-0.5 font-mono text-[9px] font-bold text-[#F4F7F2]">
                        {isRoot && isBass ? 'R/B' : isRoot ? 'R' : 'B'}
                      </span>
                    )}
                    <span className="font-mono text-[10px] font-semibold">
                      {labelInfo.note === 'C' || isLH || isRH ? labelInfo.full : labelInfo.note}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Black Keys */}
            {ALL_KEYS.filter((k) => k.isBlack).map((key) => {
              const prevWhiteIdx = whiteKeyIndexByMidi.get(key.midi - 1) ?? 0;
              const leftPct = ((prevWhiteIdx + 0.68) / totalWhiteKeys) * 100;
              const widthPct = (0.64 / totalWhiteKeys) * 100;

              const isLH = leftHandSet.has(key.midi);
              const isRH = rightHandSet.has(key.midi);
              const isRoot = (isLH || isRH) && key.pitchClass === rootPitchClass;
              const isBass =
                (isLH || isRH) &&
                (key.midi === lowestHighlightedMidi ||
                  (bassPitchClass !== rootPitchClass && key.pitchClass === bassPitchClass));
              const labelInfo = midiToNoteLabel(key.midi, accidentalPreference);

              let blackStyle = 'bg-[#101511] text-[#8A9690] border-[#252F28] hover:bg-[#1c261f]';
              if (isRH) {
                blackStyle = 'bg-[#B7F34A] text-[#0A0D0B] border-[#0A0D0B]';
              } else if (isLH) {
                blackStyle = 'bg-[#38BDF8] text-[#0A0D0B] border-[#0A0D0B]';
              }

              return (
                <button
                  key={key.midi}
                  type="button"
                  onClick={() => pianoSynth.playNote(key.midi)}
                  aria-label={`Piano key ${labelInfo.full}`}
                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                  className={`absolute top-0 h-[58%] z-10 rounded-b-md border flex flex-col items-center justify-end pb-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] ${blackStyle}`}
                >
                  {(isRoot || isBass) && (
                    <span className="mb-0.5 rounded bg-[#0A0D0B] px-1 font-mono text-[8px] font-bold text-[#F4F7F2]">
                      {isRoot && isBass ? 'R/B' : isRoot ? 'R' : 'B'}
                    </span>
                  )}
                  {(isLH || isRH) && (
                    <span className="font-mono text-[9px] font-bold">{labelInfo.note}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
