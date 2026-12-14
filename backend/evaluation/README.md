
# Chord evaluation harness

Scores the real worker pipeline (`app.worker.pipeline.run_analysis`) against a verified reference with
[mir_eval](https://github.com/mir-evaluation/mir_eval). Run everything from `backend/`; needs `requirements-audio.txt`.

| Command | What it does |
|---|---|
| `python scripts/evaluate_chords.py synthetic` | Renders synthetic progressions (clean, noisy, detuned, other timbres) with exact ground truth and scores the decoder. A self-check of harness + decoder; **not** a real-world accuracy. |
| `python scripts/evaluate_chords.py songs FOLDER` | Scores real recordings. `FOLDER` holds `name.mp3` (or .wav/.flac/.m4a/.ogg) next to `name.lab`. |
| `python scripts/evaluate_chords.py chart-to-lab chart.txt --bpm 74 --offset 1.3 -o name.lab` | Turns an untimed chord chart into a timed `.lab`. |

Add `--json out.json` to keep a run, and `--write-estimates DIR` (songs) to save what the decoder heard as `.lab`
files, so you can listen to the song next to them.

## Reference format (`name.lab`)
One chord per line, tab- or space-separated: `start_seconds  end_seconds  label`, labels in
[Harte syntax](https://ismir2005.ismir.net/proceedings/1080.pdf) as mir_eval reads them: `C:maj`, `A:min7`, `D:sus4`,
`B:hdim7` (half-diminished), `C:minmaj7`, `C:maj/3` (E in the bass), `G:7/b7`, `N` (no chord). Cover the whole song
(use `N` for the intro) and make the chords match what is actually played, not a simplified lead sheet.

## From a chord chart
Charts have no timestamps, so `chart-to-lab` needs the tempo and where bar 1 starts:
```
# comments start the line; bars sit between |
| D   | Dsus4 D | Bm . G . | G/B |
```
Tokens in a bar share its beats equally; `.` holds the previous chord; a bar that cannot be divided evenly is an error.
Constant tempo only: for a song that drifts or changes tempo, write the `.lab` by hand (or per section).
Supported symbols are listed in `evaluation/labels.py` (`CHART_SUFFIXES`); anything else raises an error rather
than being guessed. Chords outside the detector's 12 qualities (add9, 6, 9, ...) are kept exactly in the reference,
so the detector is scored honestly on them (`majmin`/`root` still count them; `sevenths` ignores unsupported ones).

## Reading the report
`root`, `majmin`, `sevenths`, `tetrads` are duration-weighted accuracies (WCSR); `*_inv` also demands the right bass
note; `seg` is `1 - max(over-, under-segmentation)`. The corpus row weights songs by length. The *Uncertain flag*
block says how much time the decoder flagged and whether flagged time really was worse, which is how
`UNCERTAIN_BELOW` (app/audio/chords/decoder.py) should be recalibrated once real songs exist. Keep copyrighted
recordings out of git.

