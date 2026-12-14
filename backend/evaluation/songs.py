
"""Evaluate real recordings: a folder of  name.<audio>  +  name.lab  pairs (the lab is your verified reference)."""
from __future__ import annotations

from pathlib import Path

from .harness import SongResult, evaluate_song
from .labels import read_lab, write_lab
from .synthetic import decode_file

AUDIO_EXTENSIONS = (".wav", ".mp3", ".flac", ".m4a", ".ogg")


def find_pairs(folder: str | Path) -> list[tuple[str, Path, Path]]:
    """[(name, audio path, lab path)] sorted by name. Raises if a recording has no .lab, or the folder has none."""
    folder = Path(folder)
    if not folder.is_dir():
        raise ValueError(f"{folder} is not a folder")
    pairs, missing = [], []
    for audio in sorted(p for p in folder.iterdir() if p.suffix.lower() in AUDIO_EXTENSIONS):
        lab = audio.with_suffix(".lab")
        (pairs if lab.is_file() else missing).append((audio.stem, audio, lab) if lab.is_file() else audio.name)
    if missing:
        raise ValueError(f"no .lab reference next to: {', '.join(missing)}")
    if not pairs:
        raise ValueError(f"no audio files ({', '.join(AUDIO_EXTENSIONS)}) in {folder}")
    return pairs


def run_songs(folder: str | Path, write_estimates: str | Path | None = None) -> list[SongResult]:
    results = []
    for name, audio, lab in find_pairs(folder):
        ref_intervals, ref_labels = read_lab(lab)
        est = decode_file(str(audio))
        if write_estimates:
            out = Path(write_estimates)
            out.mkdir(parents=True, exist_ok=True)
            write_lab(out / f"{name}.lab", est.intervals, est.labels)
        results.append(evaluate_song(name, ref_intervals, ref_labels, est))
    return results

