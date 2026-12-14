import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  AudioWaveform,
  Music2,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { deleteSongById, fetchSongs } from '../services/api';
import type { AnalysisStatus, SongSummary } from '../types/music';
import { formatDuration, formatFileSize, formatStatus, formatUploadDate } from '../utils/musicTheory';

export function LibraryPage() {
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | AnalysisStatus>('all');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSongs();
      setSongs(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load song library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLibrary();
  }, [loadLibrary]);

  const handleDelete = async (id: string) => {
    setDeletingId(id);
    try {
      await deleteSongById(id);
      setSongs((prev) => prev.filter((s) => s.id !== id));
      setConfirmDeleteId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete song.');
    } finally {
      setDeletingId(null);
    }
  };

  const filteredSongs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return songs.filter((song) => {
      const matchesStatus =
        statusFilter === 'all' ||
        song.status === statusFilter ||
        (statusFilter === 'running' && song.status === 'queued'); // queued jobs show under "running"
      const matchesQuery =
        !q ||
        song.title.toLowerCase().includes(q) ||
        song.format.toLowerCase().includes(q) ||
        (song.keySignature ?? '').toLowerCase().includes(q);
      return matchesStatus && matchesQuery;
    });
  }, [songs, searchQuery, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#252F28]">
        <div className="space-y-1">
          <p className="text-xs font-medium text-[#B7F34A]">Music Collection</p>
          <h1 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F2]">
            Your Library
          </h1>
          <p className="text-sm text-[#8A9690]">
            Browse uploaded songs, inspect formats and durations, or open any track in the Music Studio.
          </p>
        </div>
        <Link
          to="/upload"
          className="inline-flex items-center gap-2 rounded-lg bg-[#B7F34A] px-4 py-2.5 text-sm font-semibold text-[#0A0D0B] hover:bg-[#c8f76e] transition-colors whitespace-nowrap shrink-0"
        >
          <Upload className="h-4 w-4" />
          Upload Song
        </Link>
      </div>

      {/* Search & Filter Controls */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8A9690]" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, format, or key..."
            className="w-full rounded-lg border border-[#252F28] bg-[#151C17] pl-10 pr-4 py-2 text-sm text-[#F4F7F2] placeholder-[#8A9690]/70 focus:border-[#B7F34A] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1 rounded-lg border border-[#252F28] bg-[#101511] p-1 overflow-x-auto">
          {(['all', 'completed', 'running', 'failed'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setStatusFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize whitespace-nowrap shrink-0 transition-colors ${
                statusFilter === tab
                  ? 'bg-[#151C17] text-[#B7F34A] border border-[#252F28]'
                  : 'text-[#8A9690] hover:text-[#F4F7F2]'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-500/30 bg-red-950/20 p-4">
          <div className="flex items-center gap-3 text-sm text-red-200">
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadLibrary()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-[#151C17] px-3 py-1.5 text-xs font-medium text-[#F4F7F2]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Loading Skeletons */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 rounded-2xl border border-[#252F28] bg-[#151C17] animate-pulse" />
          ))}
        </div>
      ) : filteredSongs.length === 0 ? (
        <div className="rounded-2xl border border-[#252F28] bg-[#151C17] p-12 text-center space-y-3">
          <Music2 className="h-10 w-10 text-[#8A9690] mx-auto" />
          <h2 className="font-[var(--font-display)] text-lg font-semibold text-[#F4F7F2]">
            {songs.length === 0 ? 'Your library is empty' : 'No songs match your filters'}
          </h2>
          <p className="text-sm text-[#8A9690] max-w-md mx-auto">
            {songs.length === 0
              ? 'Upload your first MP3, WAV, M4A, or FLAC track to generate chord progressions and piano voicings.'
              : 'Clear your search query or switch the status filter to view all tracks.'}
          </p>
          {songs.length === 0 && (
            <div className="pt-2">
              <Link
                to="/upload"
                className="inline-flex items-center gap-2 rounded-lg bg-[#B7F34A] px-4 py-2.5 text-sm font-semibold text-[#0A0D0B]"
              >
                <Upload className="h-4 w-4" />
                Upload First Song
              </Link>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredSongs.map((song) => {
            const confirming = confirmDeleteId === song.id;
            const deleting = deletingId === song.id;

            return (
              <article
                key={song.id}
                className="flex flex-col justify-between rounded-2xl border border-[#252F28] bg-[#151C17] overflow-hidden transition-colors hover:border-[#36453A]"
              >
                <div>
                  <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#101511] border-b border-[#252F28]">
                    <img
                      src={song.coverUrl}
                      alt={song.title}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0A0D0B]/85 via-transparent to-transparent" />
                    <div className="absolute bottom-3 left-4 right-4 flex items-center justify-between text-xs font-mono tabular-nums">
                      <span className="text-[#F4F7F2]">{song.format}</span>
                      <span className="text-[#B7F34A]">{formatStatus(song.status)}</span>
                    </div>
                  </div>

                  <div className="p-5 space-y-2">
                    <h2 className="font-[var(--font-display)] text-lg font-bold text-[#F4F7F2] truncate">
                      {song.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono tabular-nums text-[#8A9690]">
                      <span>{formatDuration(song.duration)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatFileSize(song.fileSizeBytes)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatUploadDate(song.uploadedAt)}</span>
                    </div>
                    {song.tempoBpm && (
                      <p className="text-xs text-[#8A9690] font-mono tabular-nums">
                        {song.tempoBpm} BPM{song.keySignature ? ` · ${song.keySignature}` : ''} · {song.chordCount} chords
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-5 pb-5 pt-2 flex items-center justify-between gap-2">
                  {confirming ? (
                    <div className="flex w-full items-center justify-between gap-2 rounded-lg border border-red-500/30 bg-red-950/20 px-3 py-2">
                      <span className="text-xs text-red-200">Delete track?</span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="text-xs font-medium text-[#8A9690] hover:text-[#F4F7F2]"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={deleting}
                          onClick={() => void handleDelete(song.id)}
                          className="rounded-md bg-red-500 px-2.5 py-1 text-xs font-semibold text-white hover:bg-red-600 disabled:opacity-50"
                        >
                          {deleting ? 'Deleting...' : 'Confirm'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <Link
                        to={`/studio/${song.id}`}
                        className="flex-1 inline-flex items-center justify-center gap-2 rounded-lg bg-[#B7F34A] px-4 py-2 text-xs font-semibold text-[#0A0D0B] hover:bg-[#c8f76e] transition-colors whitespace-nowrap"
                      >
                        <AudioWaveform className="h-3.5 w-3.5" />
                        Open Workspace
                      </Link>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(song.id)}
                        aria-label={`Delete ${song.title}`}
                        className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#252F28] bg-[#101511] text-[#8A9690] hover:border-red-500/40 hover:text-red-400 transition-colors shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
