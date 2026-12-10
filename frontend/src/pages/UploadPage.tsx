import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  FileAudio,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { uploadSongFile } from '../services/api';
import { formatDuration, formatFileSize } from '../utils/musicTheory';

const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50 MB
const MAX_DURATION_SECONDS = 600; // 10 minutes
const ALLOWED_EXTENSIONS = ['.mp3', '.wav', '.m4a', '.flac'];

type UploadPhase = 'idle' | 'validating' | 'uploading' | 'queued' | 'error';

function probeAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const objectUrl = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      URL.revokeObjectURL(objectUrl);
      resolve(dur);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(0);
    };
    audio.src = objectUrl;
  });
}

export function UploadPage() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [dragActive, setDragActive] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [songTitle, setSongTitle] = useState('');
  const [detectedDuration, setDetectedDuration] = useState<number>(0);

  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [progress, setProgress] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [uploadedSongId, setUploadedSongId] = useState<string | null>(null);

  // Revoke the preview blob URL when it changes or on unmount.
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  // Abort any in-flight upload only when leaving the page.
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const validateAndStageFile = useCallback(async (file: File) => {
    setErrorMessage(null);
    setUploadedSongId(null);
    setProgress(0);

    const lower = file.name.toLowerCase();
    const validExt = ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext));
    if (!validExt) {
      setPhase('error');
      setErrorMessage('Unsupported file format. Please choose an MP3, WAV, M4A, or FLAC audio file.');
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      setPhase('error');
      setErrorMessage(`File size (${formatFileSize(file.size)}) exceeds the 50 MB maximum limit.`);
      return;
    }

    setPhase('validating');
    const duration = await probeAudioDuration(file);
    if (duration > MAX_DURATION_SECONDS) {
      setPhase('error');
      setErrorMessage(
        `Audio duration (${formatDuration(duration)}) exceeds the 10-minute (10:00) maximum limit.`
      );
      return;
    }

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }

    const nextPreview = URL.createObjectURL(file);
    setSelectedFile(file);
    setPreviewUrl(nextPreview);
    setDetectedDuration(duration);
    setSongTitle(file.name.replace(/\.[^.]+$/, ''));
    setPhase('idle');
  }, [previewUrl]);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void validateAndStageFile(file);
    }
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void validateAndStageFile(file);
    }
    e.target.value = '';
  };

  const handleClearSelection = () => {
    abortRef.current?.abort();
    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
    }
    setSelectedFile(null);
    setPreviewUrl(null);
    setSongTitle('');
    setDetectedDuration(0);
    setProgress(0);
    setPhase('idle');
    setErrorMessage(null);
  };

  const handleStartUpload = async () => {
    if (!selectedFile) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setPhase('uploading');
    setProgress(0);
    setErrorMessage(null);

    try {
      const created = await uploadSongFile({
        file: selectedFile,
        title: songTitle.trim() || selectedFile.name.replace(/\.[^.]+$/, ''),
        duration: detectedDuration,
        onProgress: setProgress,
        signal: controller.signal,
      });
      setPhase('queued');
      setUploadedSongId(created.id);
      setTimeout(() => {
        navigate(`/studio/${created.id}`);
      }, 650);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setPhase('idle');
        setProgress(0);
        return;
      }
      setPhase('error');
      setErrorMessage(err instanceof Error ? err.message : 'Upload failed.');
    }
  };

  const handleCancelUpload = () => {
    abortRef.current?.abort();
    setPhase('idle');
    setProgress(0);
  };

  return (
    <div className="max-w-3xl space-y-8">
      <div className="space-y-1.5 border-b border-[#252F28] pb-6">
        <p className="text-xs font-medium text-[#B7F34A]">Audio Ingestion</p>
        <h1 className="font-[var(--font-display)] text-2xl sm:text-3xl font-bold tracking-tight text-[#F4F7F2]">
          Upload Song for AI Analysis
        </h1>
        <p className="text-sm text-[#8A9690]">
          Drop a recording below to detect chords, transcribe individual notes, and generate piano voicings.
        </p>
      </div>

      {/* Drag & Drop Upload Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        onClick={() => {
          if (phase !== 'uploading' && phase !== 'queued') {
            fileInputRef.current?.click();
          }
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && phase !== 'uploading' && phase !== 'queued') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        className={`cursor-pointer rounded-2xl border-2 border-dashed p-10 sm:p-12 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B7F34A] ${
          dragActive
            ? 'border-[#B7F34A] bg-[#151C17]'
            : 'border-[#252F28] bg-[#151C17]/70 hover:border-[#36453A] hover:bg-[#151C17]'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".mp3,.wav,.m4a,.flac,audio/*"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[#252F28] bg-[#101511] text-[#B7F34A]">
          {phase === 'validating' ? (
            <Loader2 className="h-6 w-6 animate-spin" />
          ) : (
            <Upload className="h-6 w-6" />
          )}
        </div>

        <p className="mt-4 font-[var(--font-display)] text-lg font-semibold text-[#F4F7F2]">
          {phase === 'validating'
            ? 'Inspecting audio metadata...'
            : 'Drag and drop your audio file here, or click to browse'}
        </p>
        <p className="mt-2 font-mono text-xs tabular-nums text-[#8A9690]">
          Supported formats: MP3, WAV, M4A, FLAC · Max 50 MB · Max 10:00 duration
        </p>
      </div>

      {/* Error State */}
      {errorMessage && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-xl border border-red-500/40 bg-red-950/25 p-4 text-sm text-red-200"
        >
          <AlertCircle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold text-red-100">Upload Error</p>
            <p className="text-xs text-red-200/90">{errorMessage}</p>
          </div>
        </div>
      )}

      {/* Selected File Preview & Upload Controls */}
      {selectedFile && (
        <div className="rounded-2xl border border-[#252F28] bg-[#151C17] p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#252F28] bg-[#101511] text-[#B7F34A] shrink-0">
                <FileAudio className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#F4F7F2] truncate">{selectedFile.name}</p>
                <p className="mt-0.5 font-mono text-xs tabular-nums text-[#8A9690]">
                  {formatFileSize(selectedFile.size)}
                  {detectedDuration > 0 ? ` · ${formatDuration(detectedDuration)}` : ''}
                </p>
              </div>
            </div>

            {phase !== 'uploading' && phase !== 'queued' && (
              <button
                type="button"
                onClick={handleClearSelection}
                aria-label="Remove selected audio file"
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#252F28] bg-[#101511] text-[#8A9690] hover:text-[#F4F7F2]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Editable Track Title */}
          <div className="space-y-1.5">
            <label htmlFor="song-title-input" className="block text-xs font-medium text-[#8A9690]">
              Track Title
            </label>
            <input
              id="song-title-input"
              type="text"
              value={songTitle}
              disabled={phase === 'uploading' || phase === 'queued'}
              onChange={(e) => setSongTitle(e.target.value)}
              placeholder="Enter song title"
              className="w-full rounded-lg border border-[#252F28] bg-[#101511] px-3.5 py-2.5 text-sm text-[#F4F7F2] placeholder-[#8A9690]/60 focus:border-[#B7F34A] focus:outline-none disabled:opacity-60"
            />
          </div>

          {/* Native Audio Preview */}
          {previewUrl && (
            <div className="space-y-1.5">
              <p className="text-xs font-medium text-[#8A9690]">Audio Preview</p>
              <audio controls src={previewUrl} className="w-full h-10" />
            </div>
          )}

          {/* Upload Progress Bar & Status */}
          {(phase === 'uploading' || phase === 'queued') && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-2 font-medium text-[#F4F7F2]">
                  {phase === 'queued' ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-[#B7F34A]" />
                      Upload complete — launching Music Studio
                    </>
                  ) : (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-[#B7F34A]" />
                      Uploading audio stream...
                    </>
                  )}
                </span>
                <span className="font-mono tabular-nums text-[#B7F34A]">{progress}%</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-[#101511] border border-[#252F28]">
                <div
                  className="h-full bg-[#B7F34A] transition-all duration-150"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {/* Actions */}
          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-[#252F28]">
            {phase === 'uploading' ? (
              <button
                type="button"
                onClick={handleCancelUpload}
                className="inline-flex items-center gap-2 rounded-lg border border-[#252F28] bg-[#101511] px-4 py-2.5 text-sm font-medium text-[#F4F7F2] hover:border-red-400 hover:text-red-300 transition-colors"
              >
                Cancel Upload
              </button>
            ) : phase === 'queued' && uploadedSongId ? (
              <button
                type="button"
                onClick={() => navigate(`/studio/${uploadedSongId}`)}
                className="inline-flex items-center gap-2 rounded-lg bg-[#B7F34A] px-5 py-2.5 text-sm font-semibold text-[#0A0D0B]"
              >
                Open in Music Studio
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleClearSelection}
                  className="rounded-lg border border-[#252F28] bg-[#101511] px-4 py-2.5 text-sm font-medium text-[#8A9690] hover:text-[#F4F7F2] transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleStartUpload()}
                  className="inline-flex items-center gap-2 rounded-lg bg-[#B7F34A] px-5 py-2.5 text-sm font-semibold text-[#0A0D0B] hover:bg-[#c8f76e] transition-colors"
                >
                  Upload &amp; Analyze Track
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
