
"""Chord labels in the Harte syntax mir_eval reads ("C:maj", "A:min7/b7", "N"), .lab files, and chord charts.

Nothing here guesses: a chart symbol this module cannot map exactly raises ValueError naming the symbol.
"""
from __future__ import annotations

import re
from pathlib import Path

NOTE_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
NO_CHORD = "N"
_LETTER = {"C": 0, "D": 2, "E": 4, "F": 5, "G": 7, "A": 9, "B": 11}
_DEGREE = {0: "1", 1: "b2", 2: "2", 3: "b3", 4: "3", 5: "4", 6: "b5", 7: "5", 8: "b6", 9: "6", 10: "b7", 11: "7"}

# our quality key -> Harte quality. add9 is outside the 12 detector qualities but appears in synth.py and in charts.
QUALITY_TO_HARTE = {
    "maj": "maj", "min": "min", "dim": "dim", "aug": "aug", "sus2": "sus2", "sus4": "sus4", "7": "7",
    "maj7": "maj7", "min7": "min7", "dim7": "dim7", "m7b5": "hdim7", "mMaj7": "minmaj7", "add9": "maj(9)",
}

# chord-chart suffix -> Harte quality. Matching is exact and case-sensitive ("M7" is major 7th, "m7" minor 7th).
CHART_SUFFIXES = {
    "": "maj", "maj": "maj", "M": "maj", "m": "min", "min": "min", "-": "min",
    "dim": "dim", "o": "dim", "°": "dim", "aug": "aug", "+": "aug",
    "sus": "sus4", "sus4": "sus4", "sus2": "sus2",
    "7": "7", "dom7": "7", "maj7": "maj7", "M7": "maj7", "Δ": "maj7", "Δ7": "maj7", "m7": "min7", "min7": "min7", "-7": "min7",
    "dim7": "dim7", "o7": "dim7", "°7": "dim7",
    "m7b5": "hdim7", "m7(b5)": "hdim7", "ø": "hdim7", "ø7": "hdim7", "hdim7": "hdim7",
    "mMaj7": "minmaj7", "mM7": "minmaj7", "m(maj7)": "minmaj7", "minmaj7": "minmaj7",
    # chords outside the detector's 12 qualities: kept exact so the scorer can treat them honestly
    "add9": "maj(9)", "2": "maj(9)", "6": "maj6", "m6": "min6", "9": "9", "maj9": "maj9", "M9": "maj9", "m9": "min9",
    "7sus4": "sus4(b7)", "7sus": "sus4(b7)", "madd9": "min(9)", "sus4add9": "sus4(9)",
}
_SYMBOL = re.compile(r"^([A-G])([#b]?)(.*?)(?:/([A-G][#b]?))?$")


def note_index(name: str) -> int:
    m = re.fullmatch(r"([A-G])([#b]?)", name)
    if not m:
        raise ValueError(f"not a note name: {name!r}")
    return (_LETTER[m.group(1)] + {"": 0, "#": 1, "b": -1}[m.group(2)]) % 12


def harte(root: int, quality: str, bass: int | None = None) -> str:
    """Harte label for a root pitch class, one of our quality keys (or add9) and an optional bass pitch class."""
    if not 0 <= root < 12:
        raise ValueError(f"root pitch class out of range: {root}")
    if quality not in QUALITY_TO_HARTE:
        raise ValueError(f"unknown quality: {quality!r}")
    label = f"{NOTE_NAMES[root]}:{QUALITY_TO_HARTE[quality]}"
    if bass is not None and bass % 12 != root:
        label += "/" + _DEGREE[(bass - root) % 12]
    return label


def record_to_harte(record: dict) -> str:
    """Label for one chord record from the worker pipeline (chord_quality, root_note, bass_note)."""
    bass = None if record.get("bass_note") is None else note_index(record["bass_note"])
    return harte(note_index(record["root_note"]), record["chord_quality"], bass)


def symbol_to_harte(symbol: str) -> str:
    """Harte label for a chord-chart symbol such as "Dsus4", "F#m7b5", "C/E", "Bb", "N" / "N.C." (no chord)."""
    s = symbol.strip()
    if s in {"N", "N.C.", "NC", "x"}:
        return NO_CHORD
    m = _SYMBOL.match(s)
    if not m:
        raise ValueError(f"cannot read chord symbol {symbol!r}")
    letter, accidental, suffix, bass = m.groups()
    if suffix not in CHART_SUFFIXES:
        raise ValueError(f"chord symbol {symbol!r}: suffix {suffix!r} is not supported (see CHART_SUFFIXES)")
    root = note_index(letter + accidental)
    label = f"{NOTE_NAMES[root]}:{CHART_SUFFIXES[suffix]}"
    if bass and note_index(bass) != root:
        label += "/" + _DEGREE[(note_index(bass) - root) % 12]
    return label


def write_lab(path: str | Path, intervals, labels) -> None:
    """Write start<TAB>end<TAB>label lines (the .lab format of Isophonics / McGill Billboard)."""
    lines = [f"{s:.6f}\t{e:.6f}\t{lab}" for (s, e), lab in zip(intervals, labels)]
    Path(path).write_text("\n".join(lines) + "\n", encoding="utf-8")


def read_lab(path: str | Path):
    """-> (intervals (n, 2) ndarray, labels list). Raises ValueError for an empty or malformed file."""
    import mir_eval
    import numpy as np

    try:
        intervals, labels = mir_eval.io.load_labeled_intervals(str(path))
    except Exception as exc:  # mir_eval raises ValueError / IndexError for malformed lines
        raise ValueError(f"cannot read lab file {path}: {exc}") from exc
    if len(labels) == 0:
        raise ValueError(f"lab file {path} has no chords")
    for lab in labels:
        if lab != NO_CHORD and lab != "X":
            try:
                mir_eval.chord.validate_chord_label(lab)
            except Exception as exc:
                raise ValueError(f"{path}: invalid chord label {lab!r}: {exc}") from exc
    return np.asarray(intervals, dtype=float), list(labels)


def merge_adjacent(intervals, labels):
    """Join touching intervals that carry the same label."""
    out_i, out_l = [], []
    for (s, e), lab in zip(intervals, labels):
        if out_l and out_l[-1] == lab and abs(out_i[-1][1] - s) < 1e-9:
            out_i[-1][1] = float(e)
        else:
            out_i.append([float(s), float(e)])
            out_l.append(lab)
    return out_i, out_l


def chart_to_lab(chart: str, bpm: float, offset: float = 0.0, beats_per_bar: int = 4):
    """Timed reference from an untimed chord chart: bars between '|', constant tempo.

        | C   | G   | Am . F . |  | C . . G |
        a bar's tokens share its beats equally (1 token: the whole bar; 4 tokens in 4/4: one beat each) and '.'
        holds the previous chord, so "C . . G" is 3 beats of C then 1 of G. A bar whose token count does not
        divide the beats (3 chords in 4/4) is an error, not a guess.

    `offset` is where bar 1 starts (seconds); [0, offset) becomes "N". '#' starts a comment line.
    Returns (intervals, labels).
    """
    if bpm <= 0 or beats_per_bar <= 0 or offset < 0:
        raise ValueError("bpm and beats_per_bar must be positive and offset >= 0")
    beat = 60.0 / bpm
    labels: list[str] = []
    durations: list[float] = []
    for line in chart.splitlines():
        if line.lstrip().startswith("#") or "|" not in line:  # whole-line comments only: '#' is also a sharp
            continue
        for bar in (b.strip() for b in line.strip("|").split("|")):
            if not bar:
                continue
            tokens = bar.split()
            if beats_per_bar % len(tokens) == 0:   # 1 token fills the bar, 2 split it, beats_per_bar tokens = 1 beat each
                for tok in tokens:
                    _push(labels, durations, tok, beats_per_bar / len(tokens) * beat)
            else:
                raise ValueError(f"bar {bar!r}: {len(tokens)} chords cannot be placed on {beats_per_bar} beats")
    if not labels:
        raise ValueError("the chart contains no bars")
    intervals, out_labels = [], []
    if offset > 0:
        intervals.append([0.0, offset])
        out_labels.append(NO_CHORD)
    t = offset
    for lab, d in zip(labels, durations):
        intervals.append([t, t + d])
        out_labels.append(lab)
        t += d
    return merge_adjacent(intervals, out_labels)


def _push(labels, durations, token, seconds):
    if token == ".":
        if not labels:
            raise ValueError("'.' cannot come before the first chord")
        durations[-1] += seconds
    else:
        labels.append(symbol_to_harte(token))
        durations.append(seconds)

