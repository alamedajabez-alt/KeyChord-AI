import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict

AnalysisStatus = Literal["queued", "running", "completed", "failed"]


class AnalysisStarted(BaseModel):
    """Response to POST /songs/{id}/analyze. Poll GET /analyses/{analysis_id} with it."""

    analysis_id: uuid.UUID
    status: AnalysisStatus


class AnalysisOut(BaseModel):
    """Status of one analysis job. Chords and notes are separate endpoints; this stays small so it is cheap to poll."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    song_id: uuid.UUID
    status: AnalysisStatus
    stage: str | None
    progress: float  # 0..1
    error_message: str | None  # user-safe text set by the worker; set only when status == "failed"
    estimated_key: str | None
    key_confidence: float | None
    alternative_keys: list | None
    tempo: float | None
    analysis_version: str
    created_at: datetime
    started_at: datetime | None
    completed_at: datetime | None
