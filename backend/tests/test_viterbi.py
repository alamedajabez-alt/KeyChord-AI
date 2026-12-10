
"""Viterbi decoding with the dwell-time stability prior. numpy only."""
import itertools

import pytest

np = pytest.importorskip("numpy")

from app.audio.chords import DEFAULT_PRIOR, StabilityPrior, viterbi  # noqa: E402


def path_score(scores, path, costs):
    """Emission score of a path minus the dwell-dependent price of each change (independent re-implementation)."""
    total, dwell = scores[0, path[0]], 1
    for t in range(1, len(path)):
        if path[t] == path[t - 1]:
            dwell += 1
        else:
            total -= costs[min(dwell, len(costs)) - 1]
            dwell = 1
        total += scores[t, path[t]]
    return total


@pytest.mark.parametrize("seed", range(8))
@pytest.mark.parametrize("costs", [(0.30, 0.18, 0.12), (0.5, 0.1), (0.2,), (0.4, 0.3, 0.2, 0.1)])
def test_matches_exhaustive_search(seed, costs):
    rng = np.random.default_rng(seed)
    scores = rng.normal(size=(7, 3))
    best = max(itertools.product(range(3), repeat=7), key=lambda p: path_score(scores, p, costs))
    got = viterbi(scores, costs)
    assert path_score(scores, got, costs) == pytest.approx(path_score(scores, best, costs))


def test_a_flat_cost_is_the_classic_viterbi():
    rng = np.random.default_rng(3)
    scores = rng.normal(size=(40, 12))
    best = scores[0].copy()
    for t in range(1, 40):                       # textbook DP with a uniform switch penalty
        j = int(best.argmax())
        switch = best[j] - 0.3
        best = np.maximum(best, switch) + scores[t]
    # compare scores instead of paths (ties): the flat-cost result must be as good as the classic optimum
    got = viterbi(scores, 0.3)
    assert path_score(scores, got, (0.3,)) == pytest.approx(float(best.max()))


def test_a_one_frame_blip_is_suppressed_by_the_prior_but_not_by_a_flat_penalty():
    scores = np.zeros((9, 2))
    scores[:, 0] = 1.0
    scores[4, 1] = 1.30                          # one frame that favours chord 1 by 0.30
    assert viterbi(scores, 0.12)[4] == 1         # flat 0.12: 0.30 beats the 0.24 round trip, the blip survives
    assert viterbi(scores, DEFAULT_PRIOR).tolist() == [0] * 9   # 0.12 to leave + 0.22 to return after 1 frame = 0.34


def test_a_real_change_is_followed_even_right_after_another_change():
    scores = np.zeros((10, 3))
    scores[:3, 0] = 1.0
    scores[3:6, 1] = 1.0                         # a chord that lasts only 3 frames
    scores[6:, 2] = 1.0
    assert viterbi(scores, DEFAULT_PRIOR).tolist() == [0, 0, 0, 1, 1, 1, 2, 2, 2, 2]


def test_strong_evidence_overrides_the_prior():
    scores = np.zeros((8, 2))
    scores[:, 0] = 1.0
    scores[4, 1] = 3.0                           # 2.0 over the incumbent, far above any switch cost
    assert viterbi(scores, DEFAULT_PRIOR)[4] == 1


def test_early_changes_cost_more_than_late_ones():
    # a 2-frame excursion worth +0.30 in total: followed after a long hold, ignored right after a change
    def blip_followed(position):
        scores = np.zeros((12, 2))
        scores[:, 0] = 1.0
        scores[position : position + 2, 1] = 1.15   # 2 frames, +0.15 each
        return bool((viterbi(scores, DEFAULT_PRIOR) == 1).any())

    assert blip_followed(8)          # held 8 frames: leaving costs 0.12, coming back 0.16 -> 0.28 < 0.30
    assert not blip_followed(1)      # held 1 frame: leaving costs 0.22, coming back 0.16 -> 0.38 > 0.30


def test_trivial_shapes():
    assert viterbi(np.array([[0.1, 0.9]]), DEFAULT_PRIOR).tolist() == [1]
    assert viterbi(np.ones((4, 1)), DEFAULT_PRIOR).tolist() == [0] * 4
    assert viterbi(np.array([[0.0, 1.0], [1.0, 0.0]]), 0.0).tolist() == [1, 0]


@pytest.mark.parametrize("bad", [(), (0.1, 0.2), (-0.1,), (float("nan"),)])
def test_invalid_priors_are_rejected(bad):
    with pytest.raises(ValueError):
        StabilityPrior(bad)


@pytest.mark.parametrize("bad", [np.zeros((0, 3)), np.zeros(5), np.array([[0.0, np.nan]]), np.zeros((3, 0))])
def test_invalid_scores_are_rejected(bad):
    with pytest.raises(ValueError):
        viterbi(bad, DEFAULT_PRIOR)


def test_the_default_prior_ends_at_the_previously_tuned_flat_penalty():
    assert DEFAULT_PRIOR.switch_costs[-1] == 0.12
    assert list(DEFAULT_PRIOR.switch_costs) == sorted(DEFAULT_PRIOR.switch_costs, reverse=True)

