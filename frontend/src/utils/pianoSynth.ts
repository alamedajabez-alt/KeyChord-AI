class PianoSynthEngine {
  private ctx: AudioContext | null = null;

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  playNote(midi: number, durationSec = 0.85, gainLevel = 0.16): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);

    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(gainLevel, now + 0.012);
    masterGain.gain.exponentialRampToValueAtTime(0.0008, now + durationSec);
    masterGain.connect(ctx.destination);

    // Warm electric/acoustic piano tone using dual oscillators + soft lowpass
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(4800, freq * 5.2), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(400, freq * 1.8), now + durationSec * 0.7);
    filter.connect(masterGain);

    const osc1 = ctx.createOscillator();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(freq, now);
    osc1.connect(filter);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(freq * 2, now);
    const osc2Gain = ctx.createGain();
    osc2Gain.gain.setValueAtTime(0.28, now);
    osc2Gain.gain.exponentialRampToValueAtTime(0.02, now + durationSec * 0.45);
    osc2.connect(osc2Gain);
    osc2Gain.connect(filter);

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + durationSec + 0.05);
    osc2.stop(now + durationSec + 0.05);
  }

  playChord(midis: number[], durationSec = 1.25): void {
    const unique = Array.from(new Set(midis)).sort((a, b) => a - b);
    const perNoteGain = Math.min(0.14, 0.36 / Math.max(1, unique.length));
    unique.forEach((midi, idx) => {
      // Subtle arpeggiated roll (18ms) like a real pianist
      setTimeout(() => {
        this.playNote(midi, durationSec, perNoteGain);
      }, idx * 18);
    });
  }
}

export const pianoSynth = new PianoSynthEngine();
