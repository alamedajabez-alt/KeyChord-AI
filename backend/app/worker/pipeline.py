
"""The analysis pipeline the worker runs in a child process.

Contract (what `run_analysis` must follow so the worker can drive any implementation):
  - Called as run_analysis(audio_path, params, progress) in a SPAWNED subprocess, so it must be a
    top-level, importable function and import heavy libraries (librosa, ...) inside the function.
  - Call progress(stage, fraction) as it goes: stage is a short label (<= 48 chars), fraction is 0..1.
  - Return a plain, picklable dict:
        {"estimated_key": str|None, "key_confidence": float|None, "alternative_keys": list|None,
         "tempo": float|None,
         "chords": [{"chord_name","root_note","chord_quality","bass_note","start_time","end_time","confidence","inversion","uncertain",
                    "voicing": {"left_hand_notes","right_hand_notes","voicing_type"} | absent}],
         "notes":  [{"pitch","note_name","octave","start_time","end_time","confidence","estimated_hand"}]}
  - Raise on failure. The traceback is logged server-side; users only ever see a generic message.
"""
from collections.abc import Callable
from typing import Any

Progress = Callable[[str, float], None]


def run_analysis(audio_path: str, params: dict[str, Any], progress: Progress) -> dict[str, Any]:
    from app.audio.chords import NoChordsError, decode_chords
    from app.audio.features import PipelineInputError, extract_features
    from app.music.voicing import suggest_voicings

    features = extract_features(audio_path, progress)  # decode ... beat-synchronous chroma (real work, real progress)

    progress("chord_decoding", 0.90)
    try:
        segments = decode_chords(features)  # template matching (harmonic-overtone templates) + Viterbi smoothing
    except NoChordsError as exc:  # an empty "completed" analysis would look like a real result, so fail instead
        raise PipelineInputError(str(exc)) from exc
    progress("chord_decoding", 0.99)

    # Key estimation and note transcription are not implemented yet; None / [] mean "not estimated", never a guess.
    return {
        "estimated_key": None,
        "key_confidence": None,
        "alternative_keys": None,
        "tempo": features.tempo,
        "chords": [
            {**s.to_record(), "voicing": v.to_record()}  # a separate, SUGGESTED arrangement of each detected chord
            for s, v in zip(segments, suggest_voicings((s.root, s.quality, s.bass) for s in segments))
        ],
        "notes": [],
    }

