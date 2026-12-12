import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Music2, RefreshCw, Upload } from 'lucide-react';
import { AnalysisStatusCard } from '../components/studio/AnalysisStatusCard';
import { ChordTimeline } from '../components/studio/ChordTimeline';
import { InteractivePiano } from '../components/studio/InteractivePiano';
import { WaveformPlayer } from '../components/studio/WaveformPlayer';
import { useSettings } from '../context/SettingsContext';
import {
  fetchSongById,
  fetchSongs,
  fetchSongStatus,
  resolveSongAudioUrl,
  triggerSongAnalysis,
} from '../services/api';
import type { ChordEvent, PlaybackSpeed, SongRecord, SongSummary } from '../types/music';
import { formatDuration } from '../utils/musicTheory';

export function StudioPage() {
  const { songId } = useParams<{ songId?: string }>();
  const navigate = useNavigate();
  const { settings } = useSettings();

  const [songList, setSongList] = useState<SongSummary[]>([]);
  const [song, setSong] = useState<SongRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  // Shared Studio Playback State
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<PlaybackSpeed>(1);
  const [muted, setMuted] = useState(false);
  const [followPlayback, setFollowPlayback] = useState(true);
  const [selectedChordId, setSelectedChordId] = useState<string | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);

  const loadStudio = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const summaries = await fetchSongs();
      setSongList(summaries);

      const targetId = songId || summaries[0]?.id;
      if (!targetId) {
        setSong(null);
        return;
      }

      if (!songId) {
        // Redirect to the canonical URL; the songId change re-runs this loader,
        // so stop here instead of loading the same song twice.
        navigate(`/studio/${targetId}`, { replace: true });
        return;
      }

      const detail = await fetchSongById(targetId);
      setSong(detail);
      setAudioDuration(detail.duration || 0);
      setCurrentTime(0);
      setIsPlaying(false);
      setSelectedChordId(detail.analysis?.chords[0]?.id ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Music Studio track.');
    } finally {
      setLoading(false);
    }
  }, [songId, navigate]);

  useEffect(() => {
    void loadStudio();
  }, [loadStudio]);

  // Poll analysis status while queued or running
  useEffect(() => {
    if (!song || (song.status !== 'queued' && song.status !== 'running')) return;

    const timer = window.setInterval(async () => {
      try {
        const nextStatus = await fetchSongStatus(song.id);
        setSong((prev) =>
          prev
            ? {
                ...prev,
                status: nextStatus.status,
                progress: nextStatus.progress,
                stage: nextStatus.stage,
                errorMessage: nextStatus.errorMessage,
              }
            : prev
        );

        if (nextStatus.status === 'completed' || nextStatus.status === 'failed') {
          const full = await fetchSongById(song.id);
          setSong(full);
          if (full.analysis?.chords[0]) {
            setSelectedChordId(full.analysis.chords[0].id);
          }
        }
      } catch {
        // Ignore transient poll errors
      }
    }, 1200);

    return () => window.clearInterval(timer);
  }, [song?.id, song?.status]);

  // Sync HTML5 audio playbackRate & muted state
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
    audio.muted = muted;
  }, [playbackRate, muted, song?.id]);

  // Smooth 60fps animation frame tracking while playing
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const tick = () => {
      const audio = audioRef.current;
      if (audio) {
        setCurrentTime(audio.currentTime);
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const chords = song?.analysis?.chords ?? [];
  const transcribedNotes = song?.analysis?.transcribedNotes ?? [];
  const voicings = song?.analysis?.voicings ?? [];

  // Identify chord at current playhead timestamp
  const chordAtPlayhead = useMemo(() => {
    if (chords.length === 0) return null;
    const match = chords.find((c) => currentTime >= c.startTime && currentTime < c.endTime);
    if (match) return match;
    if (currentTime >= chords[chords.length - 1].startTime) {
      return chords[chords.length - 1];
    }
    return chords[0];
  }, [chords, currentTime]);

  // Automatically follow active chord when followPlayback is enabled
  useEffect(() => {
    if (followPlayback && chordAtPlayhead) {
      setSelectedChordId(chordAtPlayhead.id);
    }
  }, [followPlayback, chordAtPlayhead]);

  const activeChord = useMemo(() => {
    if (chords.length === 0) return null;
    if (followPlayback) return chordAtPlayhead;
    return chords.find((c) => c.id === selectedChordId) ?? chordAtPlayhead;
  }, [chords, followPlayback, selectedChordId, chordAtPlayhead]);

  const activeVoicing = useMemo(() => {
    if (!activeChord || voicings.length === 0) return null;
    return voicings.find((v) => v.chordId === activeChord.id) ?? null;
  }, [activeChord, voicings]);

  const effectiveDuration = Math.max(
    audioDuration,
    song?.duration ?? 0,
    chords.length > 0 ? chords[chords.length - 1].endTime : 0
  );

  const handleTogglePlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try {
        await audio.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  }, []);

  const handleSeek = useCallback((timeSec: number) => {
    const clamped = Math.max(0, Math.min(effectiveDuration, timeSec));
    const audio = audioRef.current;
    if (audio) {
      audio.currentTime = clamped;
    }
    setCurrentTime(clamped);
  }, [effectiveDuration]);

  const handleRestart = useCallback(() => {
    handleSeek(0);
    setFollowPlayback(true);
    if (chords[0]) {
      setSelectedChordId(chords[0].id);
    }
  }, [handleSeek, chords]);

  const handleSelectChord = useCallback(
    (chord: ChordEvent) => {
      // Seek just past start boundary so floating-point comparison matches this chord cleanly
      const seekTarget = Math.min(chord.endTime - 0.01, chord.startTime + 0.01);
      handleSeek(Math.max(0, seekTarget));
      setSelectedChordId(chord.id);
    },
    [handleSeek]
  );

  // Spacebar Play/Pause shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'BUTTON') return;
      e.preventDefault();
      void handleTogglePlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleTogglePlay]);

  const handleRetryAnalysis = async () => {
    if (!song) return;
    setRetrying(true);
    try {
      await triggerSongAnalysis(song.id);
      const updated = await fetchSongById(song.id);
      setSong(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to restart analysis.');
    } finally {
      setRetrying(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <div className="h-24 rounded-2xl border border-[#252F28] bg-[#151C17] animate-pulse" />
        <div className="h-36 rounded-2xl border border-[#252F28] bg-[#151C17] animate-pulse" />
        <div className="h-44 rounded-2xl border border-[#252F28] bg-[#151C17] animate-pulse" />
        <div className="h-80 rounded-2xl border border-[#252F28] bg-[#151C17] animate-pulse" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-500/30 bg-red-950/20 p-8 text-center space-y-4">
        <AlertCircle className="h-8 w-8 text-red-400 mx-auto" />
        <h1 className="font-[var(--font-display)] text-xl font-bold text-[#F4F7F2]">
          Could not open Music Studio
        </h1>
        <p className="text-sm text-red-200">{error}</p>
        <button
          type="button"
          onClick={() => void loadStudio()}
          className="inline-flex items-center gap-2 rounded-lg bg-[#B7F34A] px-4 py-2 text-sm font-semibold text-[#0A0D0B]"
        >
          <RefreshCw className="h-4 w-4" />
          Retry
        </button>
      </div>
    );
  }

  if (!song) {
    return (
      <div className="rounded-2xl border border-[#252F28] bg-[#151C17] p-12 text-center space-y-4">
        <Music2 className="h-10 w-10 text-[#8A9690] mx-auto" />
        <h1 className="font-[var(--font-display)] text-2xl font-bold text-[#F4F7F2]">
          No Track Loaded in Studio
        </h1>
        <p className="text-sm text-[#8A9690] max-w-md mx-auto">
          Upload an audio track to begin AI chord detection and piano voicing visualization.
        </p>
        <Link
          to="/upload"
          className="inline-flex items-center gap-2 rounded-lg bg-[#B7F34A] px-5 py-2.5 text-sm font-semibold text-[#0A0D0B]"
        >
          <Upload className="h-4 w-4" />
          Upload Song
        </Link>
      </div>
    );
  }

  const audioSrc = resolveSongAudioUrl(song);

  return (
    <div className="space-y-5">
      {/* Hidden synchronized HTML5 Audio Element */}
      <audio
        ref={audioRef}
        src={audioSrc}
        preload="auto"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) {
            setAudioDuration(d);
          }
        }}
        onTimeUpdate={(e) => {
          if (!isPlaying) {
            setCurrentTime(e.currentTarget.currentTime);
          }
        }}
        onEnded={() => {
          setIsPlaying(false);
        }}
      />

      {/* SECTION 1: SONG INFORMATION */}
      <header className="rounded-2xl border border-[#252F28] bg-[#151C17] p-4 sm:p-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <img
              src={song.coverUrl}
              alt={song.title}
              referrerPolicy="no-referrer"
              className="h-14 w-14 rounded-xl object-cover border border-[#252F28] shrink-0 bg-[#101511]"
            />
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-[var(--font-display)] text-xl sm:text-2xl font-bold tracking-tight text-[#F4F7F2] truncate">
                  {song.title}
                </h1>
              </div>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs tabular-nums text-[#8A9690]">
                <span>{song.format}</span>
                <span aria-hidden="true">·</span>
                <span>{formatDuration(effectiveDuration)}</span>
                {song.analysis?.tempoBpm && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{song.analysis.tempoBpm} BPM</span>
                  </>
                )}
                {song.analysis?.keySignature && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{song.analysis.keySignature}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span
                  className={
                    song.status === 'completed'
                      ? 'text-[#B7F34A]'
                      : song.status === 'failed'
                      ? 'text-red-400'
                      : 'text-[#F4F7F2]'
                  }
                >
                  Status: {song.status.charAt(0).toUpperCase() + song.status.slice(1)}
                </span>
              </div>
            </div>
          </div>

          {/* Track Switcher + Upload Action */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <label htmlFor="studio-track-select" className="sr-only">
              Switch track
            </label>
            <select
              id="studio-track-select"
              value={song.id}
              onChange={(e) => navigate(`/studio/${e.target.value}`)}
              className="rounded-lg border border-[#252F28] bg-[#101511] px-3 py-2 text-xs font-medium text-[#F4F7F2] focus:border-[#B7F34A] focus:outline-none max-w-[220px]"
            >
              {songList.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.title}
                </option>
              ))}
            </select>

            <Link
              to="/upload"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#252F28] bg-[#101511] px-3.5 py-2 text-xs font-semibold text-[#F4F7F2] hover:border-[#B7F34A] hover:text-[#B7F34A] transition-colors whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              New Upload
            </Link>
          </div>
        </div>
      </header>

      {/* SECTION 5 (Elevated when active/failed, compact when completed): AI ANALYSIS STATUS */}
      {song.status !== 'completed' && (
        <AnalysisStatusCard
          status={song.status}
          progress={song.progress}
          stage={song.stage}
          errorMessage={song.errorMessage}
          onRetry={() => void handleRetryAnalysis()}
          retrying={retrying}
        />
      )}

      {/* SECTION 2: AUDIO PLAYER */}
      <WaveformPlayer
        audioUrl={audioSrc}
        duration={effectiveDuration}
        currentTime={currentTime}
        isPlaying={isPlaying}
        playbackRate={playbackRate}
        muted={muted}
        onTogglePlay={() => void handleTogglePlay()}
        onRestart={handleRestart}
        onSeek={handleSeek}
        onSpeedChange={setPlaybackRate}
        onToggleMute={() => setMuted((prev) => !prev)}
      />

      {/* SECTION 3: CHORD TIMELINE */}
      <ChordTimeline
        chords={chords}
        duration={effectiveDuration}
        currentTime={currentTime}
        selectedChordId={activeChord?.id ?? null}
        followPlayback={followPlayback}
        zoomLevel={zoomLevel}
        accidentalPreference={settings.accidentalPreference}
        onSelectChord={handleSelectChord}
        onToggleFollow={() => setFollowPlayback((prev) => !prev)}
        onZoomChange={setZoomLevel}
      />

      {/* SECTION 4: INTERACTIVE PIANO (3 Separated Concepts + Keyboard) */}
      <InteractivePiano
        activeChord={activeChord}
        activeVoicing={activeVoicing}
        transcribedNotes={transcribedNotes}
        currentTime={currentTime}
        accidentalPreference={settings.accidentalPreference}
        notationStyle={settings.notationStyle}
      />

      {/* SECTION 5 (Completed Status & Re-analyze Footer Card) */}
      {song.status === 'completed' && (
        <AnalysisStatusCard
          status={song.status}
          progress={song.progress}
          stage={song.stage}
          errorMessage={song.errorMessage}
          onRetry={() => void handleRetryAnalysis()}
          retrying={retrying}
        />
      )}
    </div>
  );
}
