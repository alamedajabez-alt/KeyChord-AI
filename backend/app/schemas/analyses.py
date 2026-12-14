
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


class VoicingOut(BaseModel):
    """A SUGGESTED playable voicing (rule-based). It is an arrangement of the detected chord, not what was played."""

    model_config = ConfigDict(from_attributes=True)

    left_hand_notes: list[str]   # ["C2", "G2"]  scientific pitch, sharps
    right_hand_notes: list[str]  # ["E4", "G4", "C5"]
    voicing_type: str            # "suggested_basic" | "user_edited"


class ChordOut(BaseModel):
    """One detected chord. `voicing` is a separate suggestion, never part of the detection."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    chord_name: str
    root_note: str
    chord_quality: str
    bass_note: str | None
    start_time: float
    end_time: float
    confidence: float   # 0..1, relative (not a calibrated probability)
    inversion: int | None  # 0 root position, 1..3 = that chord tone in the bass, null = unknown / non-chord bass
    uncertain: bool     # the decoder is not sure: invite a manual check
    source: Literal["detected", "manual"]
    voicing: VoicingOut | None


class NoteOut(BaseModel):
    """One transcribed note (Basic Pitch, Phase 11). Always a separate list from the chords."""

    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    pitch: int           # MIDI number
    note_name: str
    octave: int
    start_time: float
    end_time: float
    confidence: float
    estimated_hand: Literal["left", "right", "unknown"]  # an ESTIMATE

