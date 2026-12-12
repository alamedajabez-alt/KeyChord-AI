
"""The worker refuses to start when the audio libraries are missing, instead of claiming songs and failing them."""
import importlib.util
import logging
import sys

import pytest

from app.worker import __main__ as entry


def test_nothing_is_reported_missing_when_everything_is_installed():
    pytest.importorskip("numpy")
    pytest.importorskip("librosa")
    assert entry.missing_audio_modules() == []


def test_missing_modules_are_listed_by_name(monkeypatch):
    real = importlib.util.find_spec
    monkeypatch.setattr(importlib.util, "find_spec", lambda name, *a: None if name in ("numpy", "librosa") else real(name, *a))
    assert entry.missing_audio_modules() == ["numpy", "librosa"]


def test_main_exits_before_touching_the_queue_and_names_the_interpreter_to_fix(monkeypatch, caplog):
    monkeypatch.setattr(entry, "missing_audio_modules", lambda: ["numpy"])
    claimed = []
    monkeypatch.setattr("app.worker.loop.Worker.run_forever", lambda self, stop: claimed.append(1))
    with caplog.at_level(logging.CRITICAL, logger="keychord.worker"), pytest.raises(SystemExit) as exc:
        entry.main()
    assert exc.value.code == 1 and claimed == []
    assert "numpy" in caplog.text and f"{sys.executable} -m pip install" in caplog.text

