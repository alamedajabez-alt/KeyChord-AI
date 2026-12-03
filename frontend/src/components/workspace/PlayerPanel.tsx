import { AlertCircle, AudioWaveform, Loader2, Pause, Play, SkipBack } from "lucide-react";
import { useState } from "react";
import type { Song } from "../../lib/api";
import { cn } from "../../lib/cn";
import { formatBytes, formatTime, titleOf } from "../../lib/format";
import { SPEEDS, type useAudioPlayer } from "../../lib/useAudioPlayer";
import { useWaveform } from "../../lib/useWaveform";
import { ButtonLink } from "../ui/Button";
import { Card } from "../ui/Card";
import { SongCover } from "../ui/SongCover";
import Waveform from "./Waveform";

function Tile({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl bg-white/[.035] p-3">
      <p className="label">{label}</p>
      <p className="mt-1 text-lg font-bold" title={hint}>{value}</p>
    </div>
  );
}

interface Props {
  song: Song | null;
  songError: string | null;
  songLoading: boolean;
  player: ReturnType<typeof useAudioPlayer>; // owned by the workspace: the timeline and piano follow the same clock
  tempo: number | null; // from the analysis, when there is one
}

export default function PlayerPanel({ song, songError, songLoading, player, tempo }: Props) {
  const { peaks } = useWaveform(song?.id, song?.size_bytes);
  const [scrub, setScrub] = useState<number | null>(null);

  const shownTime = scrub ?? player.currentTime;
  const ready = Boolean(song) && !player.error;

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 border-b border-white/[.07] px-5 py-4">
        <AudioWaveform size={16} className="text-brand" aria-hidden />
        <h2 className="text-sm">Now playing</h2>
      </div>

      <div className="p-5">
        {song ? (
          <SongCover id={song.id} className="mb-5 aspect-square w-full" />
        ) : (
          <div className="mb-5 grid aspect-square place-items-center rounded-2xl bg-white/[.035] text-mutedfg" aria-hidden>
            {songLoading ? <Loader2 className="h-8 w-8 animate-spin" /> : <AudioWaveform className="h-10 w-10" strokeWidth={1.25} />}
          </div>
        )}

        {songError ? (
          <div role="alert" className="text-center">
            <p className="flex items-center justify-center gap-2 text-sm font-bold text-danger"><AlertCircle size={16} aria-hidden /> {songError}</p>
            <ButtonLink to="/history" variant="secondary" size="sm" className="mt-4">Go to your library</ButtonLink>
          </div>
        ) : song ? (
          <>
            <p className="truncate text-center text-sm font-bold" title={song.original_filename}>{titleOf(song.original_filename)}</p>
            <p className="mt-1 text-center text-xs text-mutedfg">{song.audio_format.toUpperCase()} · {formatBytes(song.size_bytes)}</p>

            <div className="mt-5">
              <Waveform
                peaks={peaks}
                currentTime={shownTime}
                duration={player.duration}
                disabled={!ready}
                onSeek={player.seek}
                onScrub={setScrub}
              />
              <div className="mt-2 flex justify-between font-mono text-[11px] text-mutedfg" aria-hidden>
                <span>{formatTime(shownTime)}</span>
                <span>{formatTime(player.duration)}</span>
              </div>
            </div>

            <div className="mt-4 flex items-center justify-center gap-5">
              <button
                onClick={() => player.seek(0)}
                disabled={!ready}
                aria-label="Restart"
                className="rounded-full p-2 text-mutedfg transition hover:text-fg disabled:opacity-40"
              >
                <SkipBack size={19} />
              </button>
              <button
                onClick={player.toggle}
                disabled={!ready}
                aria-label={player.playing ? "Pause" : "Play"}
                className="grid h-12 w-12 place-items-center rounded-full bg-brand text-brand-ink transition hover:bg-brand-soft disabled:opacity-40"
              >
                {player.loading && !player.playing ? (
                  <Loader2 size={21} className="animate-spin" />
                ) : player.playing ? (
                  <Pause size={21} fill="currentColor" />
                ) : (
                  <Play size={21} fill="currentColor" />
                )}
              </button>
              <span className="w-9" aria-hidden />
            </div>

            <div className="mt-5 grid grid-cols-4 gap-1.5" role="group" aria-label="Playback speed">
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  onClick={() => player.setSpeed(s)}
                  aria-pressed={player.speed === s}
                  className={cn(
                    "rounded-full border py-1.5 font-mono text-xs transition",
                    player.speed === s ? "border-brand bg-brand text-brand-ink" : "border-white/10 text-mutedfg hover:border-brand/50 hover:text-fg",
                  )}
                >
                  {s}×
                </button>
              ))}
            </div>

            {player.error && (
              <p role="alert" className="mt-4 flex items-start gap-2 text-xs text-danger">
                <AlertCircle size={14} className="mt-0.5 shrink-0" aria-hidden /> {player.error}
              </p>
            )}

            <div className="mt-5 grid grid-cols-2 gap-2">
              <Tile label="Duration" value={formatTime(song.duration)} />
              <Tile label="Format" value={song.audio_format.toUpperCase()} />
              <Tile label="Key" value="—" hint="Not analyzed yet" />
              <Tile label="Tempo" value={tempo ? `${Math.round(tempo)} BPM` : "—"} hint={tempo ? "Estimated from the audio" : "Not analyzed yet"} />
            </div>
            <p className="mt-3 text-center text-[11px] text-mutedfg">{tempo ? "Tempo is estimated. Key detection isn't available yet." : "Key and tempo appear once analysis is available."}</p>
          </>
        ) : (
          <>
            <p className="text-center text-sm font-bold">{songLoading ? "Loading…" : "No song selected"}</p>
            {!songLoading && (
              <>
                <p className="mt-1 text-center text-xs text-mutedfg">Pick a song from your library to play it here.</p>
                <div className="mt-4 flex justify-center"><ButtonLink to="/history" variant="secondary" size="sm">Open library</ButtonLink></div>
              </>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
