import { AudioWaveform } from "lucide-react";
import { cn } from "../../lib/cn";

/** Generated cover (there is no artwork to show). The hue comes from the song id, so it is stable per song. */
export function SongCover({ id, className }: { id: string; className?: string }) {
  const hue = (parseInt(id.slice(0, 6), 16) % 60) + 120; // greens/teals only, so every cover stays on brand
  return (
    <div
      className={cn("grid shrink-0 place-items-center rounded-xl text-white/90", className)}
      style={{ backgroundColor: `hsl(${hue} 38% 20%)` }}
      aria-hidden
    >
      <AudioWaveform className="h-1/2 w-1/2" strokeWidth={1.5} />
    </div>
  );
}
