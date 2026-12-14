import fs from 'fs';
import path from 'path';
import type {
  AudioFormat,
  ChordEvent,
  PianoVoicing,
  SongAnalysis,
  SongRecord,
  SongSummary,
  TranscribedNote,
} from './types.ts';
import { synthesizeNotesToWav } from './audioSynth.ts';
import { analyzeAudioWithGemini, parsePitchStringToMidi } from './geminiAnalyzer.ts';

interface InternalSong extends SongRecord {
  filePath?: string;
  wavBuffer?: Buffer;
}

const UPLOAD_DIR = '/tmp/keychord-uploads';
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const COVER_IMAGES = [
  '/src/assets/images/cover_nocturne_1796912910282.jpg',
  '/src/assets/images/cover_electric_soul_1796912911262.jpg',
  '/src/assets/images/cover_acoustic_drift_1796912912045.jpg',
];

function buildReferenceSong1(): InternalSong {
  const chords: ChordEvent[] = [
    { id: 'c-1', chordName: 'Dm9', root: 'D', bass: 'D', quality: 'Minor 9th', tones: ['D', 'F', 'A', 'C', 'E'], startTime: 0, endTime: 4, confidence: 0.96, uncertain: false },
    { id: 'c-2', chordName: 'G13', root: 'G', bass: 'G', quality: 'Dominant 13th', tones: ['G', 'B', 'D', 'F', 'E'], startTime: 4, endTime: 8, confidence: 0.91, uncertain: false },
    { id: 'c-3', chordName: 'Cmaj9', root: 'C', bass: 'C', quality: 'Major 9th', tones: ['C', 'E', 'G', 'B', 'D'], startTime: 8, endTime: 12, confidence: 0.95, uncertain: false },
    { id: 'c-4', chordName: 'A7alt', root: 'A', bass: 'A', quality: 'Altered Dominant', tones: ['A', 'C#', 'G', 'Bb', 'F'], startTime: 12, endTime: 16, confidence: 0.68, uncertain: true },
    { id: 'c-5', chordName: 'Dm9', root: 'D', bass: 'D', quality: 'Minor 9th', tones: ['D', 'F', 'A', 'C', 'E'], startTime: 16, endTime: 20, confidence: 0.94, uncertain: false },
    { id: 'c-6', chordName: 'G7sus4', root: 'G', bass: 'G', quality: 'Suspended 7th', tones: ['G', 'C', 'D', 'F'], startTime: 20, endTime: 24, confidence: 0.89, uncertain: false },
  ];

  const voicings: PianoVoicing[] = [
    { chordId: 'c-1', voicingType: 'Rootless Type A', leftHandNotes: ['D2', 'D3'], rightHandNotes: ['F4', 'A4', 'C5', 'E5'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c-2', voicingType: 'Quartal Dominant 13', leftHandNotes: ['G2', 'F3'], rightHandNotes: ['B3', 'E4', 'A4', 'D5'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c-3', voicingType: 'Open Major 9th', leftHandNotes: ['C2', 'G2'], rightHandNotes: ['E4', 'B4', 'D5', 'G5'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c-4', voicingType: 'Tritone Shell + b13', leftHandNotes: ['A2', 'G3'], rightHandNotes: ['C#4', 'F4', 'Bb4', 'E5'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c-5', voicingType: 'Rootless Type A', leftHandNotes: ['D2', 'A2'], rightHandNotes: ['F4', 'C5', 'E5', 'A5'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c-6', voicingType: 'So-What Suspended', leftHandNotes: ['G2', 'F3'], rightHandNotes: ['C4', 'D4', 'G4', 'A4'], leftHandMidi: [], rightHandMidi: [] },
  ].map((v) => ({
    ...v,
    leftHandMidi: v.leftHandNotes.map(parsePitchStringToMidi),
    rightHandMidi: v.rightHandNotes.map(parsePitchStringToMidi),
  }));

  const transcribedNotes: TranscribedNote[] = [];
  let noteCounter = 1;
  chords.forEach((chord, idx) => {
    const v = voicings[idx];
    v.leftHandNotes.forEach((n, ni) => {
      const m = parsePitchStringToMidi(n);
      const name = n.replace(/[0-9-]/g, '');
      const oct = Number.parseInt(n.replace(/[^0-9-]/g, ''), 10) || 3;
      transcribedNotes.push({
        id: `n1-${noteCounter++}`,
        noteName: name,
        octave: oct,
        midi: m,
        startTime: chord.startTime + ni * 0.15,
        endTime: chord.endTime - 0.15,
        hand: 'left',
        velocity: 86,
      });
    });
    v.rightHandNotes.forEach((n, ni) => {
      const m = parsePitchStringToMidi(n);
      const name = n.replace(/[0-9-]/g, '');
      const oct = Number.parseInt(n.replace(/[^0-9-]/g, ''), 10) || 4;
      const offset = ni * 0.45;
      transcribedNotes.push({
        id: `n1-${noteCounter++}`,
        noteName: name,
        octave: oct,
        midi: m,
        startTime: Math.min(chord.endTime - 0.5, chord.startTime + offset),
        endTime: chord.endTime - 0.1,
        hand: 'right',
        velocity: 78 + (ni % 3) * 6,
      });
    });
  });

  const duration = 24;
  const wavBuffer = synthesizeNotesToWav(transcribedNotes, duration);
  return {
    id: 'song-midnight-rhodes',
    title: 'Midnight Rhodes in C',
    artist: 'Studio Reference Session',
    format: 'WAV',
    mimeType: 'audio/wav',
    duration,
    fileSizeBytes: wavBuffer.length,
    uploadedAt: '2026-12-08T18:20:00.000Z',
    coverUrl: COVER_IMAGES[1],
    status: 'completed',
    progress: 100,
    stage: 'Analysis complete',
    errorMessage: null,
    audioUrl: '/api/songs/song-midnight-rhodes/audio',
    isDemo: true,
    wavBuffer,
    analysis: {
      tempoBpm: 92,
      keySignature: 'C Major',
      chords,
      transcribedNotes,
      voicings,
    },
  };
}

function buildReferenceSong2(): InternalSong {
  const chords: ChordEvent[] = [
    { id: 'c2-1', chordName: 'Fmaj7', root: 'F', bass: 'F', quality: 'Major 7th', tones: ['F', 'A', 'C', 'E'], startTime: 0, endTime: 4, confidence: 0.97, uncertain: false },
    { id: 'c2-2', chordName: 'Em7', root: 'E', bass: 'E', quality: 'Minor 7th', tones: ['E', 'G', 'B', 'D'], startTime: 4, endTime: 8, confidence: 0.93, uncertain: false },
    { id: 'c2-3', chordName: 'Dm9', root: 'D', bass: 'D', quality: 'Minor 9th', tones: ['D', 'F', 'A', 'C', 'E'], startTime: 8, endTime: 12, confidence: 0.92, uncertain: false },
    { id: 'c2-4', chordName: 'C/E', root: 'C', bass: 'E', quality: 'Major 1st Inversion', tones: ['C', 'E', 'G'], startTime: 12, endTime: 16, confidence: 0.69, uncertain: true },
    { id: 'c2-5', chordName: 'Bbmaj7', root: 'Bb', bass: 'Bb', quality: 'Major 7th', tones: ['Bb', 'D', 'F', 'A'], startTime: 16, endTime: 20, confidence: 0.94, uncertain: false },
  ];

  const voicings: PianoVoicing[] = [
    { chordId: 'c2-1', voicingType: 'Spread Major 7th', leftHandNotes: ['F2', 'C3'], rightHandNotes: ['A3', 'E4', 'G4', 'C5'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c2-2', voicingType: 'Drop-2 Minor 7th', leftHandNotes: ['E2', 'B2'], rightHandNotes: ['G3', 'D4', 'G4', 'B4'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c2-3', voicingType: 'Neo-Soul Minor 9', leftHandNotes: ['D2', 'A2'], rightHandNotes: ['F3', 'C4', 'E4', 'A4'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c2-4', voicingType: 'Slash Inversion Triad', leftHandNotes: ['E2', 'E3'], rightHandNotes: ['G3', 'C4', 'E4', 'G4'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c2-5', voicingType: 'Lydian Open Voicing', leftHandNotes: ['Bb1', 'F2'], rightHandNotes: ['D4', 'A4', 'C5', 'F5'], leftHandMidi: [], rightHandMidi: [] },
  ].map((v) => ({
    ...v,
    leftHandMidi: v.leftHandNotes.map(parsePitchStringToMidi),
    rightHandMidi: v.rightHandNotes.map(parsePitchStringToMidi),
  }));

  const transcribedNotes: TranscribedNote[] = [];
  let noteCounter = 1;
  chords.forEach((chord, idx) => {
    const v = voicings[idx];
    v.leftHandNotes.forEach((n, ni) => {
      transcribedNotes.push({
        id: `n2-${noteCounter++}`,
        noteName: n.replace(/[0-9-]/g, ''),
        octave: Number.parseInt(n.replace(/[^0-9-]/g, ''), 10) || 2,
        midi: parsePitchStringToMidi(n),
        startTime: chord.startTime + ni * 0.2,
        endTime: chord.endTime - 0.15,
        hand: 'left',
        velocity: 84,
      });
    });
    v.rightHandNotes.forEach((n, ni) => {
      transcribedNotes.push({
        id: `n2-${noteCounter++}`,
        noteName: n.replace(/[0-9-]/g, ''),
        octave: Number.parseInt(n.replace(/[^0-9-]/g, ''), 10) || 4,
        midi: parsePitchStringToMidi(n),
        startTime: chord.startTime + ni * 0.4,
        endTime: chord.endTime - 0.12,
        hand: 'right',
        velocity: 80,
      });
    });
  });

  const duration = 20;
  const wavBuffer = synthesizeNotesToWav(transcribedNotes, duration);
  return {
    id: 'song-velvet-nocturne',
    title: 'Velvet Nocturne',
    artist: 'Acoustic Trio Etude',
    format: 'WAV',
    mimeType: 'audio/wav',
    duration,
    fileSizeBytes: wavBuffer.length,
    uploadedAt: '2026-12-09T11:45:00.000Z',
    coverUrl: COVER_IMAGES[0],
    status: 'completed',
    progress: 100,
    stage: 'Analysis complete',
    errorMessage: null,
    audioUrl: '/api/songs/song-velvet-nocturne/audio',
    isDemo: true,
    wavBuffer,
    analysis: {
      tempoBpm: 76,
      keySignature: 'F Major',
      chords,
      transcribedNotes,
      voicings,
    },
  };
}

function buildReferenceSong3(): InternalSong {
  const chords: ChordEvent[] = [
    { id: 'c3-1', chordName: 'Am9', root: 'A', bass: 'A', quality: 'Minor 9th', tones: ['A', 'C', 'E', 'G', 'B'], startTime: 0, endTime: 4, confidence: 0.95, uncertain: false },
    { id: 'c3-2', chordName: 'Fmaj7#11', root: 'F', bass: 'F', quality: 'Major 7th #11', tones: ['F', 'A', 'C', 'E', 'B'], startTime: 4, endTime: 8, confidence: 0.87, uncertain: false },
    { id: 'c3-3', chordName: 'Cmaj7', root: 'C', bass: 'C', quality: 'Major 7th', tones: ['C', 'E', 'G', 'B'], startTime: 8, endTime: 12, confidence: 0.94, uncertain: false },
    { id: 'c3-4', chordName: 'G6/B', root: 'G', bass: 'B', quality: 'Major 6th 1st Inversion', tones: ['G', 'B', 'D', 'E'], startTime: 12, endTime: 16, confidence: 0.71, uncertain: true },
  ];

  const voicings: PianoVoicing[] = [
    { chordId: 'c3-1', voicingType: 'Bill Evans Minor 9', leftHandNotes: ['A2', 'G3'], rightHandNotes: ['C4', 'E4', 'B4', 'D5'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c3-2', voicingType: 'Lydian #11 Spread', leftHandNotes: ['F2', 'C3'], rightHandNotes: ['A3', 'E4', 'B4', 'C5'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c3-3', voicingType: 'Close Root Position', leftHandNotes: ['C2', 'G2'], rightHandNotes: ['E4', 'G4', 'B4', 'E5'], leftHandMidi: [], rightHandMidi: [] },
    { chordId: 'c3-4', voicingType: 'Gospel Passing Inversion', leftHandNotes: ['B2', 'G3'], rightHandNotes: ['D4', 'E4', 'G4', 'B4'], leftHandMidi: [], rightHandMidi: [] },
  ].map((v) => ({
    ...v,
    leftHandMidi: v.leftHandNotes.map(parsePitchStringToMidi),
    rightHandMidi: v.rightHandNotes.map(parsePitchStringToMidi),
  }));

  const transcribedNotes: TranscribedNote[] = [];
  let noteCounter = 1;
  chords.forEach((chord, idx) => {
    const v = voicings[idx];
    v.leftHandNotes.forEach((n, ni) => {
      transcribedNotes.push({
        id: `n3-${noteCounter++}`,
        noteName: n.replace(/[0-9-]/g, ''),
        octave: Number.parseInt(n.replace(/[^0-9-]/g, ''), 10) || 2,
        midi: parsePitchStringToMidi(n),
        startTime: chord.startTime + ni * 0.25,
        endTime: chord.endTime - 0.15,
        hand: 'left',
        velocity: 85,
      });
    });
    v.rightHandNotes.forEach((n, ni) => {
      transcribedNotes.push({
        id: `n3-${noteCounter++}`,
        noteName: n.replace(/[0-9-]/g, ''),
        octave: Number.parseInt(n.replace(/[^0-9-]/g, ''), 10) || 4,
        midi: parsePitchStringToMidi(n),
        startTime: chord.startTime + ni * 0.35,
        endTime: chord.endTime - 0.12,
        hand: 'right',
        velocity: 82,
      });
    });
  });

  const duration = 16;
  const wavBuffer = synthesizeNotesToWav(transcribedNotes, duration);
  return {
    id: 'song-glass-horizon',
    title: 'Glass Horizon',
    artist: 'Studio Piano Sketch',
    format: 'WAV',
    mimeType: 'audio/wav',
    duration,
    fileSizeBytes: wavBuffer.length,
    uploadedAt: '2026-12-10T04:10:00.000Z',
    coverUrl: COVER_IMAGES[2],
    status: 'completed',
    progress: 100,
    stage: 'Analysis complete',
    errorMessage: null,
    audioUrl: '/api/songs/song-glass-horizon/audio',
    isDemo: true,
    wavBuffer,
    analysis: {
      tempoBpm: 104,
      keySignature: 'A Minor',
      chords,
      transcribedNotes,
      voicings,
    },
  };
}

class SongStore {
  private songs = new Map<string, InternalSong>();
  private coverIndex = 0;

  constructor() {
    const seeds = [buildReferenceSong1(), buildReferenceSong2(), buildReferenceSong3()];
    for (const song of seeds) {
      this.songs.set(song.id, song);
    }
  }

  private toSummary(s: InternalSong): SongSummary {
    return {
      id: s.id,
      title: s.title,
      artist: s.artist,
      format: s.format,
      duration: s.duration,
      fileSizeBytes: s.fileSizeBytes,
      uploadedAt: s.uploadedAt,
      coverUrl: s.coverUrl,
      status: s.status,
      progress: s.progress,
      stage: s.stage,
      errorMessage: s.errorMessage,
      tempoBpm: s.analysis?.tempoBpm ?? null,
      keySignature: s.analysis?.keySignature ?? null,
      chordCount: s.analysis?.chords.length ?? 0,
      isDemo: s.isDemo,
    };
  }

  private toPublicRecord(s: InternalSong): SongRecord {
    const { filePath: _fp, wavBuffer: _wb, ...rest } = s;
    return rest;
  }

  listSummaries(): SongSummary[] {
    return Array.from(this.songs.values())
      .sort((a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime())
      .map((s) => this.toSummary(s));
  }

  getSong(id: string): SongRecord | null {
    const song = this.songs.get(id);
    return song ? this.toPublicRecord(song) : null;
  }

  getAudioSource(id: string): { buffer?: Buffer; filePath?: string; mimeType: string; size: number } | null {
    const song = this.songs.get(id);
    if (!song) return null;
    if (song.wavBuffer) {
      return { buffer: song.wavBuffer, mimeType: song.mimeType, size: song.wavBuffer.length };
    }
    if (song.filePath && fs.existsSync(song.filePath)) {
      const stat = fs.statSync(song.filePath);
      return { filePath: song.filePath, mimeType: song.mimeType, size: stat.size };
    }
    return null;
  }

  createUploadedSong(params: {
    title: string;
    format: AudioFormat;
    mimeType: string;
    duration: number;
    fileSizeBytes: number;
    tempFilePath: string;
  }): SongRecord {
    const id = `song-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const destPath = path.join(UPLOAD_DIR, `${id}.${params.format.toLowerCase()}`);
    fs.renameSync(params.tempFilePath, destPath);

    const coverUrl = COVER_IMAGES[this.coverIndex % COVER_IMAGES.length];
    this.coverIndex += 1;

    const record: InternalSong = {
      id,
      title: params.title,
      artist: 'Uploaded Audio',
      format: params.format,
      mimeType: params.mimeType,
      duration: params.duration > 0 ? params.duration : 60,
      fileSizeBytes: params.fileSizeBytes,
      uploadedAt: new Date().toISOString(),
      coverUrl,
      status: 'queued',
      progress: 8,
      stage: 'Queued for harmonic analysis',
      errorMessage: null,
      audioUrl: `/api/songs/${id}/audio`,
      filePath: destPath,
      analysis: null,
    };

    this.songs.set(id, record);
    void this.runAnalysis(id);
    return this.toPublicRecord(record);
  }

  async runAnalysis(id: string): Promise<void> {
    const song = this.songs.get(id);
    if (!song) return;
    if (song.isDemo && song.analysis) {
      song.status = 'completed';
      song.progress = 100;
      song.stage = 'Analysis complete';
      song.errorMessage = null;
      return;
    }

    if (!song.filePath || !fs.existsSync(song.filePath)) {
      song.status = 'failed';
      song.progress = 0;
      song.stage = 'Audio source missing';
      song.errorMessage = 'Uploaded audio file could not be located on the server.';
      return;
    }

    song.status = 'running';
    song.progress = 16;
    song.stage = 'Decoding waveform & initializing AI engine';
    song.errorMessage = null;

    try {
      const analysis = await analyzeAudioWithGemini(
        song.filePath,
        song.mimeType,
        song.duration,
        (progress, stage) => {
          const current = this.songs.get(id);
          if (current) {
            current.progress = progress;
            current.stage = stage;
          }
        }
      );

      const current = this.songs.get(id);
      if (!current) return;
      current.analysis = analysis;
      current.status = 'completed';
      current.progress = 100;
      current.stage = 'Analysis complete';
      current.errorMessage = null;
    } catch (err) {
      const current = this.songs.get(id);
      if (!current) return;
      current.status = 'failed';
      current.progress = 0;
      current.stage = 'Analysis failed';
      current.errorMessage =
        err instanceof Error ? err.message : 'Unexpected error while analyzing audio file.';
    }
  }

  deleteSong(id: string): boolean {
    const song = this.songs.get(id);
    if (!song) return false;
    if (song.filePath && fs.existsSync(song.filePath)) {
      try {
        fs.unlinkSync(song.filePath);
      } catch {
        // Ignore cleanup errors
      }
    }
    return this.songs.delete(id);
  }
}

export const songStore = new SongStore();
