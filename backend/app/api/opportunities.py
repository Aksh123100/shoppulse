"""
Opportunities API — surfaces revenue opportunities.

Scans on every request instead of serving the background scanner's cache. The live map
shows customers changing stage as orders arrive, and a cached count could disagree with
it (and with who a campaign would reach) for up to a minute.
"""

from datetime import datetime

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.services.opportunities import scan_opportunities

router = APIRouter(prefix="/opportunities", tags=["opportunities"])


@router.get("")
def get_opportunities(db: Session = Depends(get_db)):
    return {
        "opportunities": scan_opportunities(db),
        "last_updated": datetime.utcnow().isoformat(),
    }
