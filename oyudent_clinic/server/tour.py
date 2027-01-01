"""Persistent fictional clinic, isolated from both the shared clinic and the old local demo."""
from pathlib import Path
import secrets
import tempfile


def open_sample(directory: Path):
    from telegram_alerts import _dpapi
    import passport_demo

    # Keep both the login and sample database in a separate, user-local directory.
    # Never seed an existing database or place example accounts in the real clinic.
    if not directory.exists():
        directory.parent.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=directory.parent) as temp:
            folder = Path(temp) / 'sample'
            token = secrets.token_urlsafe(32)
            passport_demo.seed(folder / 'sample.sqlite', token, full=True)
            (folder / 'sample.dpapi').write_bytes(_dpapi(token.encode('ascii')))
            folder.rename(directory)
    key = directory / 'sample.dpapi'
    db = directory / 'sample.sqlite'
    if not db.is_file() or not key.is_file() or db.is_symlink() or key.is_symlink():
        raise ValueError('Incomplete sample clinic.')
    return db, _dpapi(key.read_bytes(), decrypt=True).decode('ascii')
