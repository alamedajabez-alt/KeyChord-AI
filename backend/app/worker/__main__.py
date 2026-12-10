
"""Entry point:  cd backend && python -m app.worker"""
import importlib.util
import logging
import signal
import sys
import threading

AUDIO_MODULES = ("numpy", "scipy", "librosa", "soundfile")


def missing_audio_modules() -> list[str]:
    """Audio libraries this Python cannot import (checked without importing them: that would take seconds)."""
    return [m for m in AUDIO_MODULES if importlib.util.find_spec(m) is None]


def main() -> None:
    from app.core.config import get_settings
    from app.core.logging import configure_logging
    from app.db.session import SessionLocal
    from app.storage import get_storage
    from app.worker.loop import Worker, WorkerConfig

    configure_logging()
    missing = missing_audio_modules()
    if missing:
        # Fail now, loudly. Starting anyway would claim a song and fail it, which looks like a broken analysis.
        logging.getLogger("keychord.worker").critical(
            "the audio libraries %s are not installed for this Python (%s). Run:  %s -m pip install -r requirements-audio.txt -c constraints.txt",
            ", ".join(missing), sys.executable, sys.executable,
        )
        raise SystemExit(1)
    settings = get_settings()
    stop = threading.Event()

    def request_stop(signum, _frame):
        logging.getLogger("keychord.worker").info("signal %s received; finishing up", signum)
        stop.set()

    signal.signal(signal.SIGTERM, request_stop)
    signal.signal(signal.SIGINT, request_stop)
    Worker(SessionLocal, get_storage(), WorkerConfig.from_settings(settings)).run_forever(stop)


if __name__ == "__main__":  # the guard is required: the "spawn" start method re-imports this module in each child
    main()

