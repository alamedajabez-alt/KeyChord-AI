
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
    database_url: str = "postgresql+psycopg://keychord:keychord@localhost:5432/keychord"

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

    auth_enabled: bool = False
    secret_key: str = DEFAULT_SECRET

    @model_validator(mode="after")
    def _check(self) -> "Settings":
        if not self.storage_root.is_absolute():
            self.storage_root = (BACKEND_DIR / self.storage_root).resolve()
        if self.env != "development" and self.secret_key == DEFAULT_SECRET:
            raise ValueError("KEYCHORD_SECRET_KEY must be changed from the default outside development")
        return self

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()

