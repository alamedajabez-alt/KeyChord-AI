import { AudioWaveform, Clock3 } from "lucide-react";
import { ButtonLink } from "../ui/Button";
import { Card } from "../ui/Card";
import { EmptyState } from "../ui/EmptyState";

export default function TimelinePanel({ songId }: { songId?: string }) {
  return (
    <Card className="flex min-h-[440px] flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-white/[.07] px-5 py-4">
        <div className="flex items-center gap-2">
          <AudioWaveform size={17} className="text-brand" aria-hidden />
          <h2 className="text-sm">Chord timeline</h2>
        </div>
        <span className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-mutedfg">
          <Clock3 size={13} aria-hidden /> Timestamped
        </span>
      </div>
      <div className="flex flex-1 flex-col justify-center">
        <EmptyState
          className="items-center text-center"
          icon={AudioWaveform}
          title={songId ? "Chord analysis isn't available yet" : "Start with a song"}
          description={
            songId
              ? "Playback and seeking work now. Detected chords will appear here, in time with the music, once analysis ships."
              : "Pick a song from your library, or upload a new one, to open it in the studio."
          }
          action={!songId && <ButtonLink to="/upload">Upload a song</ButtonLink>}
        />
      </div>
    </Card>
  );
}
