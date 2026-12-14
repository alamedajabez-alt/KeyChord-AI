import type { AccidentalPreference, AnalysisStatus } from '../types/music';

const SHARP_NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NOTES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];

const ENHARMONIC_TO_FLAT: Record<string, string> = {
  'C#': 'Db',
  'D#': 'Eb',
  'F#': 'Gb',
  'G#': 'Ab',
  'A#': 'Bb',
};

const ENHARMONIC_TO_SHARP: Record<string, string> = {
  Db: 'C#',
  Eb: 'D#',
  Gb: 'F#',
  Ab: 'G#',
  Bb: 'A#',
};

export function formatNoteName(note: string, pref: AccidentalPreference): string {
  const clean = note.trim();
  if (pref === 'auto') return clean;
  if (pref === 'flats') return ENHARMONIC_TO_FLAT[clean] ?? clean;
  return ENHARMONIC_TO_SHARP[clean] ?? clean;
}

export function formatPitchWithOctave(pitch: string, pref: AccidentalPreference): string {
  const match = pitch.trim().match(/^([A-Ga-g][#b]?)(-?\d)$/);
  if (!match) return pitch;
  const notePart = match[1].charAt(0).toUpperCase() + match[1].slice(1);
  return `${formatNoteName(notePart, pref)}${match[2]}`;
}

export function formatChordSymbol(symbol: string, pref: AccidentalPreference): string {
  if (pref === 'auto') return symbol;
  return symbol.replace(/\b([A-G][#b])/g, (m) => formatNoteName(m, pref));
}

export function midiToNoteLabel(midi: number, pref: AccidentalPreference): { note: string; octave: number; full: string } {
  const pitchClass = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const note = pref === 'flats' ? FLAT_NOTES[pitchClass] : SHARP_NOTES[pitchClass];
  return { note, octave, full: `${note}${octave}` };
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function formatTimestampPrecise(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00.0';
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${mins}:${whole.toString().padStart(2, '0')}.${tenths}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function formatUploadDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return 'Recent';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatStatus(status: AnalysisStatus): string {
  if (status === 'not_analyzed') return 'Not analyzed';
  return status.charAt(0).toUpperCase() + status.slice(1);
}
