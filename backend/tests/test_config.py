
import pytest

from app.core.config import BACKEND_DIR, Settings


def test_relative_storage_root_is_anchored_to_backend_not_the_working_directory(monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    s = Settings(storage_root="./somewhere")
    assert s.storage_root == (BACKEND_DIR / "somewhere").resolve()


def test_default_storage_root_is_absolute():
    assert Settings().storage_root.is_absolute()


def test_default_secret_is_rejected_outside_development():
    with pytest.raises(ValueError):
        Settings(env="production", secret_key="change-me")
    assert Settings(env="production", secret_key="a-long-random-value").env == "production"
    assert Settings(env="development").secret_key  # development may keep the placeholder

