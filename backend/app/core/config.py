
"""Central configuration. Every tunable comes from environment variables (prefix KEYCHORD_)."""
from functools import lru_cache
from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


# backend/app/core/config.py -> backend/. Paths are anchored here, NOT to the working directory, so the API,
# the worker and Alembic always read the same .env and the same storage folder wherever they are started from.
BACKEND_DIR = Path(__file__).resolve().parents[2]
DEFAULT_SECRET = "change-me"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="KEYCHORD_", env_file=BACKEND_DIR / ".env", extra="ignore")

    env: str = "development"
    database_url: str = "postgresql+psycopg://keychord:keychord@localhost:5433/keychord"

    storage_backend: str = "local"  # "local" now; "s3" later behind the same interface
    storage_root: Path = BACKEND_DIR / "storage_data"  # a relative value is resolved against backend/

    cors_origins: str = "http://localhost:5173"

    max_upload_mb: int = Field(default=50, ge=1)
    max_duration_seconds: int = Field(default=600, ge=10)
    analysis_timeout_seconds: int = Field(default=900, ge=30)

    # Worker loop (python -m app.worker)
    worker_poll_interval_seconds: float = Field(default=2.0, gt=0)
    worker_stale_grace_seconds: int = Field(default=120, ge=0)  # slack beyond the timeout before a running job counts as orphaned
    worker_max_attempts: int = Field(default=3, ge=1)  # a job that kills its worker this many times is failed, not retried forever

    # Authentication is ALWAYS on: there is no switch and no shared/anonymous user. (The old
    # `auth_enabled=false` mode gave every visitor the same seeded dev user, so everyone shared one library.)
    secret_key: str = DEFAULT_SECRET  # keys the session-token HMAC; must be a long random value outside development
    session_ttl_days: int = Field(default=30, ge=1, le=365)
    session_cookie_name: str = "keychord_session"
    # None = secure by default: the cookie is marked Secure (HTTPS only) everywhere except env=development.
    session_cookie_secure: bool | None = None
    registration_open: bool = True  # set false to stop new sign-ups once your own accounts exist

    @model_validator(mode="after")
    def _check(self) -> "Settings":
        if not self.storage_root.is_absolute():
            self.storage_root = (BACKEND_DIR / self.storage_root).resolve()
        if self.env != "development" and self.secret_key == DEFAULT_SECRET:
            raise ValueError("KEYCHORD_SECRET_KEY must be changed from the default outside development")
        if self.env != "development" and len(self.secret_key) < 32:
            raise ValueError("KEYCHORD_SECRET_KEY must be at least 32 characters outside development")
        if "*" in self.cors_origin_list:
            raise ValueError("KEYCHORD_CORS_ORIGINS cannot contain '*': credentialed requests need explicit origins")
        return self

    @property
    def cookie_secure(self) -> bool:
        return self.session_cookie_secure if self.session_cookie_secure is not None else self.env != "development"

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()

