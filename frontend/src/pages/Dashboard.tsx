import { ArrowUpRight, AudioWaveform, Music2, Sparkles, Upload, WandSparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { Card } from "../components/ui/Card";
import { SongCover } from "../components/ui/SongCover";
import { formatTime, titleOf } from "../lib/format";
import { useSongs } from "../lib/useSongs";

const STEPS = [
  { n: "01", title: "Add your audio", body: "Drop in an MP3, WAV, M4A or FLAC file.", live: true },
  { n: "02", title: "Play it back your way", body: "Seek on the waveform and slow it down to 0.5× without changing the pitch.", live: true },
  { n: "03", title: "See the chords", body: "Key detection, a chord timeline and piano voicings are the next things to land.", live: false },
];

function Soon() {
  return <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-mutedfg">Coming next</span>;
}

export default function Dashboard() {
  const { songs, error, loading } = useSongs(6);

  return (
    <div className="space-y-8 rise">
      <section className="relative overflow-hidden rounded-[26px] border border-brand/15 bg-surface p-7 md:p-11">
        <div className="relative z-10 max-w-2xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-brand/25 bg-brand/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.18em] text-brand">
            <Sparkles size={13} aria-hidden /> Your music companion
          </div>
          <h1 className="max-w-xl text-4xl leading-[1.05] md:text-6xl">Learn songs by ear, <span className="text-brand">faster.</span></h1>
          <p className="mt-5 max-w-lg text-sm leading-7 text-mutedfg md:text-base">
            Upload a track, jump around on the waveform and slow it down. Chord detection is the next thing we're building.
          </p>
          <Link to="/upload" className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-brand px-6 text-sm font-bold text-brand-ink transition hover:bg-brand-soft">
            <Upload size={17} aria-hidden /> Upload a song <ArrowUpRight size={16} aria-hidden />
          </Link>
        </div>
        <div className="pointer-events-none absolute -bottom-14 right-0 hidden rotate-[-9deg] text-brand opacity-20 md:block" aria-hidden>
          <AudioWaveform size={290} strokeWidth={0.65} />
        </div>
      </section>

      <section aria-labelledby="recent-title">
        <div className="mb-4 flex items-end justify-between">
          <h2 id="recent-title" className="text-2xl md:text-3xl">Recently added</h2>
          <Link to="/history" className="text-sm font-semibold text-brand hover:underline">Your library</Link>
        </div>
        {loading ? (
          <p className="text-sm text-mutedfg" aria-busy="true">Loading your songs…</p>
        ) : error ? (
          <Card className="p-5 text-sm text-mutedfg">Couldn't load your songs: {error}</Card>
        ) : songs && songs.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {songs.map((s) => (
              <li key={s.id}>
                <Link to={`/workspace/${s.id}`} className="card flex items-center gap-4 p-3 transition hover:border-brand/40 hover:bg-white/[.03]">
                  <SongCover id={s.id} className="h-16 w-16" />
                  <div className="min-w-0">
                    <p className="truncate font-bold" title={s.original_filename}>{titleOf(s.original_filename)}</p>
                    <p className="mt-1 text-xs text-mutedfg">{s.audio_format.toUpperCase()} · {formatTime(s.duration)}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Card className="flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="flex items-center gap-4">
              <div className="grid h-12 w-12 place-items-center rounded-xl bg-brand/10 text-brand"><Music2 size={22} aria-hidden /></div>
              <div>
                <p className="font-bold">No songs yet</p>
                <p className="text-sm text-mutedfg">Upload one and it will show up here.</p>
              </div>
            </div>
            <Link to="/upload" className="text-sm font-bold text-brand hover:underline">Upload your first song</Link>
          </Card>
        )}
      </section>

      <section aria-labelledby="how-title">
        <p className="label !text-brand">How it works</p>
        <h2 id="how-title" className="mb-4 mt-2 text-2xl md:text-3xl">Three steps, two of them live today</h2>
        <div className="grid gap-3 md:grid-cols-3">
          {STEPS.map((s) => (
            <Card key={s.n} className="p-5">
              <div className="flex items-center justify-between">
                <span className="font-grotesk text-3xl font-bold text-brand/70">{s.n}</span>
                {!s.live && <Soon />}
              </div>
              <h3 className="mt-5 text-lg">{s.title}</h3>
              <p className="mt-2 text-sm leading-6 text-mutedfg">{s.body}</p>
            </Card>
          ))}
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-mutedfg"><WandSparkles size={14} aria-hidden /> Chord detection is an estimate, not a perfect transcription.</p>
      </section>
    </div>
  );
}
