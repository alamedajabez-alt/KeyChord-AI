
from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.api.deps import get_owned_analysis
from app.db.session import get_db
from app.models import Analysis, DetectedChord, DetectedNote
from app.schemas.analyses import AnalysisOut, ChordOut, NoteOut, VoicingOut

router = APIRouter(prefix="/analyses", tags=["analyses"])


@router.get("/{analysis_id}", response_model=AnalysisOut)
def get_analysis(response: Response, analysis: Analysis = Depends(get_owned_analysis)) -> Analysis:
    """Status of an analysis (queued -> running -> completed | failed), for polling."""
    response.headers["Cache-Control"] = "no-store"  # a cached "running" would stall the poller
    return analysis


def _require_completed(analysis: Analysis, what: str) -> None:
    if analysis.status != "completed":
        # 409: the request is fine, the analysis just isn't in a state that has results (yet, or ever)
        raise HTTPException(status_code=409, detail=f"This analysis is {analysis.status}, so it has no {what}.")


@router.get("/{analysis_id}/chords", response_model=list[ChordOut])
def get_chords(analysis: Analysis = Depends(get_owned_analysis), db: Session = Depends(get_db)) -> list[ChordOut]:
    """Detected chords in time order, each with its suggested voicing (null if none was stored)."""
    _require_completed(analysis, "chords")
    chords = db.scalars(
        select(DetectedChord)
        .where(DetectedChord.analysis_id == analysis.id)
        .options(selectinload(DetectedChord.voicings))
        .order_by(DetectedChord.start_time, DetectedChord.id)
    ).all()
    out = []
    for c in chords:
        # an edited voicing, once editing exists, wins over the generated suggestion
        voicing = next((v for v in c.voicings if v.voicing_type == "user_edited"), c.voicings[0] if c.voicings else None)
        out.append(
            ChordOut(
                **{f: getattr(c, f) for f in ChordOut.model_fields if f != "voicing"},
                voicing=VoicingOut.model_validate(voicing) if voicing else None,
            )
        )
    return out


@router.get("/{analysis_id}/notes", response_model=list[NoteOut])
def get_notes(analysis: Analysis = Depends(get_owned_analysis), db: Session = Depends(get_db)) -> list[DetectedNote]:
    """Transcribed notes in time order. Empty until note transcription (Phase 11) exists: never invented."""
    _require_completed(analysis, "notes")
    return list(
        db.scalars(
            select(DetectedNote)
            .where(DetectedNote.analysis_id == analysis.id)
            .order_by(DetectedNote.start_time, DetectedNote.pitch, DetectedNote.id)
        )
    )

