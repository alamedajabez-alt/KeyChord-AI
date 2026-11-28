import { ArrowRight, AudioLines, Gauge, ListMusic, Piano, UploadCloud } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Link } from "react-router-dom";
import Hero from "../components/landing/Hero";
import { cn } from "../lib/cn";

const FOCUS = "focus-visible:ring-kc-lime focus-visible:ring-offset-kc-bg";

// "Live" = works today. "Coming next" = on the roadmap (chord analysis lands after upload + playback).
type Status = "Live" | "Coming next";

function StatusPill({ status }: { status: Status }) {
  return (
    <span className={cn("rounded-full px-3 py-1 text-xs font-medium", status === "Live" ? "bg-kc-lime text-kc-bg" : "border border-kc-line text-kc-dim")}>
      {status}
    </span>
  );
}

function Feature({ icon: Icon, status, title, body, className, children }: {
  icon: LucideIcon; status: Status; title: string; body: string; className?: string; children?: React.ReactNode;
}) {
  return (
    <article className={cn("flex flex-col gap-4 rounded-[18px] border border-kc-line bg-kc-surface p-6 md:p-8", className)}>
      <div className="flex items-center justify-between">
        <span className="grid h-11 w-11 place-items-center rounded-[12px] bg-kc-raised text-kc-lime"><Icon className="h-5 w-5" aria-hidden /></span>
        <StatusPill status={status} />
      </div>
      <h3 className="font-grotesk text-2xl font-bold [font-stretch:100%] md:text-3xl">{title}</h3>
      <p className="max-w-md text-kc-dim">{body}</p>
      {children && <div className="mt-auto pt-2">{children}</div>}
    </article>
  );
}

const STEPS = [
  { n: "01", icon: UploadCloud, title: "Upload", body: "Drop in an MP3, WAV, M4A or FLAC, up to 50 MB and 10 minutes." },
  { n: "02", icon: ListMusic, title: "Analyze", body: "KeyChord estimates the key and timestamps each chord change." },
  { n: "03", icon: Piano, title: "Play", body: "Click the timeline to seek, then follow the voicings on the keys." },
];

export default function Landing() {
  return (
    <div className="bg-kc-bg font-dmsans text-kc-text">
      <Hero />

      <section aria-label="Supported formats" className="border-y border-kc-line px-6 py-6 md:px-[4.5vw]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
          <span className="text-sm text-kc-dim">Works with</span>
          {["MP3", "WAV", "M4A", "FLAC"].map((f) => (
            <span key={f} className="rounded-full border border-kc-line px-4 py-1 font-dmmono text-sm">{f}</span>
          ))}
          <span className="text-sm text-kc-dim md:ml-auto">Up to 50 MB and 10 minutes per song</span>
        </div>
      </section>

      <section className="px-6 py-24 md:px-[4.5vw] md:py-32">
        <h2 className="mb-12 max-w-3xl font-grotesk text-4xl font-bold leading-[1.02] [font-stretch:100%] md:text-6xl">
          Everything you need to learn a song by ear.
        </h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Feature className="md:col-span-2" icon={AudioLines} status="Live" title="Play it back your way"
            body="Click or drag the waveform to jump anywhere. Slow a tricky passage down and the pitch stays where it was.">
            <div className="flex flex-wrap gap-2" aria-label="Available playback speeds">
              {["0.5×", "0.75×", "1×", "1.25×"].map((s) => (
                <span key={s} className={cn("rounded-full border px-4 py-1.5 font-dmmono text-sm", s === "1×" ? "border-kc-lime bg-kc-lime text-kc-bg" : "border-kc-line text-kc-dim")}>{s}</span>
              ))}
            </div>
          </Feature>
          <Feature icon={ListMusic} status="Coming next" title="Timestamped chords"
            body="Every chord change on a timeline you can click to jump straight to that moment." />
          <Feature icon={Piano} status="Coming next" title="Piano voicings"
            body="Suggested left- and right-hand voicings on a keyboard, always labelled as suggestions." />
          <Feature className="md:col-span-2" icon={Gauge} status="Coming next" title="Key and transpose"
            body="Detect the key with alternatives, then transpose to suit your singer without touching the original analysis." />
        </div>
      </section>

      <section className="border-t border-kc-line px-6 py-24 md:px-[4.5vw] md:py-32">
        <h2 className="mb-12 font-grotesk text-4xl font-bold leading-[1.02] [font-stretch:100%] md:text-6xl">From file to keys in three steps.</h2>
        <ol className="grid gap-4 md:grid-cols-3">
          {STEPS.map(({ n, icon: Icon, title, body }) => (
            <li key={n} className="rounded-[18px] border border-kc-line p-6 md:p-8">
              <div className="mb-10 flex items-center justify-between">
                <span className="font-dmmono text-5xl font-medium text-kc-raised">{n}</span>
                <Icon className="h-6 w-6 text-kc-lime" aria-hidden />
              </div>
              <h3 className="mb-2 font-grotesk text-2xl font-bold [font-stretch:100%]">{title}</h3>
              <p className="text-kc-dim">{body}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="border-t border-kc-line px-6 py-24 md:px-[4.5vw] md:py-32">
        <div className="flex flex-col items-start justify-between gap-10 md:flex-row md:items-end">
          <h2 className="font-grotesk text-[clamp(2.75rem,7vw,6.5rem)] font-bold leading-[0.95] [font-stretch:100%]">
            Start with <span className="text-kc-lime">one song.</span>
          </h2>
          <Link to="/upload" className={cn("inline-flex h-16 shrink-0 items-center gap-2 rounded-full bg-kc-lime px-10 text-lg font-bold text-kc-bg transition-colors hover:bg-kc-text", FOCUS)}>
            Upload a song <ArrowRight className="h-5 w-5" aria-hidden />
          </Link>
        </div>
      </section>
    </div>
  );
}
