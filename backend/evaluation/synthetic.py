
"""Synthetic songs with exact ground truth, rendered by tests/synth.py and decoded by the real worker pipeline.

This proves the harness and the decoder agree end to end. It says nothing about real recordings: synthetic
chords have clean harmonics, no drums, no vocals and no reverb. Use evaluation on real songs for accuracy claims.
"""
from __future__ import annotations

import sys
import tempfile
from dataclasses import dataclass
from pathlib import Path

from .harness import Estimate, SongResult, estimate_from_records, evaluate_song
from .labels import harte

_TESTS = Path(__file__).resolve().parents[1] / "tests"

# (name, [(root pc, quality, bass pc or None), ...]) -- each chord lasts CHORD_SECONDS
PROGRESSIONS = {
    "pop_I-V-vi-IV_C": [(0, "maj", None), (7, "maj", None), (9, "min", None), (5, "maj", None)] * 2,
    "pop_I-V-vi-IV_G": [(7, "maj", None), (2, "maj", None), (4, "min", None), (0, "maj", None)] * 2,
    "jazz_ii-V-I_C": [(2, "min7", None), (7, "7", None), (0, "maj7", None), (9, "m7b5", None)] * 2,
    "worship_sus_D": [(2, "sus4", None), (2, "maj", None), (11, "min", None), (7, "sus2", None)] * 2,
    "slash_walkdown_C": [(0, "maj", None), (7, "maj", 11), (9, "min", None), (9, "min", 7), (5, "maj", None), (0, "maj", 4)],
    "colour_chords": [(0, "mMaj7", None), (0, "aug", None), (4, "dim7", None), (5, "dim", None), (7, "min7", None), (3, "maj7", None)],
}
CHORD_SECONDS = 4.0

# name -> render/degrade options
CONDITIONS = {
    "clean": {},
    "noise_15dB": {"snr_db": 15},
    "noise_8dB": {"snr_db": 8},
    "detuned_+30c": {"cents": 30},
    "piano_like": {"harmonics": tuple(0.6 ** k for k in range(6))},
    "weak_fundamental": {"harmonics": (0.08, 1.0, 0.7, 0.5, 0.4, 0.3)},
}


@dataclass
class SyntheticSong:
    name: str
    intervals: list
    labels: list
    path: str


def _synth():
    if str(_TESTS) not in sys.path:
        sys.path.insert(0, str(_TESTS))
    import synth

    return synth


def render(workdir: str | Path, progressions=None, conditions=None, chord_seconds: float = CHORD_SECONDS) -> list[SyntheticSong]:
    """Write every progression x condition as a WAV in `workdir`; return the songs with their exact reference."""
    S = _synth()
    songs = []
    default_harmonics = S.HARMONICS
    try:
        for cname, opts in (conditions or CONDITIONS).items():
            S.HARMONICS = opts.get("harmonics", default_harmonics)
            for pname, chords in (progressions or PROGRESSIONS).items():
                spec = [(S.Chord(r, q, bass=b), chord_seconds) for r, q, b in chords]
                rendered = S.render_progression(spec, cents=opts.get("cents", 0.0))
                signal = rendered.signal
                if "snr_db" in opts:
                    signal = S.add_noise(signal, opts["snr_db"])
                path = S.write_wav(Path(workdir) / f"{pname}__{cname}.wav", signal, rendered.sr)
                songs.append(SyntheticSong(
                    f"{pname}__{cname}",
                    [[e.start, e.end] for e in rendered.events],
                    [harte(e.chord.root, e.chord.quality, e.chord.bass) for e in rendered.events],
                    path,
                ))
    finally:
        S.HARMONICS = default_harmonics
    return songs


def decode_file(path: str, progress=None) -> Estimate:
    """Run the worker's real pipeline on one audio file."""
    from app.worker.pipeline import run_analysis

    return estimate_from_records(run_analysis(path, {}, progress or (lambda stage, frac: None))["chords"])


def run_synthetic(workdir: str | Path | None = None, progressions=None, conditions=None) -> list[SongResult]:
    results = []
    with tempfile.TemporaryDirectory() as tmp:
        for song in render(workdir or tmp, progressions, conditions):
            results.append(evaluate_song(song.name, song.intervals, song.labels, decode_file(song.path)))
    return results

