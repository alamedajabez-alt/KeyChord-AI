import { AlertCircle, History as HistoryIcon, Loader2, Music2, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Button, ButtonLink } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { EmptyState } from "../components/ui/EmptyState";
import { PageHeader } from "../components/ui/PageHeader";
import { SongCover } from "../components/ui/SongCover";
import { deleteSong } from "../lib/api";
import { formatBytes, formatTime, titleOf } from "../lib/format";
import { useSongs } from "../lib/useSongs";

export default function History() {
  const { songs, error, loading, reload, setSongs } = useSongs(200);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function remove(id: string) {
    setDeleting(id);
    setDeleteError(null);
    try {
      await deleteSong(id);
      setSongs((prev) => prev?.filter((s) => s.id !== id) ?? prev);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "Couldn't delete that song.");
    } finally {
      setDeleting(null);
      setConfirming(null);
    }
  }

  return (
    <div className="rise">
      <PageHeader title="Your library" description="Every song you've uploaded to KeyChord AI." action={<ButtonLink to="/upload" variant="secondary">Upload a song</ButtonLink>} />
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-white/[.07] px-6 py-4">
          <div className="flex items-center gap-2 text-sm font-bold"><Music2 size={17} className="text-brand" aria-hidden /> Songs</div>
          {songs && <span className="text-xs text-mutedfg">{songs.length} {songs.length === 1 ? "song" : "songs"}</span>}
        </div>

        {deleteError && (
          <p role="alert" className="flex items-center gap-2 border-b border-white/[.07] px-6 py-3 text-sm text-danger">
            <AlertCircle size={16} aria-hidden /> {deleteError}
          </p>
        )}

        {loading ? (
          <p className="flex items-center gap-2 p-6 text-sm text-mutedfg" aria-busy="true"><Loader2 size={16} className="animate-spin" aria-hidden /> Loading your songs…</p>
        ) : error ? (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-4 p-6">
            <p className="flex items-center gap-2 text-sm text-danger"><AlertCircle size={16} aria-hidden /> {error}</p>
            <Button variant="secondary" size="sm" onClick={reload}>Try again</Button>
          </div>
        ) : songs && songs.length > 0 ? (
          <ul className="divide-y divide-white/[.07]">
            {songs.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-4 px-4 py-3 sm:px-6">
                <Link to={`/workspace/${s.id}`} className="flex min-w-0 flex-1 items-center gap-4 rounded-lg hover:text-brand">
                  <SongCover id={s.id} className="h-12 w-12" />
                  <div className="min-w-0">
                    <p className="truncate font-bold" title={s.original_filename}>{titleOf(s.original_filename)}</p>
                    <p className="mt-0.5 text-xs text-mutedfg">
                      {s.audio_format.toUpperCase()} · {formatTime(s.duration)} · {formatBytes(s.size_bytes)} · {new Date(s.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </Link>
                {confirming === s.id ? (
                  <div className="flex items-center gap-2" role="group" aria-label={`Delete ${s.original_filename}?`}>
                    <span className="text-xs text-mutedfg">Delete for good?</span>
                    <Button size="sm" variant="secondary" onClick={() => setConfirming(null)} disabled={deleting === s.id}>Keep</Button>
                    <Button size="sm" className="bg-danger text-bg hover:bg-danger/80" onClick={() => remove(s.id)} disabled={deleting === s.id}>
                      {deleting === s.id ? "Deleting…" : "Delete"}
                    </Button>
                  </div>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => setConfirming(s.id)} aria-label={`Delete ${s.original_filename}`}>
                    <Trash2 size={15} aria-hidden /> Delete
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState
            icon={HistoryIcon}
            title="Your library is waiting"
            description="Songs you upload will appear here so you can jump back into them anytime."
            action={<ButtonLink to="/upload">Upload your first song</ButtonLink>}
          />
        )}
      </Card>
    </div>
  );
}
