// A tiny Web Audio piano-ish voice so the keys can be heard. Only ever started by a click or key press.
let ctx: AudioContext | null = null;

function context(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor: typeof AudioContext | undefined =
    typeof window === "undefined" ? undefined : window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  ctx = new Ctor();
  return ctx;
}

const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

/** Play the notes together (or `spread` seconds apart, low to high). Returns false when audio is unavailable. */
export function playNotes(midis: number[], spread = 0): boolean {
  const ac = context();
  if (!ac || midis.length === 0) return false;
  if (ac.state === "suspended") void ac.resume();
  const now = ac.currentTime;
  const level = 0.22 / Math.sqrt(midis.length);
  [...midis].sort((a, b) => a - b).forEach((midi, i) => {
    const t0 = now + i * spread;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(level, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.4);
    gain.connect(ac.destination);
    for (const [mult, amp, type] of [[1, 1, "triangle"], [2, 0.25, "sine"]] as const) {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      g.gain.value = amp;
      osc.type = type;
      osc.frequency.value = hz(midi) * mult;
      osc.connect(g).connect(gain);
      osc.start(t0);
      osc.stop(t0 + 1.5);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
    }
    window.setTimeout(() => gain.disconnect(), (i * spread + 1.6) * 1000);
  });
  return true;
}
