"""Why does C/E decode as Cmaj7/E? Prints the evidence the decoder saw.   cd backend && python scripts/diagnose_slash.py"""
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(ROOT), str(ROOT / "tests")]

import synth as S  # noqa: E402
from app.audio.chords import NOTE_NAMES, decode_chords  # noqa: E402
from app.audio.features import extract_features  # noqa: E402

CASES = {"C/E": S.Chord(0, "maj", bass=4), "G/B": S.Chord(7, "maj", bass=11)}
TIMBRES = {"default": S.HARMONICS, "weak_fundamental": (0.08, 1.0, 0.7, 0.5, 0.4, 0.3)}


def main() -> None:
    default = S.HARMONICS
    try:
        with tempfile.TemporaryDirectory() as tmp:
            for tname, harmonics in TIMBRES.items():
                S.HARMONICS = harmonics
                for cname, chord in CASES.items():
                    r = S.render_progression([(chord, 4.0)])
                    f = extract_features(S.write_wav(Path(tmp) / "x.wav", r.signal, r.sr))
                    seg = max(decode_chords(f), key=lambda s: s.end_time - s.start_time)
                    print(f"\n{cname} / {tname}: decoded {seg.name}  confidence={seg.confidence:.2f}")
                    print("  chroma: " + " ".join(f"{n}={v:.2f}" for n, v in zip(NOTE_NAMES, f.chroma.mean(axis=0))))
                    for a in seg.alternatives:
                        print(f"  alt {a.name:<8} score={a.score:.3f} cosine={a.similarity:.3f}")
    finally:
        S.HARMONICS = default


if __name__ == "__main__":
    main()
