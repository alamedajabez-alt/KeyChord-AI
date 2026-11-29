import { ArrowUpRight, AudioWaveform, Music2, Sparkles, Upload, WandSparkles, Play, Clock3, Library, Piano } from "lucide-react";
import { Link } from "react-router-dom";
import { Card } from "../components/ui/Card";
import { SongCover } from "../components/ui/SongCover";
import { formatTime, titleOf } from "../lib/format";
import { useSongs } from "../lib/useSongs";

const STEPS = [
  { n: "01", title: "Import a track", body: "Bring in an MP3, WAV, M4A or FLAC.", icon: Upload, state: "Ready" },
  { n: "02", title: "Listen & explore", body: "Find the moment, slow it down, and hear every detail.", icon: Play, state: "Ready" },
  { n: "03", title: "Learn the harmony", body: "Chord recognition and piano guides are on the roadmap.", icon: Piano, state: "Coming soon" },
];

export default function Dashboard() {
  const { songs, error, loading } = useSongs(6);
  const songCount = songs?.length ?? 0;

  return (
    <div className="space-y-8 rise">
      <section className="dashboard-hero relative overflow-hidden rounded-[28px] p-7 sm:p-9 lg:p-12">
        <div className="hero-orb hero-orb-one" />
        <div className="hero-orb hero-orb-two" />
        <div className="relative z-10 max-w-2xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/10 bg-black/20 px-3 py-1.5 text-[11px] font-semibold tracking-wide text-white/80 backdrop-blur">
            <Sparkles size={14} className="text-brand" /> YOUR PERSONAL MUSIC WORKSPACE
          </div>
          <h1 className="max-w-xl text-4xl font-semibold leading-[1.02] tracking-[-.04em] sm:text-5xl lg:text-6xl">Hear the song.<br /><span className="hero-highlight">Understand it.</span></h1>
          <p className="mt-5 max-w-lg text-sm leading-7 text-white/65 sm:text-base">Explore songs at your own pace. Upload a track, find the tricky parts, and practice with playback tools built for musicians.</p>
          <Link to="/upload" className="mt-7 inline-flex h-12 items-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-brand-ink shadow-[0_8px_30px_rgba(30,215,96,.15)] transition hover:-translate-y-0.5 hover:bg-brand-soft">
            <Upload size={17} /> Start with a song <ArrowUpRight size={16} />
          </Link>
        </div>
        <div className="hero-visual pointer-events-none absolute right-[-1.5rem] top-1/2 hidden -translate-y-1/2 lg:block" aria-hidden>
          <div className="hero-ring ring-a" /><div className="hero-ring ring-b" /><div className="hero-ring ring-c" />
          <AudioWaveform className="absolute left-1/2 top-1/2 h-40 w-40 -translate-x-1/2 -translate-y-1/2 text-brand" strokeWidth={1.1} />
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3" aria-label="Workspace overview">
        <Card className="stat-card p-5"><div className="flex items-center justify-between"><span className="label">Your library</span><Library size={17} className="text-brand" /></div><div className="mt-3 text-3xl font-semibold tracking-tight">{loading ? "—" : songCount}</div><p className="mt-1 text-xs text-mutedfg">{songCount === 1 ? "track saved" : "tracks saved"}</p></Card>
        <Card className="stat-card p-5"><div className="flex items-center justify-between"><span className="label">Playback tools</span><AudioWaveform size={17} className="text-brand" /></div><div className="mt-3 text-3xl font-semibold tracking-tight">4 speeds</div><p className="mt-1 text-xs text-mutedfg">Slow down without pitch shift</p></Card>
        <Card className="stat-card p-5"><div className="flex items-center justify-between"><span className="label">Next up</span><Sparkles size={17} className="text-brand" /></div><div className="mt-3 text-3xl font-semibold tracking-tight">Chord AI</div><p className="mt-1 text-xs text-mutedfg">Harmony detection in development</p></Card>
      </section>


      <section aria-labelledby="recent-title">
        <div className="mb-4 flex items-end justify-between gap-3">
          <div><p className="label mb-1">Keep practicing</p><h2 id="recent-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">Recently added</h2></div>
          <Link to="/history" className="inline-flex items-center gap-1 text-sm font-semibold text-brand hover:text-brand-soft">View library <ArrowUpRight size={15} /></Link>
        </div>
        {loading ? <p className="text-sm text-mutedfg">Loading your tracks…</p> : error ? <Card className="p-5 text-sm text-mutedfg">Couldn't load your tracks: {error}</Card> : songs && songs.length > 0 ? (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {songs.map((s) => <li key={s.id}><Link to={`/workspace/${s.id}`} className="track-card group flex items-center gap-3 rounded-2xl border border-line p-3 transition hover:border-brand/40 hover:bg-white/[.035]">
              <SongCover id={s.id} className="h-[60px] w-[60px] rounded-xl" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold" title={s.original_filename}>{titleOf(s.original_filename)}</p><p className="mt-1 flex items-center gap-2 text-xs text-mutedfg"><span>{s.audio_format.toUpperCase()}</span><span>·</span><Clock3 size={12}/>{formatTime(s.duration)}</p></div>
              <span className="grid h-9 w-9 place-items-center rounded-full bg-white/[.04] text-mutedfg transition group-hover:bg-brand group-hover:text-brand-ink"><Play size={14} fill="currentColor" /></span>
            </Link></li>)}
          </ul>
        ) : <Card className="empty-library flex flex-wrap items-center justify-between gap-4 p-6"><div className="flex items-center gap-4"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand/10 text-brand"><Music2 size={22}/></div><div><p className="font-semibold">Your library is a blank canvas</p><p className="mt-1 text-sm text-mutedfg">Add a song to start exploring its sound.</p></div></div><Link to="/upload" className="text-sm font-bold text-brand hover:underline">Upload your first track</Link></Card>}
      </section>

      <section aria-labelledby="how-title">
        <div className="mb-4"><p className="label mb-1">Your workflow</p><h2 id="how-title" className="text-2xl font-semibold tracking-tight sm:text-3xl">From audio to practice</h2></div>
        <div className="grid gap-3 md:grid-cols-3">
          {STEPS.map(({ n, title, body, icon: Icon, state }) => <Card key={n} className="workflow-card p-5"><div className="flex items-center justify-between"><span className="step-number">{n}</span><span className={`workflow-status ${state === "Ready" ? "is-live" : ""}`}>{state}</span></div><div className="mt-5 grid h-10 w-10 place-items-center rounded-xl bg-white/[.04] text-brand"><Icon size={18}/></div><h3 className="mt-4 text-base font-semibold">{title}</h3><p className="mt-2 text-sm leading-6 text-mutedfg">{body}</p></Card>)}
        </div>
        <p className="mt-4 flex items-center gap-2 text-xs text-mutedfg"><WandSparkles size={14} className="text-brand" /> AI music analysis is an estimate—use your ear as the final guide.</p>
      </section>
    </div>
  );
}
