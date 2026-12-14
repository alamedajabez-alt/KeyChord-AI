import fs from 'fs';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import type { ChordEvent, PianoVoicing, SongAnalysis, TranscribedNote } from './types.ts';

const NOTE_NAMES_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_TO_SHARP: Record<string, string> = {
  Db: 'C#',
  Eb: 'D#',
  Gb: 'F#',
  Ab: 'G#',
  Bb: 'A#',
  Cb: 'B',
  Fb: 'E',
};

export function noteToMidi(noteName: string, octave: number): number {
  const clean = noteName.trim().replace('♯', '#').replace('♭', 'b');
  const normalized = FLAT_TO_SHARP[clean] ?? clean;
  const idx = NOTE_NAMES_SHARP.indexOf(normalized);
  if (idx === -1) return 60;
  return (octave + 1) * 12 + idx;
}

export function parsePitchStringToMidi(pitch: string): number {
  const match = pitch.trim().match(/^([A-Ga-g][#b♯♭]?)(-?\d)$/);
  if (!match) return 60;
  const note = match[1].charAt(0).toUpperCase() + match[1].slice(1);
  const octave = Number.parseInt(match[2], 10);
  return noteToMidi(note, octave);
}

interface RawGeminiAnalysis {
  tempoBpm?: number;
  keySignature?: string;
  chords?: Array<{
    chordName: string;
    root: string;
    bass: string;
    quality: string;
    tones: string[];
    startTime: number;
    endTime: number;
    confidence: number;
    uncertain: boolean;
  }>;
  transcribedNotes?: Array<{
    noteName: string;
    octave: number;
    midi: number;
    startTime: number;
    endTime: number;
    hand: string;
    velocity: number;
  }>;
  voicings?: Array<{
    chordIndex: number;
    voicingType: string;
    leftHandNotes: string[];
    rightHandNotes: string[];
  }>;
}

export async function analyzeAudioWithGemini(
  filePath: string,
  mimeType: string,
  durationHintSec: number,
  onProgress?: (progress: number, stage: string) => void
): Promise<SongAnalysis> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in environment secrets.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  onProgress?.(28, 'Reading audio stream for harmonic analysis');
  const stats = fs.statSync(filePath);
  const maxDuration = durationHintSec > 0 ? durationHintSec : 180;

  let audioPart: { inlineData: { mimeType: string; data: string } } | { fileData: { mimeType: string; fileUri: string } };

  if (stats.size <= 14 * 1024 * 1024) {
    const fileBuffer = fs.readFileSync(filePath);
    audioPart = {
      inlineData: {
        mimeType,
        data: fileBuffer.toString('base64'),
      },
    };
  } else {
    onProgress?.(38, 'Uploading high-resolution audio to analysis engine');
    const uploaded = await ai.files.upload({
      file: filePath,
      config: { mimeType },
    });
    if (!uploaded.uri) {
      throw new Error('Failed to stage large audio file for analysis.');
    }
    audioPart = {
      fileData: {
        mimeType,
        fileUri: uploaded.uri,
      },
    };
  }

  onProgress?.(55, 'Extracting chord progression and harmonic tones');

  const prompt = `Analyze this audio recording carefully as an expert music transcriptionist and pianist.
The estimated track duration is ${maxDuration.toFixed(1)} seconds.
Return accurate, musically coherent:
1. Estimated tempo in BPM (tempoBpm) and overall keySignature (e.g. "F Major", "D Minor").
2. Timestamped chord progression covering the recording from 0 seconds up to ${maxDuration.toFixed(1)} seconds without gaps or overlaps. For each chord include:
   - chordName (standard jazz/pop symbol like "Dm9", "G13", "Cmaj7", "F/A")
   - root (e.g. "D")
   - bass (e.g. "D" or slash bass note)
   - quality (e.g. "Minor 9th", "Dominant 13th", "Major 7th")
   - tones (pitch classes without octave, e.g. ["D", "F", "A", "C", "E"])
   - startTime and endTime in seconds
   - confidence between 0.45 and 0.99
   - uncertain (true if confidence < 0.72 or harmonically ambiguous)
3. Transcribed individual notes (between 16 and 60 key melodic/bass/harmony notes across the track) with noteName (without octave, e.g. "F#"), octave (2-6), midi (36-96), startTime, endTime, hand ("left" for bass/lower accompaniment, "right" for melody/upper harmony), and velocity (45-115).
4. Suggested piano voicings corresponding by chordIndex (0-based index into chords array), with voicingType (e.g. "Rootless Type A", "Shell Voicing", "Drop-2 Spread", "Open Triad"), leftHandNotes (with octaves like ["D3", "C4"]), and rightHandNotes (with octaves like ["F4", "A4", "E5"]).`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [audioPart, { text: prompt }],
    },
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          tempoBpm: { type: Type.NUMBER },
          keySignature: { type: Type.STRING },
          chords: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                chordName: { type: Type.STRING },
                root: { type: Type.STRING },
                bass: { type: Type.STRING },
                quality: { type: Type.STRING },
                tones: { type: Type.ARRAY, items: { type: Type.STRING } },
                startTime: { type: Type.NUMBER },
                endTime: { type: Type.NUMBER },
                confidence: { type: Type.NUMBER },
                uncertain: { type: Type.BOOLEAN },
              },
              required: ['chordName', 'root', 'bass', 'tones', 'startTime', 'endTime', 'confidence', 'uncertain'],
            },
          },
          transcribedNotes: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                noteName: { type: Type.STRING },
                octave: { type: Type.INTEGER },
                midi: { type: Type.INTEGER },
                startTime: { type: Type.NUMBER },
                endTime: { type: Type.NUMBER },
                hand: { type: Type.STRING },
                velocity: { type: Type.INTEGER },
              },
              required: ['noteName', 'octave', 'midi', 'startTime', 'endTime', 'hand'],
            },
          },
          voicings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                chordIndex: { type: Type.INTEGER },
                voicingType: { type: Type.STRING },
                leftHandNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
                rightHandNotes: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['chordIndex', 'voicingType', 'leftHandNotes', 'rightHandNotes'],
            },
          },
        },
        required: ['tempoBpm', 'keySignature', 'chords', 'transcribedNotes', 'voicings'],
      },
    },
  });

  onProgress?.(85, 'Structuring piano voicings and timeline');

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('The AI analysis engine returned an empty response.');
  }

  let parsed: RawGeminiAnalysis;
  try {
    parsed = JSON.parse(rawText) as RawGeminiAnalysis;
  } catch {
    throw new Error('Could not parse structured harmonic data from AI response.');
  }

  const rawChords = Array.isArray(parsed.chords) ? parsed.chords : [];
  if (rawChords.length === 0) {
    throw new Error('No chord events could be detected in this audio file.');
  }

  const chords: ChordEvent[] = rawChords
    .map((c, idx) => {
      const startTime = Math.max(0, Number(c.startTime) || 0);
      const endTime = Math.max(startTime + 0.25, Math.min(maxDuration, Number(c.endTime) || startTime + 2));
      const confidence = Math.max(0.1, Math.min(0.99, Number(c.confidence) || 0.8));
      return {
        id: `chord-${idx + 1}`,
        chordName: c.chordName || 'C',
        root: c.root || 'C',
        bass: c.bass || c.root || 'C',
        quality: c.quality || 'Triad',
        tones: Array.isArray(c.tones) && c.tones.length > 0 ? c.tones : [c.root || 'C'],
        startTime: Number(startTime.toFixed(2)),
        endTime: Number(endTime.toFixed(2)),
        confidence: Number(confidence.toFixed(2)),
        uncertain: Boolean(c.uncertain) || confidence < 0.72,
      };
    })
    .sort((a, b) => a.startTime - b.startTime);

  const rawNotes = Array.isArray(parsed.transcribedNotes) ? parsed.transcribedNotes : [];
  const transcribedNotes: TranscribedNote[] = rawNotes
    .map((n, idx) => {
      const octave = Math.max(1, Math.min(7, Number(n.octave) || 4));
      const noteName = (n.noteName || 'C').replace(/[0-9]/g, '');
      const computedMidi = noteToMidi(noteName, octave);
      const midi = n.midi >= 21 && n.midi <= 108 ? n.midi : computedMidi;
      const startTime = Math.max(0, Number(n.startTime) || 0);
      const endTime = Math.max(startTime + 0.15, Math.min(maxDuration, Number(n.endTime) || startTime + 0.75));
      return {
        id: `note-${idx + 1}`,
        noteName,
        octave,
        midi,
        startTime: Number(startTime.toFixed(2)),
        endTime: Number(endTime.toFixed(2)),
        hand: n.hand === 'left' ? ('left' as const) : ('right' as const),
        velocity: Math.max(30, Math.min(127, Number(n.velocity) || 82)),
      };
    })
    .sort((a, b) => a.startTime - b.startTime);

  const rawVoicings = Array.isArray(parsed.voicings) ? parsed.voicings : [];
  const voicings: PianoVoicing[] = chords.map((chord, idx) => {
    const matched = rawVoicings.find((v) => v.chordIndex === idx) ?? rawVoicings[idx];
    const leftHandNotes =
      matched && Array.isArray(matched.leftHandNotes) && matched.leftHandNotes.length > 0
        ? matched.leftHandNotes
        : [`${chord.bass}2`, `${chord.root}3`];
    const rightHandNotes =
      matched && Array.isArray(matched.rightHandNotes) && matched.rightHandNotes.length > 0
        ? matched.rightHandNotes
        : chord.tones.slice(0, 4).map((t) => `${t}4`);

    return {
      chordId: chord.id,
      voicingType: matched?.voicingType || 'Standard Keyboard Voicing',
      leftHandNotes,
      rightHandNotes,
      leftHandMidi: leftHandNotes.map(parsePitchStringToMidi),
      rightHandMidi: rightHandNotes.map(parsePitchStringToMidi),
    };
  });

  return {
    tempoBpm: parsed.tempoBpm ? Math.round(parsed.tempoBpm) : null,
    keySignature: parsed.keySignature || null,
    chords,
    transcribedNotes,
    voicings,
  };
}
