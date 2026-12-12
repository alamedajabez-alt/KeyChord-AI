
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
    assert Settings(env="production", secret_key="a-long-random-value-0123456789abcdef").env == "production"
    assert Settings(env="development").secret_key  # development may keep the placeholder



def test_short_secret_is_rejected_outside_development():
    with pytest.raises(ValueError):
        Settings(env="production", secret_key="too-short")


def test_authentication_cannot_be_switched_off():
    """The old `auth_enabled` flag gave every visitor the same shared dev user. It must not exist any more."""
    assert "auth_enabled" not in Settings.model_fields
    assert not hasattr(Settings(), "auth_enabled")


def test_session_cookie_is_secure_except_in_development():
    assert Settings(env="development").cookie_secure is False
    assert Settings(env="production", secret_key="x" * 40).cookie_secure is True
    assert Settings(env="development", session_cookie_secure=True).cookie_secure is True


def test_wildcard_cors_is_rejected():
    with pytest.raises(ValueError):
        Settings(cors_origins="*")
