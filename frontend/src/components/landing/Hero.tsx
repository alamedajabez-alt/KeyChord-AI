import { ArrowRight, Eraser, Pause, Play, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { cn } from "../../lib/cn";
import { playNote } from "./synth";
import { detectChord, isBlackKey, noteName } from "./chordTheory";

const FOCUS = "focus-visible:ring-kc-lime focus-visible:ring-offset-kc-bg";
const STEP_MS = 2600;
const LOW = 48; // C3
const HIGH = 71; // B4
const ALL = Array.from({ length: HIGH - LOW + 1 }, (_, i) => LOW + i);
const WHITES = ALL.filter((m) => !isBlackKey(m));
const BLACKS = ALL.filter(isBlackKey);
const W = 100 / WHITES.length;

// A made-up example to show what the product's timeline and keyboard will look like. Not analysis output.
const EXAMPLE = [
  { name: "Cmaj7", time: "0:00", midis: [48, 55, 64, 67, 71] },
  { name: "Am7", time: "0:06", midis: [57, 60, 64, 67] },
  { name: "Fmaj7", time: "0:12", midis: [53, 57, 60, 64] },
  { name: "G7", time: "0:18", midis: [55, 59, 62, 65] },
];

const prefersReducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export default function Hero() {
  const [step, setStep] = useState(0);
  const [epoch, setEpoch] = useState(0); // bumps to restart the interval and the fill animation together
  const [paused, setPaused] = useState(prefersReducedMotion);
  const [mode, setMode] = useState<"demo" | "user">("demo");
  const [user, setUser] = useState<number[]>([]);

  useEffect(() => {
    if (mode !== "demo" || paused) return;
    const id = window.setInterval(() => setStep((s) => (s + 1) % EXAMPLE.length), STEP_MS);
    return () => window.clearInterval(id);
  }, [mode, paused, epoch]);

  const demo = mode === "demo";
  const pressed = demo ? EXAMPLE[step].midis : user;
  const detected = demo ? EXAMPLE[step].name : detectChord(user);
  const readout = detected ?? (user.length === 0 ? "Play a chord" : user.length < 3 ? "Keep going…" : "Unnamed shape");
  const notes = [...pressed].sort((a, b) => a - b).map(noteName);

  function pressKey(m: number) {
    playNote(m);
    setMode("user");
    setUser((prev) => (demo ? [m] : prev.includes(m) ? prev.filter((x) => x !== m) : [...prev, m]));
  }
  function jumpTo(i: number) {
    setMode("demo");
    setStep(i);
    setEpoch((e) => e + 1);
  }
  function replay() {
    setPaused(false);
    jumpTo(0);
  }

  return (
    <section className="relative overflow-hidden px-6 pb-20 pt-32 md:px-[4.5vw] md:pt-40">
      <span aria-hidden className="pointer-events-none absolute -right-[2vw] top-16 select-none font-dmmono text-[24vw] font-medium leading-none text-kc-surface">
        {detected ?? "♪"}
      </span>

      <div className="relative z-10 max-w-5xl">
        <p className="mb-7 inline-flex items-center gap-2 rounded-full border border-kc-line bg-kc-surface px-4 py-1.5 text-sm text-kc-dim">
          <span className="h-2 w-2 rounded-full bg-kc-lime" aria-hidden /> Chord timelines for keyboardists
        </p>
        <h1 className="font-grotesk text-[clamp(3rem,8.4vw,8rem)] font-bold leading-[0.92] tracking-tight [font-stretch:100%]">
          Hear the song.<br />See the chords.<br /><span className="text-kc-lime">Play them.</span>
        </h1>
        <p className="mt-8 max-w-xl text-lg text-kc-dim md:text-xl">
          Upload a track, slow it down, and follow along. Built for worship teams and working keyboardists who learn by ear.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <Link to="/upload" className={cn("inline-flex h-14 items-center gap-2 rounded-full bg-kc-lime px-8 text-base font-bold text-kc-bg transition-colors hover:bg-kc-text", FOCUS)}>
            Upload a song <ArrowRight className="h-5 w-5" aria-hidden />
          </Link>
          <Link to="/dashboard" className={cn("inline-flex h-14 items-center rounded-full border border-kc-line px-8 text-base font-medium text-kc-text transition-colors hover:border-kc-lime hover:text-kc-lime", FOCUS)}>
            Open dashboard
          </Link>
        </div>
      </div>

      {/* Interactive demo */}
      <div className="relative z-10 mt-16 rounded-[18px] border border-kc-line bg-kc-surface p-4 shadow-2xl shadow-black/40 sm:p-6 md:mt-20">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-kc-dim">
            <span className="font-medium text-kc-text">Try it.</span> Click keys to build a chord. Example below: I–vi–IV–V in C.
          </p>
          <div className="flex gap-2">
            {demo ? (
              <button onClick={() => { setPaused((p) => !p); setEpoch((e) => e + 1); }} aria-label={paused ? "Play the example" : "Pause the example"}
                className={cn("inline-flex h-10 items-center gap-2 rounded-full border border-kc-line px-4 text-sm text-kc-text hover:border-kc-lime", FOCUS)}>
                {paused ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}{paused ? "Play" : "Pause"}
              </button>
            ) : (
              <>
                <button onClick={() => setUser([])} disabled={user.length === 0}
                  className={cn("inline-flex h-10 items-center gap-2 rounded-full border border-kc-line px-4 text-sm text-kc-text hover:border-kc-lime disabled:opacity-40", FOCUS)}>
                  <Eraser className="h-4 w-4" aria-hidden /> Clear
                </button>
                <button onClick={replay} className={cn("inline-flex h-10 items-center gap-2 rounded-full border border-kc-line px-4 text-sm text-kc-text hover:border-kc-lime", FOCUS)}>
                  <RotateCcw className="h-4 w-4" aria-hidden /> Replay example
                </button>
              </>
            )}
          </div>
        </div>

        {/* mock chord timeline */}
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Example chord timeline">
          {EXAMPLE.map((c, i) => {
            const active = demo && i === step;
            return (
              <li key={c.name}>
                <button onClick={() => jumpTo(i)} aria-current={active} aria-label={`${c.name} at ${c.time}`}
                  className={cn("relative flex w-full flex-col items-start overflow-hidden rounded-[12px] border px-4 py-3 text-left transition-colors", FOCUS,
                    active ? "border-kc-lime bg-kc-raised" : "border-kc-line bg-kc-bg hover:border-kc-dim")}>
                  <span className={cn("font-dmmono text-2xl font-medium", active ? "text-kc-lime" : "text-kc-text")}>{c.name}</span>
                  <span className="font-dmmono text-xs text-kc-dim">{c.time}</span>
                  {active && (
                    <span key={`${epoch}-${step}`} aria-hidden className={cn("absolute inset-x-0 bottom-0 h-1 bg-kc-lime", !paused && "kc-fill")}
                      style={{ ["--kc-step" as string]: `${STEP_MS}ms` }} />
                  )}
                </button>
              </li>
            );
          })}
        </ol>

        <div className="mt-5 flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
          <p className="font-dmmono text-[clamp(2rem,5vw,3.5rem)] font-medium leading-none text-kc-lime" aria-live={demo ? "off" : "polite"}>{readout}</p>
          <p className="font-dmmono text-sm text-kc-dim">{notes.length ? notes.join("  ·  ") : "No notes selected"}</p>
        </div>

        <div className="mt-4 overflow-x-auto pb-1">
          <div role="group" aria-label="Piano keyboard, C3 to B4" className="relative flex h-44 min-w-[560px] overflow-hidden rounded-[12px] border border-kc-line bg-kc-text sm:h-56">
            {WHITES.map((m) => {
              const on = pressed.includes(m);
              return (
                <button key={m} onClick={() => pressKey(m)} aria-pressed={on} aria-label={noteName(m)}
                  className={cn("flex flex-1 items-end justify-center border-r border-kc-bg/20 pb-2 font-dmmono text-[11px] transition-colors last:border-r-0 focus-visible:z-20", FOCUS,
                    on ? "bg-kc-lime text-kc-bg" : "text-kc-bg/50 hover:bg-white")}>
                  {m % 12 === 0 ? noteName(m) : ""}
                </button>
              );
            })}
            {BLACKS.map((m) => {
              const on = pressed.includes(m);
              const left = (WHITES.indexOf(m - 1) + 1) * W - W * 0.3;
              return (
                <button key={m} onClick={() => pressKey(m)} aria-pressed={on} aria-label={noteName(m)}
                  className={cn("absolute top-0 z-10 h-[62%] rounded-b-[6px] border border-kc-bg transition-colors", FOCUS, on ? "bg-kc-lime" : "bg-[#08090A] hover:bg-kc-raised")}
                  style={{ left: `${left}%`, width: `${W * 0.6}%` }} />
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
