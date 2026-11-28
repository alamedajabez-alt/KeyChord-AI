"""Chord vocabulary: the 12 qualities, as semitone intervals above the root. Pure Python (no numpy).

Everything else (templates, matching, decoding) is derived from this table, so adding a quality here is
the only edit needed to teach the detector a new chord. Quality keys match tests/synth.py and the
`detected_chords.chord_quality` column (String(16)).
"""
from __future__ import annotations

from dataclasses import dataclass

NOTE_NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")
_FLATS = {"DB": 1, "EB": 3, "GB": 6, "AB": 8, "BB": 10, "CB": 11, "FB": 4, "E#": 5, "B#": 0}


@dataclass(frozen=True)
class ChordQuality:
    key: str                     # stable identifier stored in the database
    suffix: str                  # chord-symbol suffix: "" -> "C", "m" -> "Cm", "mMaj7" -> "CmMaj7"
    label: str
    intervals: tuple[int, ...]   # semitones above the root; the first is always 0 and all are < 12
    prior_penalty: float         # cosine-score points subtracted: how much the evidence must beat a plain triad

    @property
    def size(self) -> int:
        return len(self.intervals)


# Order is the row order of the template bank. Penalties are a complexity prior (architecture §3): a triad is
# preferred when the evidence is a toss-up. Deliberately small: larger values made 7th chords decode as triads on
# synthetic audio of four different timbres. Heuristic, tuned on synthetic audio; re-check on real recordings (phase 12).
QUALITIES: dict[str, ChordQuality] = {
    q.key: q
    for q in (
        ChordQuality("maj", "", "Major", (0, 4, 7), 0.000),
        ChordQuality("min", "m", "Minor", (0, 3, 7), 0.000),
        ChordQuality("dim", "dim", "Diminished", (0, 3, 6), 0.006),
        ChordQuality("aug", "aug", "Augmented", (0, 4, 8), 0.008),
        ChordQuality("sus2", "sus2", "Suspended 2nd", (0, 2, 7), 0.005),
        ChordQuality("sus4", "sus4", "Suspended 4th", (0, 5, 7), 0.005),
        ChordQuality("7", "7", "Dominant 7th", (0, 4, 7, 10), 0.004),
        ChordQuality("maj7", "maj7", "Major 7th", (0, 4, 7, 11), 0.005),
        ChordQuality("min7", "m7", "Minor 7th", (0, 3, 7, 10), 0.004),
        ChordQuality("dim7", "dim7", "Diminished 7th", (0, 3, 6, 9), 0.009),
        ChordQuality("m7b5", "m7b5", "Half-diminished 7th", (0, 3, 6, 10), 0.008),
        ChordQuality("mMaj7", "mMaj7", "Minor-major 7th", (0, 3, 7, 11), 0.010),
    )
}
QUALITY_KEYS = tuple(QUALITIES)


def _validate() -> None:
    for q in QUALITIES.values():
        assert q.intervals[0] == 0 and list(q.intervals) == sorted(set(q.intervals)), q.key
        assert all(0 <= i < 12 for i in q.intervals), q.key
    assert len(QUALITIES) == 12
    sets = {frozenset(q.intervals) for q in QUALITIES.values()}
    assert len(sets) == 12, "two qualities are the same chord in disguise"


_validate()


def root_index(root: int | str) -> int:
    """'C#' / 'Db' / 1 -> pitch class 0..11. Raises ValueError for anything else."""
    if isinstance(root, bool):
        raise ValueError(f"invalid root note: {root!r}")
    if isinstance(root, int):
        if not 0 <= root < 12:
            raise ValueError(f"root pitch class must be 0..11, got {root}")
        return root
    if isinstance(root, str):
        text = root.strip()
        for i, n in enumerate(NOTE_NAMES):
            if text == n:
                return i
        if text.upper() in _FLATS and text[1:2] in ("b", "B", "#"):
            return _FLATS[text.upper()]
    raise ValueError(f"unknown root note: {root!r}")


def get_quality(quality: str) -> ChordQuality:
    try:
        return QUALITIES[quality]
    except (KeyError, TypeError):
        raise ValueError(f"unknown chord quality: {quality!r} (expected one of {', '.join(QUALITIES)})") from None


def chord_pitch_classes(root: int | str, quality: str) -> tuple[int, ...]:
    r = root_index(root)
    return tuple((r + i) % 12 for i in get_quality(quality).intervals)


def chord_name(root: int | str, quality: str, bass: int | str | None = None) -> str:
    name = NOTE_NAMES[root_index(root)] + get_quality(quality).suffix
    return name if bass is None else f"{name}/{NOTE_NAMES[root_index(bass)]}"
