import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  AudioWaveform,
  CheckCircle2,
  Clock,
  Loader2,
  Music2,
  Play,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { fetchSongs } from '../services/api';
import type { SongSummary } from '../types/music';
import { formatDuration, formatFileSize, formatStatus, formatUploadDate } from '../utils/musicTheory';

export function DashboardPage() {
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSongs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await fetchSongs();
      setSongs(list);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace songs.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSongs();
  }, [loadSongs]);

  const completedSongs = songs.filter((s) => s.status === 'completed');
  const activeJobs = songs.filter((s) => s.status === 'running' || s.status === 'queued');
  const totalChords = songs.reduce((sum, s) => sum + (s.chordCount || 0), 0);
  const latestSong = completedSongs[0] ?? songs[0] ?? null;

  return (
    <div className="space-y-8">
      {/* Welcome & Primary Actions */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b border-[#252F28]">
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[#B7F34A]">Music Intelligence Workspace</p>
          <h1 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F2]">
            Welcome back to KeyChord AI
          </h1>
          <p className="text-sm text-[#8A9690] max-w-xl">
            Upload audio tracks to detect chord progressions, inspect transcribed notes, and practice piano voicings in real time.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Link
            to="/upload"
            className="inline-flex items-center gap-2 rounded-lg bg-[#B7F34A] px-4 py-2.5 text-sm font-semibold text-[#0A0D0B] transition-colors hover:bg-[#c8f76e] whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A]"
          >
            <Upload className="h-4 w-4" />
            Quick Upload
          </Link>
          <Link
            to={latestSong ? `/studio/${latestSong.id}` : '/studio'}
            className="inline-flex items-center gap-2 rounded-lg border border-[#252F28] bg-[#151C17] px-4 py-2.5 text-sm font-semibold text-[#F4F7F2] transition-colors hover:border-[#36453A] whitespace-nowrap shrink-0"
          >
            <AudioWaveform className="h-4 w-4 text-[#B7F34A]" />
            Open Music Studio
          </Link>
        </div>
      </section>

      {/* Studio Metrics Row */}
      <section aria-label="Workspace metrics" className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#252F28] bg-[#151C17] p-5 space-y-1.5">
          <p className="text-xs font-medium text-[#8A9690]">Total Uploaded Songs</p>
          <p className="font-[var(--font-display)] text-3xl font-bold tabular-nums text-[#F4F7F2]">
            {loading ? '—' : songs.length}
          </p>
          <p className="text-xs text-[#8A9690] font-mono tabular-nums">
            {completedSongs.length} analyzed · {activeJobs.length} in queue
          </p>
        </div>

        <div className="rounded-xl border border-[#252F28] bg-[#151C17] p-5 space-y-1.5">
          <p className="text-xs font-medium text-[#8A9690]">Detected Chord Events</p>
          <p className="font-[var(--font-display)] text-3xl font-bold tabular-nums text-[#F4F7F2]">
            {loading ? '—' : totalChords}
          </p>
          <p className="text-xs text-[#8A9690]">Synced across timeline &amp; piano rolls</p>
        </div>

        <div className="rounded-xl border border-[#252F28] bg-[#151C17] p-5 flex flex-col justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-[#8A9690]">Active Studio Session</p>
            <p className="mt-1 text-base font-semibold text-[#F4F7F2] truncate">
              {latestSong ? latestSong.title : 'No track loaded yet'}
            </p>
          </div>
          <Link
            to={latestSong ? `/studio/${latestSong.id}` : '/upload'}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B7F34A] hover:underline whitespace-nowrap"
          >
            {latestSong ? 'Resume in Music Studio' : 'Upload first track'}
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </section>

      {error && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-red-500/30 bg-red-950/20 p-4">
          <div className="flex items-center gap-3 text-sm text-red-200">
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadSongs()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/30 bg-[#151C17] px-3 py-1.5 text-xs font-medium text-[#F4F7F2] hover:border-red-400"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Main Split: Recent Songs + Recent Analysis Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Songs */}
        <section className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-[var(--font-display)] text-lg font-bold text-[#F4F7F2]">Recent Songs</h2>
            <Link to="/library" className="text-xs font-medium text-[#8A9690] hover:text-[#B7F34A] transition-colors">
              View all in Library
            </Link>
          </div>

          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-20 rounded-xl border border-[#252F28] bg-[#151C17] animate-pulse" />
              ))}
            </div>
          ) : songs.length === 0 ? (
            <div className="rounded-xl border border-[#252F28] bg-[#151C17] p-8 text-center space-y-3">
              <Music2 className="h-8 w-8 text-[#8A9690] mx-auto" />
              <p className="text-sm font-medium text-[#F4F7F2]">No songs uploaded yet</p>
              <p className="text-xs text-[#8A9690]">Upload an MP3, WAV, M4A, or FLAC file to begin harmonic analysis.</p>
              <Link
                to="/upload"
                className="inline-flex items-center gap-2 rounded-lg bg-[#B7F34A] px-4 py-2 text-xs font-semibold text-[#0A0D0B]"
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Song
              </Link>
            </div>
          ) : (
            <div className="space-y-3">
              {songs.slice(0, 5).map((song) => (
                <div
                  key={song.id}
                  className="flex items-center justify-between gap-4 rounded-xl border border-[#252F28] bg-[#151C17] p-3.5 transition-colors hover:border-[#36453A]"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <img
                      src={song.coverUrl}
                      alt={song.title}
                      referrerPolicy="no-referrer"
                      className="h-12 w-12 rounded-lg object-cover border border-[#252F28] shrink-0 bg-[#101511]"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#F4F7F2] truncate">{song.title}</p>
                      <p className="mt-0.5 text-xs text-[#8A9690] font-mono tabular-nums truncate">
                        {song.format} · {formatDuration(song.duration)}
                        {song.tempoBpm ? ` · ${song.tempoBpm} BPM` : ''}
                        {song.keySignature ? ` · ${song.keySignature}` : ''}
                      </p>
                    </div>
                  </div>

                  <Link
                    to={`/studio/${song.id}`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#252F28] bg-[#101511] px-3 py-2 text-xs font-semibold text-[#F4F7F2] hover:border-[#B7F34A] hover:text-[#B7F34A] transition-colors whitespace-nowrap shrink-0"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Studio
                  </Link>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Analysis Activity */}
        <section className="lg:col-span-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-[var(--font-display)] text-lg font-bold text-[#F4F7F2]">Recent Analysis Activity</h2>
          </div>

          <div className="rounded-xl border border-[#252F28] bg-[#151C17] divide-y divide-[#252F28]">
            {loading ? (
              <div className="p-6 text-xs text-[#8A9690]">Loading activity...</div>
            ) : songs.length === 0 ? (
              <div className="p-6 text-xs text-[#8A9690]">No analysis jobs recorded yet.</div>
            ) : (
              songs.slice(0, 6).map((song) => (
                <div key={song.id} className="p-4 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    {song.status === 'completed' ? (
                      <CheckCircle2 className="h-4 w-4 text-[#B7F34A] mt-0.5 shrink-0" />
                    ) : song.status === 'failed' ? (
                      <AlertCircle className="h-4 w-4 text-red-400 mt-0.5 shrink-0" />
                    ) : song.status === 'running' ? (
                      <Loader2 className="h-4 w-4 text-[#B7F34A] animate-spin mt-0.5 shrink-0" />
                    ) : (
                      <Clock className="h-4 w-4 text-[#8A9690] mt-0.5 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <Link
                        to={`/studio/${song.id}`}
                        className="text-sm font-medium text-[#F4F7F2] hover:text-[#B7F34A] transition-colors block truncate"
                      >
                        {song.title}
                      </Link>
                      <p className="text-xs text-[#8A9690] mt-0.5">
                        {song.status === 'completed'
                          ? `${song.chordCount} chords detected`
                          : song.stage}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-[#8A9690] mt-1">
                        {formatUploadDate(song.uploadedAt)} · {formatFileSize(song.fileSizeBytes)}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-medium capitalize shrink-0 ${
                      song.status === 'completed'
                        ? 'text-[#B7F34A]'
                        : song.status === 'failed'
                        ? 'text-red-400'
                        : 'text-[#8A9690]'
                    }`}
                  >
                    {formatStatus(song.status)}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
