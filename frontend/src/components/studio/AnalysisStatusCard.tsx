import { AlertCircle, CheckCircle2, Clock, Loader2, RefreshCw } from 'lucide-react';
import type { AnalysisStatus } from '../../types/music';
import { formatStatus } from '../../utils/musicTheory';

interface AnalysisStatusCardProps {
  status: AnalysisStatus;
  progress: number;
  stage: string;
  errorMessage: string | null;
  onRetry: () => void;
  retrying?: boolean;
}

const STAGES = [
  { label: 'Decode Audio', threshold: 20 },
  { label: 'Harmonic Chroma', threshold: 48 },
  { label: 'Chord & Note AI', threshold: 78 },
  { label: 'Piano Voicings', threshold: 100 },
];

export function AnalysisStatusCard({
  status,
  progress,
  stage,
  errorMessage,
  onRetry,
  retrying = false,
}: AnalysisStatusCardProps) {
  return (
    <section
      aria-label="AI Analysis Status"
      className="rounded-2xl border border-[#252F28] bg-[#151C17] p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {status === 'completed' ? (
            <CheckCircle2 className="h-4 w-4 text-[#B7F34A] shrink-0" />
          ) : status === 'failed' ? (
            <AlertCircle className="h-4 w-4 text-red-400 shrink-0" />
          ) : status === 'running' ? (
            <Loader2 className="h-4 w-4 text-[#B7F34A] animate-spin shrink-0" />
          ) : (
            <Clock className="h-4 w-4 text-[#8A9690] shrink-0" />
          )}

          <div>
            <h2 className="font-[var(--font-display)] text-sm font-bold text-[#F4F7F2]">
              AI Analysis Status:{' '}
              <span
                className={
                  status === 'completed'
                    ? 'text-[#B7F34A]'
                    : status === 'failed'
                    ? 'text-red-400'
                    : 'text-[#F4F7F2]'
                }
              >
                {formatStatus(status)}
              </span>
            </h2>
            <p className="text-xs text-[#8A9690]">{stage}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="font-mono text-xs tabular-nums text-[#8A9690]">{progress}%</span>
          {(status === 'failed' || status === 'completed' || status === 'not_analyzed') && (
            <button
              type="button"
              disabled={retrying}
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#252F28] bg-[#101511] px-3 py-1.5 text-xs font-medium text-[#F4F7F2] hover:border-[#B7F34A] hover:text-[#B7F34A] disabled:opacity-50 transition-colors"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
              {status === 'failed' ? 'Retry Analysis' : status === 'not_analyzed' ? 'Analyze' : 'Re-analyze'}
            </button>
          )}
        </div>
      </div>

      {/* Stage Progress Bar */}
      <div className="space-y-2">
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#101511]">
          <div
            className={`h-full transition-all duration-300 ${
              status === 'failed' ? 'bg-red-500' : 'bg-[#B7F34A]'
            }`}
            style={{ width: `${status === 'failed' ? 100 : Math.max(4, progress)}%` }}
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
          {STAGES.map((item) => {
            const done = status === 'completed' || (status !== 'failed' && progress >= item.threshold);
            return (
              <div
                key={item.label}
                className={`rounded-lg border px-2.5 py-1.5 font-medium ${
                  done
                    ? 'border-[#B7F34A]/30 bg-[#101511] text-[#B7F34A]'
                    : 'border-[#252F28] bg-[#101511] text-[#8A9690]'
                }`}
              >
                {item.label}
              </div>
            );
          })}
        </div>
      </div>

      {status === 'failed' && errorMessage && (
        <div className="rounded-xl border border-red-500/30 bg-red-950/20 px-4 py-3 text-xs text-red-200">
          {errorMessage}
        </div>
      )}
    </section>
  );
}
