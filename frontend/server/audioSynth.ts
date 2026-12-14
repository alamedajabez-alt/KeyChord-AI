import type { TranscribedNote } from './types.ts';

const SAMPLE_RATE = 22050;

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

/**
 * Synthesizes a warm electric/acoustic piano WAV buffer directly from transcribed notes
 * so pre-loaded studio tracks play authentic harmonic audio synchronized with the timeline.
 */
export function synthesizeNotesToWav(notes: TranscribedNote[], durationSec: number): Buffer {
  const numSamples = Math.max(1, Math.floor(durationSec * SAMPLE_RATE));
  const mix = new Float32Array(numSamples);

  for (const note of notes) {
    const startIdx = Math.max(0, Math.floor(note.startTime * SAMPLE_RATE));
    const endIdx = Math.min(numSamples, Math.floor(note.endTime * SAMPLE_RATE));
    if (endIdx <= startIdx) continue;

    const freq = midiToFreq(note.midi);
    const velGain = (note.velocity / 127) * (note.hand === 'left' ? 0.24 : 0.16);
    const noteDur = (endIdx - startIdx) / SAMPLE_RATE;

    for (let i = startIdx; i < endIdx; i++) {
      const t = (i - startIdx) / SAMPLE_RATE;
      const attack = Math.min(1, t / 0.014);
      const decay = Math.exp(-t * (note.hand === 'left' ? 1.35 : 1.85));
      const releaseTail = Math.min(1, (noteDur - t) / 0.045);
      const env = attack * decay * releaseTail;

      // Fundamental + warm 2nd harmonic + gentle bell 3rd harmonic
      const sample =
        Math.sin(2 * Math.PI * freq * t) * 0.72 +
        Math.sin(2 * Math.PI * freq * 2 * t) * 0.21 * Math.exp(-t * 2.4) +
        Math.sin(2 * Math.PI * freq * 3 * t) * 0.07 * Math.exp(-t * 5.0);

      mix[i] += sample * velGain * env;
    }
  }

  // Soft limiter to prevent clipping on dense chord voicings
  let maxPeak = 0.01;
  for (let i = 0; i < numSamples; i++) {
    const abs = Math.abs(mix[i]);
    if (abs > maxPeak) maxPeak = abs;
  }
  const norm = maxPeak > 0.88 ? 0.88 / maxPeak : 1;

  const dataByteLength = numSamples * 2;
  const buffer = Buffer.alloc(44 + dataByteLength);

  // RIFF header
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataByteLength, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16); // PCM chunk size
  buffer.writeUInt16LE(1, 20); // PCM format
  buffer.writeUInt16LE(1, 22); // Mono
  buffer.writeUInt32LE(SAMPLE_RATE, 24);
  buffer.writeUInt32LE(SAMPLE_RATE * 2, 28);
  buffer.writeUInt16LE(2, 32); // Block align
  buffer.writeUInt16LE(16, 34); // Bits per sample
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataByteLength, 40);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, mix[i] * norm));
    buffer.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }

  return buffer;
}
