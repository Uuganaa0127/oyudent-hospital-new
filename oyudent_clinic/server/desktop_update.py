"""Local desktop updater. No clinic configuration, records, or credentials enter a request."""
from dataclasses import dataclass
from hashlib import sha256
from http.client import HTTPException
from io import BytesIO
import json
from pathlib import Path
import re
import sys
import tempfile
from threading import Lock, Thread
import time
from urllib.parse import quote, urlsplit
from urllib.request import build_opener, HTTPRedirectHandler, Request

REPO = 'Uuganaa0127/oyudent-hospital-new'
FEED = f'https://api.github.com/repos/{REPO}/releases?per_page=30'
DOWNLOAD = f'https://github.com/{REPO}/releases/download/'
BINARY_HOSTS = frozenset(('release-assets.githubusercontent.com', 'objects.githubusercontent.com',
                          'github-releases.githubusercontent.com'))
PLATFORMS = {'win32': 'Windows-x64', 'darwin': 'macOS-universal'}
ARCHIVE_LIMIT = 512 * 1024 * 1024
TAG = re.compile(r'v((?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4})\.(?:0|[1-9]\d{0,4}))\+([1-9]\d{0,4})')
BUSY = frozenset(('checking', 'downloading', 'verifying', 'preparing'))


class IntegrityError(ValueError):
    """Reject incomplete or unverified packages without invoking the installer."""


class AssetRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        u = urlsplit(newurl)
        if (not req.full_url.startswith(DOWNLOAD) or u.scheme != 'https' or u.netloc not in BINARY_HOSTS
                or u.fragment):
            raise IntegrityError('Unexpected download redirect')
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def transfer(url, output, limit, progress=None):
    # Only URLs constructed below from fixed repository paths are requested.
    if url != FEED and not url.startswith(DOWNLOAD):
        raise IntegrityError('Unexpected release source')
    request = Request(url, headers={'User-Agent': 'Oyudent-Hospital-Updater',
                                    'Accept': 'application/vnd.github+json' if url == FEED else 'application/octet-stream'})
    deadline = time.monotonic() + (20 if url == FEED else 600)
    digest = sha256()
    total = 0
    with build_opener(AssetRedirect()).open(request, timeout=12) as response:
        if response.status != 200 or int(response.headers.get('Content-Length', '0')) > limit:
            raise IntegrityError('Unexpected response')
        while True:
            if time.monotonic() > deadline:
                raise TimeoutError()
            chunk = response.read(256 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if total > limit:
                raise IntegrityError('Too much data')
            output.write(chunk)
            digest.update(chunk)
            if progress:
                progress(total)
    return total, digest.hexdigest()


@dataclass(frozen=True)
class Asset:
    name: str
    size: int
    digest: str


@dataclass(frozen=True)
class Release:
    tag: str
    version: str
    build: int
    package: Asset
    checksums: Asset


def numeric(version, build):
    match = TAG.fullmatch(f'v{version}+{build}')
    if not match:
        raise IntegrityError('Invalid version')
    numbers = (*map(int, version.split('.')), int(build))
    if max(numbers) > 65534:
        raise IntegrityError('Invalid component')
    return numbers


def choose(rows, current, platform):
    if not isinstance(rows, list) or platform not in PLATFORMS:
        raise IntegrityError('Invalid release feed or platform')
    installed = numeric(current['version'], current['build_number'])
    candidates = []
    for row in rows:
        if not isinstance(row, dict) or row.get('draft') is not False or row.get('prerelease') is not False:
            continue
        tag = row.get('tag_name')
        match = TAG.fullmatch(tag) if isinstance(tag, str) else None
        if not match:
            continue
        version, build = match.groups()
        rank = numeric(version, build)
        if rank > installed and rank[-1] > installed[-1]:
            candidates.append((rank, row, version, int(build)))
    if not candidates:
        return None
    _, row, version, build = max(candidates, key=lambda candidate: candidate[0])
    def asset(name, limit):
        matches = [a for a in row.get('assets', []) if isinstance(a, dict) and a.get('name') == name]
        if len(matches) != 1:
            raise IntegrityError('Missing or duplicate asset')
        data = matches[0]
        digest = str(data.get('digest', ''))
        size = data.get('size')
        if (data.get('state') != 'uploaded' or type(size) is not int or not 0 < size <= limit
                or not re.fullmatch('sha256:[0-9a-f]{64}', digest)):
            raise IntegrityError('Unverified asset')
        return Asset(name, size, digest[7:])
    name = f'Oyudent-Hospital-{version}-{PLATFORMS[platform]}.zip'
    return Release(row['tag_name'], version, build, asset(name, ARCHIVE_LIMIT), asset('SHA256SUMS', 32768))


def get_asset(release, asset, output, fetch, progress=None):
    url = DOWNLOAD + quote(release.tag, safe='') + '/' + asset.name
    size, actual = fetch(url, output, asset.size, progress)
    if size != asset.size or actual != asset.digest:
        raise IntegrityError('Download did not match published metadata')


def install(release, adapter, update, fetch=transfer):
    sums = BytesIO()
    get_asset(release, release.checksums, sums, fetch)
    rows = sums.getvalue().decode('ascii').splitlines()
    checks = [m[1] for line in rows if (m := re.fullmatch(r'([a-f0-9]{64}) [ *](\S+)', line))
              and m[2] == release.package.name]
    if checks != [release.package.digest]:
        raise IntegrityError('Package checksum mismatch')
    with tempfile.TemporaryDirectory(prefix='oyudent-release-') as directory:
        archive = Path(directory) / release.package.name
        with archive.open('xb') as output:
            get_asset(release, release.package, output, fetch, lambda n: update('downloading', n))
        update('verifying', release.package.size)
        # Re-read the exact file that the native platform will install.
        with archive.open('rb') as stream:
            digest = sha256()
            for chunk in iter(lambda: stream.read(1024 * 1024), b''):
                digest.update(chunk)
        if digest.hexdigest() != release.package.digest:
            raise IntegrityError('Local archive changed')
        update('preparing', release.package.size)
        adapter.prepare(archive, release.version, release.build, release.package.digest)


class Manager:
    def __init__(self, current, adapter, preference, platform=sys.platform, fetch=transfer):
        self.current, self.adapter, self.preference = current, adapter, Path(preference)
        self.platform, self.fetch = platform, fetch
        self.lock = Lock()
        self.candidate = None
        self.phase, self.done = 'idle', 0
        try:
            self.automatic = self.preference.read_bytes() != b'off'
        except OSError:
            self.automatic = True

    def snapshot(self):
        with self.lock:
            item = self.candidate
            return dict(phase=self.phase, automatic=self.automatic, done=self.done,
                        total=item.package.size if item else 0, target=item.tag if item else '')

    def request(self, action):
        with self.lock:
            if action in ('enable', 'disable'):
                self.preference.parent.mkdir(parents=True, exist_ok=True)
                self.preference.write_bytes(b'on' if action == 'enable' else b'off')
                self.automatic = action == 'enable'
                return
            if self.phase in BUSY or self.phase == 'ready':
                return
            if action == 'startup' and (not self.automatic or self.phase != 'idle'):
                return
            if action == 'install':
                if self.phase != 'available' or not self.candidate:
                    raise ValueError('Check for updates first')
                self.phase = 'downloading'
            elif action in ('startup', 'check'):
                self.phase = 'checking'
                self.candidate = None
            else:
                raise ValueError('Unknown action')
            self.done = 0
        Thread(target=self.run, args=(action,), name='hospital-update', daemon=True).start()

    def update(self, phase, done=0):
        with self.lock:
            self.phase, self.done = phase, done

    def run(self, action):
        try:
            data = BytesIO()
            self.fetch(FEED, data, 4 * 1024 * 1024)
            release = choose(json.loads(data.getvalue()), self.current, self.platform)
            with self.lock:
                old = self.candidate
                self.candidate = release
                if not release:
                    self.phase = 'current'
                    return
                # Manual installation is bound to the exact asset the user reviewed.
                if (action == 'install' and old != release) or (action != 'install' and not self.automatic):
                    self.phase = 'available'
                    return
                self.phase = 'downloading'
            install(release, self.adapter, self.update, self.fetch)
            self.update('ready', release.package.size)
        except (IntegrityError, ValueError, TypeError, KeyError):
            self.update('invalid')
        except (OSError, HTTPException):
            self.update('install_error' if self.phase == 'preparing' else 'offline')
        except Exception:
            self.update('install_error')


def for_desktop(root, data):
    if sys.platform not in PLATFORMS:
        return None
    try:
        if sys.platform == 'darwin':
            import update_mac as adapter
        else:
            import update_windows as adapter
        if not adapter.is_supported():
            return None
        current = json.loads((Path(root) / 'web' / 'version.json').read_bytes())
        if current.get('app_name') != 'oyudent_clinic':
            return None
        numeric(current['version'], current['build_number'])
        return Manager(current, adapter, Path(data) / 'desktop-updates')
    except (ImportError, OSError, AttributeError, KeyError, ValueError, TypeError):
        return None


def handle(handler):
    """Only the desktop's loopback UI. The shared clinic API has no installation route."""
    port = handler.server.server_port
    host = f'127.0.0.1:{port}'
    h = handler.headers
    if (handler.client_address[0] != '127.0.0.1' or h.get_all('Host') != [host] or
            h.get_all('Origin') != ['http://' + host] or h.get_all('X-Hospital-Update') != ['1'] or
            h.get('Sec-Fetch-Site', 'same-origin') != 'same-origin' or
            h.get_content_type() != 'application/json' or h.get('Transfer-Encoding') is not None or
            h.get_all('Content-Length') != ['2'] or handler.rfile.read(2) != b'{}'):
        return handler.send_error(403)
    action = handler.path.removeprefix('/desktop-update/')
    if action not in ('startup', 'check', 'status', 'enable', 'disable', 'install'):
        return handler.send_error(404)
    manager = getattr(handler.server, 'updater', None)
    try:
        if manager and action != 'status':
            manager.request(action)
    except (ValueError, OSError):
        return handler.send_error(409)
    payload = json.dumps(manager.snapshot() if manager else {'phase': 'unsupported'}).encode('ascii')
    handler.send_response(200)
    handler.send_header('Content-Type', 'application/json')
    handler.send_header('Cache-Control', 'no-store')
    handler.send_header('Content-Length', str(len(payload)))
    handler.end_headers()
    handler.wfile.write(payload)
