from fastapi import APIRouter, Depends, Response

from app.api.deps import get_owned_analysis
from app.models import Analysis
from app.schemas.analyses import AnalysisOut

router = APIRouter(prefix="/analyses", tags=["analyses"])


@router.get("/{analysis_id}", response_model=AnalysisOut)
def get_analysis(response: Response, analysis: Analysis = Depends(get_owned_analysis)) -> Analysis:
    """Status of an analysis (queued -> running -> completed | failed), for polling."""
    response.headers["Cache-Control"] = "no-store"  # a cached "running" would stall the poller
    return analysis
