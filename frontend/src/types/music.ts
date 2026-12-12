export type AudioFormat = 'MP3' | 'WAV' | 'M4A' | 'FLAC';

export type AnalysisStatus = 'queued' | 'running' | 'completed' | 'failed';

export type HandAssignment = 'left' | 'right';

export type AccidentalPreference = 'auto' | 'sharps' | 'flats';

export type NotationStyle = 'standard' | 'explicit';

export type PlaybackSpeed = 0.5 | 0.75 | 1 | 1.25;

export interface ChordEvent {
  id: string;
  chordName: string;
  root: string;
  bass: string;
  quality: string;
  tones: string[];
  startTime: number;
  endTime: number;
  confidence: number;
  uncertain: boolean;
}

export interface TranscribedNote {
  id: string;
  noteName: string;
  octave: number;
  midi: number;
  startTime: number;
  endTime: number;
  hand: HandAssignment;
  velocity: number;
}

export interface PianoVoicing {
  chordId: string;
  voicingType: string;
  leftHandNotes: string[];
  rightHandNotes: string[];
  leftHandMidi: number[];
  rightHandMidi: number[];
}

export interface SongAnalysis {
  tempoBpm: number | null;
  keySignature: string | null;
  chords: ChordEvent[];
  transcribedNotes: TranscribedNote[];
  voicings: PianoVoicing[];
}

export interface SongRecord {
  id: string;
  title: string;
  artist?: string;
  format: AudioFormat;
  mimeType: string;
  duration: number;
  fileSizeBytes: number;
  uploadedAt: string;
  coverUrl: string;
  status: AnalysisStatus;
  progress: number;
  stage: string;
  errorMessage: string | null;
  audioUrl: string;
  isDemo?: boolean;
  analysis: SongAnalysis | null;
}

export interface SongSummary {
  id: string;
  title: string;
  artist?: string;
  format: AudioFormat;
  duration: number;
  fileSizeBytes: number;
  uploadedAt: string;
  coverUrl: string;
  status: AnalysisStatus;
  progress: number;
  stage: string;
  errorMessage: string | null;
  tempoBpm: number | null;
  keySignature: string | null;
  chordCount: number;
  isDemo?: boolean;
}

/** The signed-in account as the server describes it. Identity is decided by the server session, never by this object. */
export interface AuthUser {
  id: string;
  name: string;
  email: string;
}

export interface HealthResponse {
  status: string;
  service?: string;
}

export interface AppSettings {
  accidentalPreference: AccidentalPreference;
  notationStyle: NotationStyle;
}
