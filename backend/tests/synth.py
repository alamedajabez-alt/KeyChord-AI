
"""Synthetic test signals with known ground truth: chords rendered as audio, plus what they contain.

The truth table (QUALITIES) is written out by hand from music theory and shares no code with the feature
extractor, so a test comparing the two checks real agreement. Needs numpy and soundfile only.

    python tests/make_signals.py out_dir        # writes WAVs + manifest.json for listening / later evaluation
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import soundfile as sf

SR = 22_050
NOTE_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")

# quality -> (chord-symbol suffix, semitones above the root). 14 = the 9th, an octave + a whole tone.
QUALITIES: dict[str, tuple[str, tuple[int, ...]]] = {
    "maj": ("", (0, 4, 7)),
    "min": ("m", (0, 3, 7)),
    "dim": ("dim", (0, 3, 6)),
    "aug": ("aug", (0, 4, 8)),
    "maj7": ("maj7", (0, 4, 7, 11)),
    "min7": ("m7", (0, 3, 7, 10)),
    "7": ("7", (0, 4, 7, 10)),
    "sus2": ("sus2", (0, 2, 7)),
    "sus4": ("sus4", (0, 5, 7)),
    "add9": ("add9", (0, 4, 7, 14)),
    "dim7": ("dim7", (0, 3, 6, 9)),
    "m7b5": ("m7b5", (0, 3, 6, 10)),
    "mMaj7": ("mMaj7", (0, 3, 7, 11)),
}

HARMONICS = (1.0, 1 / 2, 1 / 3, 1 / 4)  # amplitude of partials 1..4: enough overtone content to be realistic
BASS_BASE_MIDI = 36                       # C2; a bass note for pitch class p is MIDI 36 + p (65-123 Hz)
BASS_GAIN = 1.5


@dataclass(frozen=True)
class Chord:
    root: int                 # pitch class 0..11, C = 0
    quality: str              # key of QUALITIES
    bass: int | None = None   # slash-chord bass pitch class; None = the root
    inversion: int = 0        # rotate that many chord tones up an octave in the upper voicing (not the bass)

    @property
    def bass_pc(self) -> int:
        return self.root if self.bass is None else self.bass

    @property
    def name(self) -> str:
        base = NOTE_NAMES[self.root] + QUALITIES[self.quality][0]
        return base if self.bass is None else f"{base}/{NOTE_NAMES[self.bass]}"

    @property
    def pitch_classes(self) -> frozenset[int]:
        """Every pitch class that is actually sounded, including a non-chord bass note."""
        tones = {(self.root + i) % 12 for i in QUALITIES[self.quality][1]}
        return frozenset(tones | {self.bass_pc})

    def midi_notes(self, octave_shift: int = 0) -> list[int]:
        """Bass note, then the upper voicing (root in MIDI 54..65, tones stacked above it, shifted by octave_shift)."""
        root = 54 + (self.root - 54) % 12
        stack = [root + i for i in QUALITIES[self.quality][1]]
        k = self.inversion % len(stack)
        stack = stack[k:] + [n + 12 for n in stack[:k]]
        upper = [n + 12 * octave_shift for n in stack]
        return [BASS_BASE_MIDI + self.bass_pc, *sorted(upper)]


@dataclass(frozen=True)
class Event:
    chord: Chord
    start: float
    end: float


@dataclass
class Rendered:
    signal: np.ndarray
    events: list[Event]
    sr: int = SR

    @property
    def duration(self) -> float:
        return len(self.signal) / self.sr


def midi_to_hz(midi: float) -> float:
    return 440.0 * 2.0 ** ((midi - 69) / 12)


def render_note(midi: float, seconds: float, *, cents: float = 0.0, gain: float = 1.0, sr: int = SR) -> np.ndarray:
    t = np.arange(round(seconds * sr)) / sr
    f0 = midi_to_hz(midi + cents / 100)
    wave = sum(a * np.sin(2 * np.pi * f0 * k * t) for k, a in enumerate(HARMONICS, start=1))
    attack, release = min(0.015, seconds / 4), min(0.03, seconds / 4)
    env = np.minimum(t / attack, 1.0) * np.exp(-0.4 * t) * np.minimum((seconds - t) / release, 1.0)
    return gain * wave * env


def render_chord(chord: Chord, seconds: float, *, cents: float = 0.0, octave_shift: int = 0, sr: int = SR) -> np.ndarray:
    notes = chord.midi_notes(octave_shift)
    out = render_note(notes[0], seconds, cents=cents, gain=BASS_GAIN, sr=sr)  # the bass never shifts
    for m in notes[1:]:
        out = out + render_note(m, seconds, cents=cents, sr=sr)
    return out


def render_progression(
    spec: list[tuple[Chord, float]], *, cents: float = 0.0, octave_shift: int = 0, sr: int = SR
) -> Rendered:
    """Chords back to back. `spec` is [(chord, seconds), ...]; the events carry the exact ground-truth times."""
    parts, events, t = [], [], 0.0
    for chord, seconds in spec:
        part = render_chord(chord, seconds, cents=cents, octave_shift=octave_shift, sr=sr)
        parts.append(part)
        events.append(Event(chord, t, t + len(part) / sr))
        t += len(part) / sr
    return Rendered(np.concatenate(parts), events, sr)


def add_noise(signal: np.ndarray, snr_db: float, seed: int = 0) -> np.ndarray:
    """White noise at the given signal-to-noise ratio (deterministic for a given seed)."""
    noise = np.random.default_rng(seed).normal(size=signal.shape)
    gain = np.sqrt(np.mean(signal**2) / np.mean(noise**2) / 10 ** (snr_db / 10))
    return signal + gain * noise


def write_wav(path: str | Path, signal: np.ndarray, sr: int = SR, peak: float = 0.8) -> str:
    sf.write(str(path), signal / max(float(np.abs(signal).max()), 1e-12) * peak, sr, subtype="PCM_16")
    return str(path)


def manifest_entry(file: str, rendered: Rendered) -> dict:
    return {
        "file": file,
        "sample_rate": rendered.sr,
        "duration": round(rendered.duration, 3),
        "events": [
            {
                "chord": e.chord.name,
                "root": e.chord.root,
                "quality": e.chord.quality,
                "bass": e.chord.bass_pc,
                "pitch_classes": sorted(e.chord.pitch_classes),
                "start": round(e.start, 3),
                "end": round(e.end, 3),
            }
            for e in rendered.events
        ],
    }


# Progressions for listening tests and, later, chord-decoder evaluation: (name, [(root pc, quality), ...]).
PROGRESSIONS = {
    "I-V-vi-IV_in_C": [(0, "maj"), (7, "maj"), (9, "min"), (5, "maj")],
    "I-V-vi-IV_in_G": [(7, "maj"), (2, "maj"), (4, "min"), (0, "maj")],
    "ii-V-I_in_C": [(2, "min7"), (7, "7"), (0, "maj7")],
    "sus_worship_in_D": [(2, "sus4"), (2, "maj"), (11, "min"), (7, "add9")],
}


def write_all(out_dir: str | Path, seconds: float = 3.0, progression_seconds: float = 4.0) -> dict:
    """Every root x quality as its own WAV, plus the PROGRESSIONS, plus manifest.json. Returns the manifest."""
    out = Path(out_dir)
    (out / "chords").mkdir(parents=True, exist_ok=True)
    (out / "progressions").mkdir(parents=True, exist_ok=True)
    items = []
    for quality in QUALITIES:
        for root in range(12):
            r = render_progression([(Chord(root, quality), seconds)])
            name = r.events[0].chord.name.replace("#", "s")
            items.append(manifest_entry(f"chords/{name}.wav", r))
            write_wav(out / "chords" / f"{name}.wav", r.signal)
    for pname, chords in PROGRESSIONS.items():
        r = render_progression([(Chord(root, q), progression_seconds) for root, q in chords])
        items.append(manifest_entry(f"progressions/{pname}.wav", r))
        write_wav(out / "progressions" / f"{pname}.wav", r.signal)
    manifest = {"files": items}
    (out / "manifest.json").write_text(json.dumps(manifest, indent=2))
    return manifest

