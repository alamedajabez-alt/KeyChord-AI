
"""Suggested voicings: every chord, voice-leading, slash chords, bounds. Pure Python."""
import pytest

from app.audio.chords.definitions import QUALITIES
from app.music import voicing as V

NAMES = ("C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B")


def pcs(notes):
    return {n % 12 for n in notes}


def test_note_names():
    assert [V.note_name(n) for n in (36, 48, 60, 61, 84, 21)] == ["C2", "C3", "C4", "C#4", "C6", "A0"]
    for bad in (-1, 128):
        with pytest.raises(ValueError):
            V.note_name(bad)


def test_every_root_and_quality_gets_a_valid_voicing_with_exactly_its_chord_tones():
    for quality, q in QUALITIES.items():
        for root in range(12):
            v = V.suggest_voicing(root, quality)
            tones = {(root + i) % 12 for i in q.intervals}
            assert pcs(v.right_hand) == tones, (root, quality)               # right hand: all chord tones, nothing else
            assert len(v.right_hand) == len(q.intervals)                      # no doubled notes
            assert list(v.right_hand) == sorted(v.right_hand)
            assert V.RH_START[0] <= v.right_hand[0] <= V.RH_START[1] and v.right_hand[-1] <= V.RH_MAX
            assert v.right_hand[-1] - v.right_hand[0] <= V.MAX_STACK_SPAN
            low, second = v.left_hand
            assert V.LH_RANGE[0] <= low <= V.LH_RANGE[1] and low % 12 == root  # left hand: the root in C2..B2
            assert second - low == (7 if 7 in q.intervals else 12), (root, quality)  # fifth if there is a perfect fifth


def test_chords_without_a_perfect_fifth_get_the_octave_not_a_wrong_fifth():
    for quality in ("dim", "aug", "dim7", "m7b5"):
        low, second = V.suggest_voicing(0, quality).left_hand
        assert second == low + 12
    low, second = V.suggest_voicing(0, "maj").left_hand
    assert (low, second) == (36, 43)


def test_slash_chords_put_the_slash_note_in_the_bass_and_keep_the_chord_in_the_right_hand():
    v = V.suggest_voicing(0, "maj", bass=4)                       # C/E
    assert v.left_names == ["E2", "E3"] and pcs(v.right_hand) == {0, 4, 7}
    v = V.suggest_voicing(9, "min", bass=7)                       # Am/G: G is not a chord tone, still the bass
    assert v.left_names == ["G2", "G3"] and pcs(v.right_hand) == {9, 0, 4}
    assert V.suggest_voicing(0, "maj", bass=0).left_names == V.suggest_voicing(0, "maj").left_names


def test_names_and_string_roots_and_record_shape():
    v = V.suggest_voicing("A", "min7")
    assert v == V.suggest_voicing(9, "min7") and V.suggest_voicing("Db", "maj") == V.suggest_voicing(1, "maj")
    rec = v.to_record()
    assert set(rec) == {"left_hand_notes", "right_hand_notes", "voicing_type"} and rec["voicing_type"] == "suggested_basic"
    assert rec["left_hand_notes"] == ["A2", "E3"] and all(n[0] in "ABCDEFG" for n in rec["right_hand_notes"])


def test_first_chord_is_centred_and_the_choice_is_deterministic():
    v = V.suggest_voicing(0, "maj")
    assert abs(sum(v.right_hand) / 3 - V.RH_CENTRE) < 4 and v == V.suggest_voicing(0, "maj")


def movement(a, b):
    return sum(abs(x - y) for x, y in zip(a.right_hand, b.right_hand))


def test_voice_leading_moves_the_right_hand_less_than_root_position_each_time():
    prog = [(0, "maj", None), (7, "maj", None), (9, "min", None), (5, "maj", None)] * 2
    led = V.suggest_voicings(prog)
    naive = [V.Voicing((0,), tuple(60 + r + i for i in QUALITIES[q].intervals)) for r, q, _ in prog]  # root position each time
    led_total = sum(movement(a, b) for a, b in zip(led, led[1:]))
    naive_total = sum(movement(a, b) for a, b in zip(naive, naive[1:]))
    assert (led_total, naive_total) == (21, 89)                    # 7 transitions: 3 semitones per transition vs ~13
    assert all(movement(a, b) <= 8 for a, b in zip(led, led[1:]))  # no leaps in any transition
    assert led[0].right_hand == led[4].right_hand                  # the loop comes back to the same shape


def test_triad_to_seventh_chord_transitions_work_and_stay_close():
    seq = V.suggest_voicings([(2, "min7", None), (7, "7", None), (0, "maj7", None), (0, "maj", None), (9, "m7b5", None)])
    assert [len(v.right_hand) for v in seq] == [4, 4, 4, 3, 4]
    for a, b in zip(seq, seq[1:]):
        assert abs(sum(a.right_hand) / len(a.right_hand) - sum(b.right_hand) / len(b.right_hand)) <= 4  # the hand stays put


@pytest.mark.parametrize("args", [(0, "add9"), (12, "maj"), ("H", "maj"), (0, "maj", 12), (0, None)])
def test_invalid_chords_raise(args):
    with pytest.raises(ValueError):
        V.suggest_voicing(*args)


def test_an_empty_sequence_gives_no_voicings():
    assert V.suggest_voicings([]) == []

