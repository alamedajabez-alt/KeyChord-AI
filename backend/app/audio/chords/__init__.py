"""Chord templates with harmonic-overtone modelling, matching and decoding.

    definitions  the 12 qualities (intervals) and note naming           (pure Python)
    harmonics    overtone model: partials, weights, overlap, compression
    templates    12 qualities x 12 roots -> a (144, 12) template bank
    matching     cosine scoring, bass fit, ranking, harmonic-aware confidence
    decoder      Viterbi smoothing -> timed chord segments for the worker pipeline
"""
from .decoder import ChordSegment, NoChordsError, decode_chords
from .definitions import NOTE_NAMES, QUALITIES, QUALITY_KEYS, chord_name, chord_pitch_classes
from .harmonics import DEFAULT_MODEL, HarmonicModel
from .matching import Candidate, rank_chords
from .templates import TemplateBank, chord_template, get_bank

__all__ = [
    "Candidate", "ChordSegment", "DEFAULT_MODEL", "HarmonicModel", "NOTE_NAMES", "NoChordsError", "QUALITIES",
    "QUALITY_KEYS", "TemplateBank", "chord_name", "chord_pitch_classes", "chord_template", "decode_chords",
    "get_bank", "rank_chords",
]
