/**
 * Maps the FastAPI backend's snake_case responses onto the camelCase shapes the UI is built around.
 * Pure functions only (no fetch), so the contract between backend and frontend lives in one place.
 */
import type {
  AnalysisStatus,
  AudioFormat,
  ChordEvent,
  PianoVoicing,
  SongAnalysis,
  SongRecord,
  SongSummary,
  TranscribedNote,
} from '../types/music';
import coverAcoustic from '../assets/images/cover_acoustic_drift_1796912912045.jpg';
import coverElectric from '../assets/images/cover_electric_soul_1796912911262.jpg';
import coverNocturne from '../assets/images/cover_nocturne_1796912910282.jpg';

// ---- Backend response shapes (see backend/app/schemas) ----

export interface ApiSong {
  id: string;
  original_filename: string;
  duration: number;
  audio_format: string;
  size_bytes: number;
  created_at: string;
}

export interface ApiAnalysis {
  id: string;
  song_id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  stage: string | null;
  progress: number; // 0..1
  error_message: string | null;
  estimated_key: string | null;
  tempo: number | null;
}

export interface ApiVoicing {
  left_hand_notes: string[];
  right_hand_notes: string[];
  voicing_type: string;
}

export interface ApiChord {
  id: string;
  chord_name: string;
  root_note: string;
  chord_quality: string;
  bass_note: string | null;
  start_time: number;
  end_time: number;
  confidence: number;
  uncertain: boolean;
  voicing: ApiVoicing | null;
}

export interface ApiNote {
  id: string;
  pitch: number;
  note_name: string;
  octave: number;
  start_time: number;
  end_time: number;
  confidence: number;
  estimated_hand: 'left' | 'right' | 'unknown';
}

// ---- Helpers ----

const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

// Mirrors backend/app/audio/chords/definitions.py (QUALITIES): label + semitone intervals above the root.
const QUALITIES: Record<string, { label: string; intervals: number[] }> = {
  maj: { label: 'Major', intervals: [0, 4, 7] },
  min: { label: 'Minor', intervals: [0, 3, 7] },
  dim: { label: 'Diminished', intervals: [0, 3, 6] },
  aug: { label: 'Augmented', intervals: [0, 4, 8] },
  sus2: { label: 'Suspended 2nd', intervals: [0, 2, 7] },
  sus4: { label: 'Suspended 4th', intervals: [0, 5, 7] },
  '7': { label: 'Dominant 7th', intervals: [0, 4, 7, 10] },
  maj7: { label: 'Major 7th', intervals: [0, 4, 7, 11] },
  min7: { label: 'Minor 7th', intervals: [0, 3, 7, 10] },
  dim7: { label: 'Diminished 7th', intervals: [0, 3, 6, 9] },
  m7b5: { label: 'Half-diminished 7th', intervals: [0, 3, 6, 10] },
  mMaj7: { label: 'Minor-major 7th', intervals: [0, 3, 7, 11] },
};

const STAGE_LABELS: Record<string, string> = {
  decoding: 'Decoding audio',
  harmonic_separation: 'Separating harmonics',
  tuning: 'Estimating tuning',
  chroma: 'Extracting harmonic chroma',
  bass_chroma: 'Extracting bass line',
  beats: 'Tracking beats',
  chord_decoding: 'Decoding chords',
};

const MEDIA_TYPES: Record<AudioFormat, string> = {
  MP3: 'audio/mpeg',
  WAV: 'audio/wav',
  M4A: 'audio/mp4',
  FLAC: 'audio/flac',
};

const COVERS = [coverAcoustic, coverElectric, coverNocturne];

const TITLES_STORAGE_KEY = 'keychord_ai_song_titles';

/** The backend stores no title (only the filename), so titles typed on the upload page are kept in this browser. */
function readTitles(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(TITLES_STORAGE_KEY) ?? '{}') as Record<string, string>;
  } catch {
    return {};
  }
}

export function rememberSongTitle(songId: string, title: string): void {
  try {
    localStorage.setItem(TITLES_STORAGE_KEY, JSON.stringify({ ...readTitles(), [songId]: title }));
  } catch {
    // storage unavailable: the filename-based title is used instead
  }
}

function titleFor(song: ApiSong): string {
  const custom = readTitles()[song.id]?.trim();
  if (custom) return custom;
  return song.original_filename.replace(/\.[^.]+$/, '') || song.original_filename;
}

function coverFor(id: string): string {
  let sum = 0;
  for (let i = 0; i < id.length; i += 1) sum += id.charCodeAt(i);
  return COVERS[sum % COVERS.length];
}

function formatFor(raw: string): AudioFormat {
  const upper = raw.toUpperCase();
  return upper === 'MP3' || upper === 'WAV' || upper === 'M4A' || upper === 'FLAC' ? upper : 'MP3';
}

export function noteNameToMidi(name: string): number | null {
  const m = name.trim().match(/^([A-G]#?)(-?\d+)$/);
  if (!m) return null;
  const pc = SHARP_NOTES.indexOf(m[1]);
  return pc < 0 ? null : (Number.parseInt(m[2], 10) + 1) * 12 + pc;
}

function chordTones(root: string, quality: string): string[] {
  const rootPc = SHARP_NOTES.indexOf(root);
  const spec = QUALITIES[quality];
  if (rootPc < 0 || !spec) return [root];
  return spec.intervals.map((i) => SHARP_NOTES[(rootPc + i) % 12]);
}

// ---- Analysis state ----

export interface MappedAnalysisState {
  analysisId: string | null;
  status: AnalysisStatus;
  progress: number; // 0..100
  stage: string;
  errorMessage: string | null;
}

export function mapAnalysisState(a: ApiAnalysis | null): MappedAnalysisState {
  if (!a) {
    return { analysisId: null, status: 'not_analyzed', progress: 0, stage: 'Not analyzed yet', errorMessage: null };
  }
  const pct = Math.max(0, Math.min(100, Math.round((a.progress ?? 0) * 100)));
  switch (a.status) {
    case 'queued':
      return {
        analysisId: a.id,
        status: 'queued',
        progress: pct,
        stage: 'Queued — waiting for the analysis worker',
        errorMessage: null,
      };
    case 'running':
      return {
        analysisId: a.id,
        status: 'running',
        progress: pct,
        stage: (a.stage && STAGE_LABELS[a.stage]) || a.stage || 'Analyzing audio',
        errorMessage: null,
      };
    case 'completed':
      return { analysisId: a.id, status: 'completed', progress: 100, stage: 'Analysis complete', errorMessage: null };
    default:
      return {
        analysisId: a.id,
        status: 'failed',
        progress: pct,
        stage: 'Analysis failed',
        errorMessage: a.error_message || 'The analysis failed. Please try again.',
      };
  }
}

// ---- Chords / notes / voicings ----

export function mapChord(c: ApiChord): ChordEvent {
  return {
    id: c.id,
    chordName: c.chord_name,
    root: c.root_note,
    bass: c.bass_note ?? c.root_note,
    quality: QUALITIES[c.chord_quality]?.label ?? c.chord_quality,
    tones: chordTones(c.root_note, c.chord_quality),
    startTime: c.start_time,
    endTime: c.end_time,
    confidence: c.confidence,
    uncertain: c.uncertain,
  };
}

export function mapVoicing(chordId: string, v: ApiVoicing): PianoVoicing {
  const toMidi = (notes: string[]) => notes.map(noteNameToMidi).filter((n): n is number => n !== null);
  return {
    chordId,
    voicingType: v.voicing_type,
    leftHandNotes: v.left_hand_notes,
    rightHandNotes: v.right_hand_notes,
    leftHandMidi: toMidi(v.left_hand_notes),
    rightHandMidi: toMidi(v.right_hand_notes),
  };
}

export function mapNote(n: ApiNote): TranscribedNote {
  return {
    id: n.id,
    noteName: n.note_name,
    octave: n.octave,
    midi: n.pitch,
    startTime: n.start_time,
    endTime: n.end_time,
    // The backend's hand is only an estimate and may be "unknown"; the UI needs one of two, so split at middle C.
    hand: n.estimated_hand === 'unknown' ? (n.pitch < 60 ? 'left' : 'right') : n.estimated_hand,
    velocity: Math.max(1, Math.min(127, Math.round(n.confidence * 127))),
  };
}

// ---- Songs ----

export function mapSongSummary(song: ApiSong, analysis: ApiAnalysis | null, chordCount: number): SongSummary {
  const state = mapAnalysisState(analysis);
  return {
    id: song.id,
    title: titleFor(song),
    format: formatFor(song.audio_format),
    duration: song.duration,
    fileSizeBytes: song.size_bytes,
    uploadedAt: song.created_at,
    coverUrl: coverFor(song.id),
    status: state.status,
    progress: state.progress,
    stage: state.stage,
    errorMessage: state.errorMessage,
    tempoBpm: analysis?.tempo ? Math.round(analysis.tempo) : null,
    keySignature: analysis?.estimated_key ?? null,
    chordCount,
  };
}

export function mapSongRecord(
  song: ApiSong,
  analysis: ApiAnalysis | null,
  chords: ApiChord[],
  notes: ApiNote[]
): SongRecord {
  const state = mapAnalysisState(analysis);
  const format = formatFor(song.audio_format);

  let mapped: SongAnalysis | null = null;
  if (analysis && state.status === 'completed') {
    mapped = {
      tempoBpm: analysis.tempo ? Math.round(analysis.tempo) : null,
      keySignature: analysis.estimated_key ?? null,
      chords: chords.map(mapChord),
      transcribedNotes: notes.map(mapNote),
      voicings: chords.filter((c) => c.voicing).map((c) => mapVoicing(c.id, c.voicing as ApiVoicing)),
    };
  }

  return {
    id: song.id,
    title: titleFor(song),
    format,
    mimeType: MEDIA_TYPES[format],
    duration: song.duration,
    fileSizeBytes: song.size_bytes,
    uploadedAt: song.created_at,
    coverUrl: coverFor(song.id),
    status: state.status,
    progress: state.progress,
    stage: state.stage,
    errorMessage: state.errorMessage,
    audioUrl: `/api/songs/${song.id}/audio`,
    analysisId: state.analysisId,
    analysis: mapped,
  };
}
