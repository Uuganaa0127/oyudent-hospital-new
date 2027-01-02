"""Mac-only server/tour.py. A new local sample for each launch with no saved password."""
from pathlib import Path
import secrets
from tempfile import TemporaryDirectory

import passport_demo

_session = None


def open_sample(directory: Path):
    global _session
    if _session is not None:
        raise RuntimeError("Sample already initialized")
    # Outside the persistent clinic tree. The desktop service owns this temporary
    # directory for the life of the process. Never seed a real clinic or reuse it.
    _session = TemporaryDirectory(prefix="oyudent-dentist-")
    database = Path(_session.name) / "sample.sqlite"
    password = secrets.token_urlsafe(32)
    passport_demo.seed(database, password, full=True)
    return database, password
