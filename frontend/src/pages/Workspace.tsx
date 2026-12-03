import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import PianoPanel from "../components/workspace/PianoPanel";
import PlayerPanel from "../components/workspace/PlayerPanel";
import TimelinePanel from "../components/workspace/TimelinePanel";
import { audioUrl, type Chord } from "../lib/api";
import { resolveSelection } from "../lib/followPlayback";
import { useAnalysis } from "../lib/useAnalysis";
import { useAudioPlayer } from "../lib/useAudioPlayer";
import { useSong } from "../lib/useSong";

// Mobile: vertical stack (player → timeline → piano). lg+: player on the left, timeline over piano on the right.
export default function Workspace() {
  const { songId } = useParams();
  const { song, error: songError, loading: songLoading } = useSong(songId);
  const player = useAudioPlayer(song ? audioUrl(song.id) : null, song?.duration ?? 0);
  const analysis = useAnalysis(songId);
  const [pickedId, setPickedId] = useState<string | null>(null);

  const { chords, notes } = analysis;
  const { picked, current } = useMemo(() => resolveSelection(chords, pickedId, player.currentTime), [chords, pickedId, player.currentTime]);

  useEffect(() => setPickedId(null), [songId, analysis.analysis?.id]); // a new song / analysis starts by following playback
  // a pick that no longer holds (playback moved past it, or the user scrubbed away) is forgotten, so it cannot come back by surprise
  useEffect(() => {
    if (pickedId !== null && picked === null) setPickedId(null);
  }, [pickedId, picked]);

  const { seek } = player;
  const select = useCallback((c: Chord) => {
    setPickedId(c.id);
    seek(c.start_time); // click-to-seek: the picked chord is also where playback jumps
  }, [seek]);
  const follow = useCallback(() => setPickedId(null), []);

  return (
    <div className="grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start">
      <div className="lg:row-span-2">
        <PlayerPanel song={song} songError={songError} songLoading={songLoading} player={player} tempo={analysis.analysis?.tempo ?? null} />
      </div>
      <TimelinePanel songId={songId} analysis={analysis} player={player} activeId={current?.id ?? null} pinnedId={picked?.id ?? null} onSelect={select} />
      <PianoPanel chord={current} pinned={picked !== null} onFollow={follow} notes={notes} analysisDone={analysis.phase === "completed"} />
    </div>
  );
}
