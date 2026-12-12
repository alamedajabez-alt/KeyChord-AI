import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import type { PlaybackSpeed } from '../../types/music';
import { formatTimestampPrecise } from '../../utils/musicTheory';

interface WaveformPlayerProps {
  audioUrl: string;
  duration: number;
  currentTime: number;
  isPlaying: boolean;
  playbackRate: PlaybackSpeed;
  muted: boolean;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (timeSec: number) => void;
  onSpeedChange: (speed: PlaybackSpeed) => void;
  onToggleMute: () => void;
}

const SPEEDS: PlaybackSpeed[] = [0.5, 0.75, 1, 1.25];
const BAR_COUNT = 128;

function generateFallbackPeaks(seedStr: string): number[] {
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) % 997;
  }
  const peaks: number[] = [];
  for (let i = 0; i < BAR_COUNT; i++) {
    const wave = Math.abs(Math.sin((i + seed) * 0.23) * 0.5 + Math.cos((i * 0.41) + seed) * 0.3);
    peaks.push(Math.max(0.14, Math.min(0.95, wave + 0.15)));
  }
  return peaks;
}

export function WaveformPlayer({
  audioUrl,
  duration,
  currentTime,
  isPlaying,
  playbackRate,
  muted,
  onTogglePlay,
  onRestart,
  onSeek,
  onSpeedChange,
  onToggleMute,
}: WaveformPlayerProps) {
  const waveformRef = useRef<HTMLDivElement | null>(null);
  const [peaks, setPeaks] = useState<number[]>(() => generateFallbackPeaks(audioUrl));
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();

    async function decodePeaks() {
      try {
        const res = await fetch(audioUrl, { signal: controller.signal, credentials: 'include' });
        if (!res.ok) return;
        const arrayBuf = await res.arrayBuffer();
        if (cancelled) return;

        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;

        const ctx = new AudioCtx();
        const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
        await ctx.close();
        if (cancelled) return;

        const channelData = decoded.getChannelData(0);
        const blockSize = Math.max(1, Math.floor(channelData.length / BAR_COUNT));
        const computed: number[] = [];
        let maxAmp = 0.001;

        for (let i = 0; i < BAR_COUNT; i++) {
          const start = i * blockSize;
          const end = Math.min(channelData.length, start + blockSize);
          let peak = 0;
          const step = Math.max(1, Math.floor((end - start) / 48));
          for (let j = start; j < end; j += step) {
            const abs = Math.abs(channelData[j]);
            if (abs > peak) peak = abs;
          }
          if (peak > maxAmp) maxAmp = peak;
          computed.push(peak);
        }

        const normalized = computed.map((v) => Math.max(0.1, Math.min(1, v / maxAmp)));
        setPeaks(normalized);
      } catch {
        if (!cancelled) {
          setPeaks(generateFallbackPeaks(audioUrl));
        }
      }
    }

    void decodePeaks();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [audioUrl]);

  const computeTimeFromPointer = (clientX: number) => {
    const el = waveformRef.current;
    if (!el || duration <= 0) return;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    computeTimeFromPointer(e.clientX);
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    computeTimeFromPointer(e.clientX);
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (isDragging) {
      setIsDragging(false);
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const progressRatio = duration > 0 ? Math.max(0, Math.min(1, currentTime / duration)) : 0;

  return (
    <section
      aria-label="Audio player and waveform"
      className="rounded-2xl border border-[#252F28] bg-[#151C17] p-4 sm:p-5 space-y-4"
    >
      {/* Top Transport Row */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[#B7F34A] text-[#0A0D0B] transition-colors hover:bg-[#c8f76e] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] shrink-0"
          >
            {isPlaying ? <Pause className="h-5 w-5 fill-current" /> : <Play className="h-5 w-5 fill-current ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={onRestart}
            aria-label="Restart song from beginning"
            title="Restart (0:00)"
            className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-[#252F28] bg-[#101511] px-3.5 text-xs font-medium text-[#F4F7F2] hover:border-[#36453A] transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-4 w-4 text-[#8A9690]" />
            <span>Restart</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
            className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#252F28] bg-[#101511] text-[#8A9690] hover:text-[#F4F7F2] hover:border-[#36453A] transition-colors shrink-0"
          >
            {muted ? <VolumeX className="h-4 w-4 text-amber-400" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>

        {/* Timestamp Readout */}
        <div className="flex items-baseline gap-2 font-mono text-sm sm:text-base tabular-nums">
          <span className="font-semibold text-[#B7F34A]">{formatTimestampPrecise(currentTime)}</span>
          <span className="text-[#8A9690]">/</span>
          <span className="text-[#8A9690]">{formatTimestampPrecise(duration)}</span>
        </div>

        {/* Playback Speed Selector */}
        <div
          role="group"
          aria-label="Playback speed"
          className="flex items-center gap-1 rounded-xl border border-[#252F28] bg-[#101511] p-1"
        >
          {SPEEDS.map((speed) => {
            const active = playbackRate === speed;
            return (
              <button
                key={speed}
                type="button"
                onClick={() => onSpeedChange(speed)}
                className={`rounded-lg px-2.5 py-1.5 font-mono text-xs font-semibold tabular-nums transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[#B7F34A] text-[#0A0D0B]'
                    : 'text-[#8A9690] hover:text-[#F4F7F2]'
                }`}
              >
                {speed}x
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Scrubbable Waveform */}
      <div className="space-y-1.5">
        <div
          ref={waveformRef}
          role="slider"
          aria-label="Audio waveform seek bar"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') {
              e.preventDefault();
              onSeek(Math.min(duration, currentTime + 2));
            } else if (e.key === 'ArrowLeft') {
              e.preventDefault();
              onSeek(Math.max(0, currentTime - 2));
            }
          }}
          className="relative h-20 w-full cursor-ew-resize select-none rounded-xl border border-[#252F28] bg-[#0A0D0B] px-2 flex items-center gap-[2px] overflow-hidden touch-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A]"
        >
          {peaks.map((amp, idx) => {
            const barRatio = (idx + 0.5) / peaks.length;
            const isPlayed = barRatio <= progressRatio;
            return (
              <div
                key={idx}
                className={`flex-1 rounded-full transition-colors duration-75 ${
                  isPlayed ? 'bg-[#B7F34A]' : 'bg-[#252F28]'
                }`}
                style={{ height: `${Math.round(amp * 82)}%` }}
              />
            );
          })}

          {/* Crisp Playhead Cursor */}
          <div
            className="pointer-events-none absolute top-0 bottom-0 w-[2px] bg-[#F4F7F2]"
            style={{ left: `${progressRatio * 100}%` }}
          />
        </div>

        <div className="flex items-center justify-between text-[11px] text-[#8A9690]">
          <span>Click or drag waveform to seek</span>
          <span className="font-mono tabular-nums">{Math.round(progressRatio * 100)}% played</span>
        </div>
      </div>
    </section>
  );
}
