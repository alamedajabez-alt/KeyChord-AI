
"""Suggested piano voicings (architecture §5): a playable arrangement of a detected chord, NOT a transcription.

Rules, applied chord by chord so the right hand moves as little as possible:
  * Left hand: the bass note in C2..B2 (the chord's root, or the slash-chord bass) plus the chord's perfect fifth above it
    when the bass is the root and the chord has a perfect fifth (maj, min, sus, 7ths); otherwise the octave above.
    Diminished / augmented / half-diminished chords have no perfect fifth, so they get the octave.
  * Right hand: every chord tone (7ths and sus tones included) as a close-position stack, in the inversion and octave
    whose notes sit nearest the previous right-hand voicing (smooth voice-leading). The first chord is centred on G4.
    The stack starts in C4..B4 and stays below C6.
Notes are MIDI numbers (60 = C4) with sharp spellings; the UI re-spells them with the user's accidentals setting.
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable

from app.audio.chords.definitions import NOTE_NAMES, get_quality, root_index

VOICING_TYPE = "suggested_basic"   # provenance stored in chord_voicings.voicing_type
LH_RANGE = (36, 47)                # C2..B2: where the bass note lives
RH_START = (60, 71)                # C4..B4: where the lowest right-hand note may start
RH_MAX = 84                        # C6: nothing above
RH_CENTRE = 67                     # G4: where the first chord's voicing is centred
MAX_STACK_SPAN = 12                # a right-hand stack never spans more than an octave


@dataclass(frozen=True)
class Voicing:
    left_hand: tuple[int, ...]     # MIDI notes, ascending
    right_hand: tuple[int, ...]

    @property
    def left_names(self) -> list[str]:
        return [note_name(n) for n in self.left_hand]

    @property
    def right_names(self) -> list[str]:
        return [note_name(n) for n in self.right_hand]

    def to_record(self) -> dict:
        """The shape stored in chord_voicings and returned by the API."""
        return {"left_hand_notes": self.left_names, "right_hand_notes": self.right_names, "voicing_type": VOICING_TYPE}


def note_name(midi: int) -> str:
    """60 -> 'C4', 61 -> 'C#4' (scientific pitch notation, C4 = middle C)."""
    if not 0 <= midi <= 127:
        raise ValueError(f"MIDI note out of range: {midi}")
    return f"{NOTE_NAMES[midi % 12]}{midi // 12 - 1}"


def _left_hand(root: int, quality: str, bass: int | None) -> tuple[int, ...]:
    bass_pc = root if bass is None else bass
    low = LH_RANGE[0] + (bass_pc - LH_RANGE[0]) % 12
    has_fifth = 7 in get_quality(quality).intervals
    if bass is None or bass == root:
        return (low, low + 7) if has_fifth else (low, low + 12)
    return (low, low + 12)  # slash chord: the bass note, doubled an octave up


def _stack_candidates(root: int, quality: str) -> list[tuple[int, ...]]:
    """Every close-position stack of the chord tones (all inversions, all octaves) inside the right-hand limits."""
    tones = [(root + i) % 12 for i in get_quality(quality).intervals]
    out = []
    for k in range(len(tones)):
        order = tones[k:] + tones[:k]               # k-th inversion: start the stack on tone k
        for start in range(RH_START[0], RH_START[1] + 1):
            if start % 12 != order[0]:
                continue
            stack, prev = [start], start
            for pc in order[1:]:
                prev += (pc - prev) % 12 or 12      # next note of the stack: the nearest one above
                stack.append(prev)
            if stack[-1] <= RH_MAX and stack[-1] - stack[0] <= MAX_STACK_SPAN:
                out.append(tuple(stack))
    return out


def _move_cost(candidate: tuple[int, ...], previous: tuple[int, ...] | None) -> float:
    centre = sum(candidate) / len(candidate)
    if previous is None:
        return abs(centre - RH_CENTRE)
    if len(candidate) == len(previous):
        movement = sum(abs(a - b) for a, b in zip(candidate, previous))   # voice i keeps its line
    else:  # triad <-> seventh chord: every note of the smaller set goes to its nearest neighbour, extras cost extra
        small, big = sorted((candidate, previous), key=len)
        movement = sum(min(abs(a - b) for b in big) for a in small) + 2 * (len(big) - len(small))
    return movement + 0.01 * abs(centre - RH_CENTRE)   # tie-break towards the middle of the hand


def suggest_voicing(root: int | str, quality: str, bass: int | str | None = None,
                    previous: Voicing | None = None) -> Voicing:
    """One chord's voicing, smoothly connected to `previous` (None for the first chord)."""
    r = root_index(root)
    b = None if bass is None else root_index(bass)
    candidates = _stack_candidates(r, quality)
    if not candidates:  # cannot happen for the 12 qualities; a loud failure beats a silent empty hand
        raise ValueError(f"no right-hand voicing fits {NOTE_NAMES[r]} {quality}")
    prev_rh = previous.right_hand if previous else None
    best = min(candidates, key=lambda c: (_move_cost(c, prev_rh), c))
    return Voicing(_left_hand(r, quality, b), best)


def suggest_voicings(chords: Iterable[tuple[int | str, str, int | str | None]]) -> list[Voicing]:
    """Voicings for a whole chord sequence [(root, quality, bass or None), ...], voice-led from one chord to the next."""
    out: list[Voicing] = []
    for root, quality, bass in chords:
        out.append(suggest_voicing(root, quality, bass, out[-1] if out else None))
    return out

