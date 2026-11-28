import { useSettings } from "../../lib/useSettings";
import { Card } from "../ui/Card";

const WHITE = ["C", "D", "E", "F", "G", "A", "B"];
const HAS_BLACK_AFTER: Record<string, boolean> = { C: true, D: true, E: false, F: true, G: true, A: true, B: false };
const SHARPS = ["C♯", "D♯", "F♯", "G♯", "A♯"];
const FLATS = ["D♭", "E♭", "G♭", "A♭", "B♭"];

export default function PianoPanel() {
  const { settings } = useSettings();
  const blackKeys = settings.accidentals === "sharps" ? SHARPS : FLATS;

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-white/[.07] px-5 py-4">
        <h2 className="text-sm">Piano voicing</h2>
        <p className="mt-1 text-xs text-mutedfg">Suggested notes for each chord</p>
      </div>
      <div className="p-5">
        <div className="mb-3 flex h-24 overflow-hidden rounded-lg border border-white/10 bg-[#e9e9e5]" role="img" aria-label="Piano keyboard, no chord selected">
          {[3, 4].flatMap((octave) =>
            WHITE.map((note) => (
              <div key={`${note}${octave}`} className="relative flex-1 border-r border-[#b8bdb8] bg-[#f4f4f0] last:border-0">
                {HAS_BLACK_AFTER[note] && <div className="absolute -right-[5px] top-0 z-10 h-[62%] w-[10px] rounded-b-sm bg-[#151916] shadow-md" />}
              </div>
            )),
          )}
        </div>
        <p className="mb-4 text-[11px] text-mutedfg">Black keys: {blackKeys.join(" ")} <span className="opacity-70">(change in Settings)</span></p>
        <div className="rounded-xl bg-white/[.035] p-4">
          <p className="label">Selected chord</p>
          <p className="mt-2 font-mono text-3xl font-medium text-brand">—</p>
          <p className="mt-1 text-xs text-mutedfg">Chords you pick on the timeline will light up here once analysis is available.</p>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          {["Left hand", "Right hand"].map((hand) => (
            <span key={hand} className="rounded-full border border-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider text-mutedfg">{hand}</span>
          ))}
        </div>
      </div>
    </Card>
  );
}
