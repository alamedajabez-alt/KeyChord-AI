import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  ArrowRight,
  AudioWaveform,
  Clock,
  FileAudio,
  Layers,
  Piano,
  Play,
  SlidersHorizontal,
  Volume2,
} from 'lucide-react';
import { BrandMark } from '../components/BrandMark';
import { pianoSynth } from '../utils/pianoSynth';

interface PreviewChord {
  id: string;
  name: string;
  time: string;
  confidence: string;
  tones: string[];
  voicingName: string;
  leftHand: string[];
  rightHand: string[];
  midis: number[];
}

const PREVIEW_CHORDS: PreviewChord[] = [
  {
    id: 'p1',
    name: 'Dm9',
    time: '0:00 – 0:04',
    confidence: '96%',
    tones: ['D', 'F', 'A', 'C', 'E'],
    voicingName: 'Rootless Type A',
    leftHand: ['D2', 'D3'],
    rightHand: ['F4', 'A4', 'C5', 'E5'],
    midis: [50, 65, 69, 72, 76],
  },
  {
    id: 'p2',
    name: 'G13',
    time: '0:04 – 0:08',
    confidence: '91%',
    tones: ['G', 'B', 'D', 'F', 'E'],
    voicingName: 'Quartal Dominant 13',
    leftHand: ['G2', 'F3'],
    rightHand: ['B3', 'E4', 'A4', 'D5'],
    midis: [43, 53, 59, 64, 69, 74],
  },
  {
    id: 'p3',
    name: 'Cmaj9',
    time: '0:08 – 0:12',
    confidence: '95%',
    tones: ['C', 'E', 'G', 'B', 'D'],
    voicingName: 'Open Major 9th',
    leftHand: ['C2', 'G2'],
    rightHand: ['E4', 'B4', 'D5', 'G5'],
    midis: [48, 55, 64, 71, 74, 79],
  },
  {
    id: 'p4',
    name: 'A7alt',
    time: '0:12 – 0:16',
    confidence: '68%',
    tones: ['A', 'C#', 'G', 'Bb', 'F'],
    voicingName: 'Tritone Shell + b13',
    leftHand: ['A2', 'G3'],
    rightHand: ['C#4', 'F4', 'Bb4', 'E5'],
    midis: [45, 55, 61, 65, 70, 76],
  },
];

const PREVIEW_KEYS = [
  { midi: 48, label: 'C', black: false },
  { midi: 49, label: 'C#', black: true },
  { midi: 50, label: 'D', black: false },
  { midi: 51, label: 'Eb', black: true },
  { midi: 52, label: 'E', black: false },
  { midi: 53, label: 'F', black: false },
  { midi: 54, label: 'F#', black: true },
  { midi: 55, label: 'G', black: false },
  { midi: 56, label: 'Ab', black: true },
  { midi: 57, label: 'A', black: false },
  { midi: 58, label: 'Bb', black: true },
  { midi: 59, label: 'B', black: false },
  { midi: 60, label: 'C', black: false },
  { midi: 61, label: 'C#', black: true },
  { midi: 62, label: 'D', black: false },
  { midi: 63, label: 'Eb', black: true },
  { midi: 64, label: 'E', black: false },
  { midi: 65, label: 'F', black: false },
  { midi: 66, label: 'F#', black: true },
  { midi: 67, label: 'G', black: false },
  { midi: 68, label: 'Ab', black: true },
  { midi: 69, label: 'A', black: false },
  { midi: 70, label: 'Bb', black: true },
  { midi: 71, label: 'B', black: false },
];

const FORMAT_SPECS = [
  { format: 'MP3', detail: 'MPEG Layer III compressed audio', maxLimit: 'Up to 50 MB / 10 min' },
  { format: 'WAV', detail: 'Uncompressed PCM studio masters', maxLimit: 'Up to 50 MB / 10 min' },
  { format: 'M4A', detail: 'AAC / Apple Lossless containers', maxLimit: 'Up to 50 MB / 10 min' },
  { format: 'FLAC', detail: 'Lossless high-resolution audio', maxLimit: 'Up to 50 MB / 10 min' },
];

export function LandingPage() {
  const { user } = useAuth();
  const [activePreviewId, setActivePreviewId] = useState<string>('p1');
  const [heroImgFailed, setHeroImgFailed] = useState(false);

  const activeChord = PREVIEW_CHORDS.find((c) => c.id === activePreviewId) ?? PREVIEW_CHORDS[0];
  const highlightedPitchClasses = new Set(activeChord.midis.map((m) => m % 12));

  const handleSelectPreviewChord = (chord: PreviewChord) => {
    setActivePreviewId(chord.id);
    pianoSynth.playChord(chord.midis);
  };

  return (
    <div className="min-h-screen bg-[#0A0D0B] text-[#F4F7F2]">
      {/* Top Bar Contract: [Wordmark] — [4 clean text links] — [1 primary CTA] */}
      <header className="sticky top-0 z-40 border-b border-[#252F28] bg-[#0A0D0B]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-6 py-4">
          <Link to="/" className="whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] rounded-md">
            <BrandMark />
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#8A9690]">
            <a href="#preview" className="hover:text-[#F4F7F2] transition-colors whitespace-nowrap shrink-0">
              Studio Preview
            </a>
            <a href="#features" className="hover:text-[#F4F7F2] transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#workflow" className="hover:text-[#F4F7F2] transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#formats" className="hover:text-[#F4F7F2] transition-colors whitespace-nowrap shrink-0">
              Formats
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            {!user && (
              <Link
                to="/login"
                className="rounded-lg px-3 py-2 text-sm font-medium text-[#8A9690] transition-colors hover:text-[#F4F7F2] whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A]"
              >
                Sign in
              </Link>
            )}
            <Link
              to="/studio"
              className="inline-flex items-center gap-2 rounded-lg bg-[#B7F34A] px-4 py-2 text-sm font-semibold text-[#0A0D0B] transition-colors hover:bg-[#c8f76e] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A]"
            >
              Get Started
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="mx-auto max-w-[1280px] px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-sm font-medium text-[#B7F34A]">
              AI Music Analysis &amp; Piano Voicing Studio
            </p>
            <h1
              className="font-[var(--font-display)] font-extrabold tracking-tight text-[#F4F7F2] leading-[1.06]"
              style={{ fontSize: 'clamp(2.35rem, 4.2vw, 3.85rem)', textWrap: 'balance' }}
            >
              Turn Any Song Into Playable Chords.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-[#8A9690]">
              Upload an audio recording and inspect its harmonic structure in seconds. KeyChord AI aligns detected chords, individual transcribed notes, and left-hand/right-hand piano voicings directly to an interactive waveform timeline.
            </p>

            <div className="flex flex-wrap items-center gap-5 pt-2">
              <Link
                to="/studio"
                className="inline-flex items-center gap-2.5 rounded-lg bg-[#B7F34A] px-6 py-3 text-sm font-bold text-[#0A0D0B] transition-colors hover:bg-[#c8f76e] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A]"
              >
                <Play className="h-4 w-4 fill-current" />
                Open Music Studio
              </Link>
              <Link
                to="/upload"
                className="inline-flex items-center gap-2 rounded-lg border border-[#252F28] bg-[#151C17] px-5 py-3 text-sm font-semibold text-[#F4F7F2] transition-colors hover:border-[#36453A] whitespace-nowrap shrink-0"
              >
                Upload Audio Track
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-3 text-xs text-[#8A9690] font-mono tabular-nums">
              <span>AI Chord Detection</span>
              <span aria-hidden="true">·</span>
              <span>Synced Waveform Timeline</span>
              <span aria-hidden="true">·</span>
              <span>Interactive Piano Voicings</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative h-full min-h-[280px] overflow-hidden rounded-2xl border border-[#252F28] bg-[#151C17]">
              {!heroImgFailed ? (
                <img
                  src="/src/assets/images/hero_studio_piano_1796912910441.jpg"
                  alt="Dark modern acoustic and synthesizer recording studio with grand piano"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="h-full w-full object-cover aspect-[16/10] lg:aspect-auto"
                />
              ) : (
                <div className="flex h-full min-h-[320px] flex-col items-center justify-center gap-3 bg-[#151C17] p-8 text-center">
                  <Piano className="h-10 w-10 text-[#B7F34A]" />
                  <p className="text-sm font-medium text-[#F4F7F2]">KeyChord AI Studio Environment</p>
                </div>
              )}
              <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0D0B]/90 via-[#0A0D0B]/20 to-transparent" />
              <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[#B7F34A]">Built for Musicians &amp; Pianists</p>
                  <p className="text-sm font-semibold text-[#F4F7F2] mt-0.5">
                    Ear training, transcription, and chord voicing breakdown in one workspace
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Product Interface Preview */}
      <section id="preview" className="border-t border-[#252F28] bg-[#101511]/60 py-16 lg:py-20">
        <div className="mx-auto max-w-[1280px] px-6 space-y-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-semibold tracking-wide text-[#B7F34A]">Interactive Studio Preview</p>
              <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F2]">
                Click any chord block to inspect and hear its piano voicing.
              </h2>
            </div>
            <Link
              to="/studio"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#B7F34A] hover:underline whitespace-nowrap shrink-0"
            >
              Launch Full Studio
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {/* Studio Preview Surface */}
          <div className="rounded-2xl border border-[#252F28] bg-[#151C17] p-5 sm:p-6 space-y-6">
            {/* Preview Header Row */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#252F28] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#252F28] bg-[#101511] text-[#B7F34A]">
                  <AudioWaveform className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#F4F7F2]">Midnight Rhodes in C</p>
                  <p className="text-xs text-[#8A9690] font-mono tabular-nums">
                    WAV · 0:24 · 92 BPM · C Major
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => pianoSynth.playChord(activeChord.midis)}
                className="inline-flex items-center gap-2 rounded-lg border border-[#252F28] bg-[#101511] px-3.5 py-2 text-xs font-semibold text-[#F4F7F2] hover:border-[#B7F34A] hover:text-[#B7F34A] transition-colors whitespace-nowrap shrink-0"
              >
                <Volume2 className="h-3.5 w-3.5 text-[#B7F34A]" />
                Audition {activeChord.name}
              </button>
            </div>

            {/* Interactive Chord Timeline Strip */}
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs text-[#8A9690]">
                <span>Synchronized Chord Timeline</span>
                <span className="font-mono tabular-nums">Active: {activeChord.time}</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {PREVIEW_CHORDS.map((chord) => {
                  const selected = chord.id === activeChord.id;
                  return (
                    <button
                      key={chord.id}
                      type="button"
                      onClick={() => handleSelectPreviewChord(chord)}
                      className={`text-left rounded-xl border p-3.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] ${
                        selected
                          ? 'border-[#B7F34A] bg-[#0A0D0B]'
                          : 'border-[#252F28] bg-[#101511] hover:border-[#36453A]'
                      }`}
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <span className={`font-[var(--font-display)] text-lg font-bold ${selected ? 'text-[#B7F34A]' : 'text-[#F4F7F2]'}`}>
                          {chord.name}
                        </span>
                        <span className="font-mono text-xs tabular-nums text-[#8A9690]">{chord.confidence}</span>
                      </div>
                      <p className="mt-1 font-mono text-xs tabular-nums text-[#8A9690]">{chord.time}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Voicing Breakdown + Compact Piano Keyboard */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-2 border-t border-[#252F28]">
              <div className="lg:col-span-4 space-y-4">
                <div>
                  <p className="text-xs text-[#8A9690]">Suggested Piano Voicing</p>
                  <p className="text-base font-semibold text-[#F4F7F2] mt-0.5">{activeChord.voicingName}</p>
                </div>
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div className="rounded-lg border border-[#252F28] bg-[#101511] p-3">
                    <p className="text-[#8A9690]">Left Hand</p>
                    <p className="mt-1 font-mono font-semibold text-[#F4F7F2]">
                      {activeChord.leftHand.join(' · ')}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[#252F28] bg-[#101511] p-3">
                    <p className="text-[#8A9690]">Right Hand</p>
                    <p className="mt-1 font-mono font-semibold text-[#B7F34A]">
                      {activeChord.rightHand.join(' · ')}
                    </p>
                  </div>
                </div>
                <div className="text-xs text-[#8A9690]">
                  Chord Tones: <span className="font-mono text-[#F4F7F2]">{activeChord.tones.join(' – ')}</span>
                </div>
              </div>

              <div className="lg:col-span-8 overflow-x-auto studio-scroll">
                <div className="flex h-32 min-w-[520px] select-none rounded-xl border border-[#252F28] bg-[#0A0D0B] p-2 gap-1">
                  {PREVIEW_KEYS.filter((k) => !k.black).map((wk) => {
                    const isActive = highlightedPitchClasses.has(wk.midi % 12);
                    return (
                      <button
                        key={wk.midi}
                        type="button"
                        onClick={() => pianoSynth.playNote(wk.midi)}
                        className={`relative flex-1 rounded-b-md border transition-colors flex flex-col justify-end items-center pb-2 text-[11px] font-mono ${
                          isActive
                            ? 'bg-[#B7F34A] border-[#B7F34A] text-[#0A0D0B] font-bold'
                            : 'bg-[#F4F7F2] border-[#252F28] text-[#151C17] hover:bg-[#e5eae2]'
                        }`}
                      >
                        <span>{wk.label}</span>
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-xs text-[#8A9690]">
                  Interactive preview keyboard — click any key to audition pitch or open the full 4-octave studio keyboard.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Showcase (Asymmetric Bento Grid) */}
      <section id="features" className="mx-auto max-w-[1280px] px-6 py-16 lg:py-20 space-y-10">
        <div className="max-w-2xl space-y-2">
          <p className="text-xs font-semibold tracking-wide text-[#B7F34A]">Core Studio Capabilities</p>
          <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F2]">
            Designed like a DAW, built for learning by ear.
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
          <div className="md:col-span-7 rounded-2xl border border-[#252F28] bg-[#151C17] p-6 space-y-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#252F28] bg-[#101511] text-[#B7F34A]">
              <AudioWaveform className="h-5 w-5" />
            </div>
            <h3 className="font-[var(--font-display)] text-xl font-bold text-[#F4F7F2]">
              AI-Powered Chord Detection &amp; Confidence Scoring
            </h3>
            <p className="text-sm leading-relaxed text-[#8A9690]">
              Extracts chord progressions with root notes, slash basses, chord tones, and explicit confidence indicators. Ambiguous or passing harmonies are flagged clearly so you know where to verify by ear.
            </p>
          </div>

          <div className="md:col-span-5 rounded-2xl border border-[#252F28] bg-[#151C17] p-6 space-y-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#252F28] bg-[#101511] text-[#B7F34A]">
              <Clock className="h-5 w-5" />
            </div>
            <h3 className="font-[var(--font-display)] text-xl font-bold text-[#F4F7F2]">
              Sample-Synced Timeline &amp; Slowdown
            </h3>
            <p className="text-sm leading-relaxed text-[#8A9690]">
              Scrub the waveform with click-to-seek and drag-to-seek, zoom into dense progressions, and slow playback down to 0.5x or 0.75x without losing harmonic clarity.
            </p>
          </div>

          <div className="md:col-span-5 rounded-2xl border border-[#252F28] bg-[#151C17] p-6 space-y-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#252F28] bg-[#101511] text-[#B7F34A]">
              <Layers className="h-5 w-5" />
            </div>
            <h3 className="font-[var(--font-display)] text-xl font-bold text-[#F4F7F2]">
              Three Clear Musical Perspectives
            </h3>
            <p className="text-sm leading-relaxed text-[#8A9690]">
              Detected chords, individual transcribed MIDI notes, and suggested left/right-hand piano voicings remain cleanly separated so harmony and performance never blur together.
            </p>
          </div>

          <div className="md:col-span-7 rounded-2xl border border-[#252F28] bg-[#151C17] p-6 space-y-4">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#252F28] bg-[#101511] text-[#B7F34A]">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <h3 className="font-[var(--font-display)] text-xl font-bold text-[#F4F7F2]">
              Interactive Piano Keyboard &amp; Enharmonic Control
            </h3>
            <p className="text-sm leading-relaxed text-[#8A9690]">
              Visualize root notes, bass notes, and left-hand vs. right-hand splits across a studio piano roll, and switch between sharps and flats globally to match your sheet music.
            </p>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="workflow" className="border-t border-[#252F28] bg-[#101511]/50 py-16 lg:py-20">
        <div className="mx-auto max-w-[1280px] px-6 space-y-10">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold tracking-wide text-[#B7F34A]">Studio Workflow</p>
            <h2 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F2]">
              From raw recording to playable voicings in four steps.
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {[
              {
                num: '01.',
                title: 'Upload Audio',
                body: 'Drop an MP3, WAV, M4A, or FLAC track up to 50 MB and 10 minutes long.',
              },
              {
                num: '02.',
                title: 'AI Harmonic Analysis',
                body: 'Track queued and running analysis stages as tempo, chords, and notes are extracted.',
              },
              {
                num: '03.',
                title: 'Sync Interactive Timeline',
                body: 'Jump to any chord block, adjust zoom, and follow the active chord in real time.',
              },
              {
                num: '04.',
                title: 'Practice Piano Voicings',
                body: 'Study left-hand and right-hand key splits, transcribed MIDI pitches, and chord tones.',
              },
            ].map((step) => (
              <div key={step.num} className="rounded-2xl border border-[#252F28] bg-[#151C17] p-6 space-y-3">
                <p className="font-mono text-sm font-semibold text-[#B7F34A]">{step.num}</p>
                <h3 className="font-[var(--font-display)] text-lg font-bold text-[#F4F7F2]">{step.title}</h3>
                <p className="text-sm leading-relaxed text-[#8A9690]">{step.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Supported Audio Formats */}
      <section id="formats" className="mx-auto max-w-[1280px] px-6 py-16 lg:py-20">
        <div className="rounded-2xl border border-[#252F28] bg-[#151C17] p-6 sm:p-8 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h2 className="font-[var(--font-display)] text-xl sm:text-2xl font-bold text-[#F4F7F2]">
                Supported Audio Formats
              </h2>
              <p className="text-sm text-[#8A9690]">
                Studio-ready audio ingestion with strict duration and file-size validation.
              </p>
            </div>
            <Link
              to="/upload"
              className="inline-flex items-center gap-2 rounded-lg bg-[#B7F34A] px-5 py-2.5 text-sm font-semibold text-[#0A0D0B] hover:bg-[#c8f76e] transition-colors whitespace-nowrap shrink-0"
            >
              <FileAudio className="h-4 w-4" />
              Upload a Track
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {FORMAT_SPECS.map((item) => (
              <div key={item.format} className="rounded-xl border border-[#252F28] bg-[#101511] p-4 space-y-1.5">
                <p className="font-mono text-base font-bold text-[#B7F34A]">{item.format}</p>
                <p className="text-sm font-medium text-[#F4F7F2]">{item.detail}</p>
                <p className="font-mono text-xs tabular-nums text-[#8A9690]">{item.maxLimit}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-[#252F28] bg-[#0A0D0B] py-8">
        <div className="mx-auto flex max-w-[1280px] flex-col sm:flex-row items-start sm:items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-4">
            <BrandMark />
            <span className="text-xs text-[#8A9690]">AI Music Analysis &amp; Chord Visualization</span>
          </div>
          <div className="flex items-center gap-8">
            <span className="text-xs text-[#8A9690]">Jabez Alameda@2026</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
