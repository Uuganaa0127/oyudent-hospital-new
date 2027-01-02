"""Check the public release through the desktop client, with no token or install."""
from io import BytesIO
import json
from pathlib import Path
import subprocess
import sys
import time

import release

sys.path.insert(0, str(release.ROOT / 'server'))
import desktop_update as client


class VerifyOnly:
    """Validate the exact bytes the updater would hand to the native installer."""
    @staticmethod
    def prepare(archive, version, build, digest):
        platform = 'macOS-universal' if archive.name.endswith('-macOS-universal.zip') else 'Windows-x64'
        release.validate(archive, platform, version, str(build))
        print(f'Verified {archive.name} ({archive.stat().st_size} bytes) sha256:{digest}', flush=True)


def check(current, fetch=client.transfer):
    feed = BytesIO()
    fetch(client.FEED, feed, 4 * 1024 * 1024)
    rows = json.loads(feed.getvalue())
    expected = 'v' + current['version'] + '+' + current['build_number']
    previous = dict(version='0.0.0', build_number='1')
    for platform in client.PLATFORMS:
        candidate = client.choose(rows, previous, platform)
        if not candidate or candidate.tag != expected:
            raise RuntimeError(f'{expected} is not yet the latest public desktop update.')
        if client.choose(rows, current, platform) is not None:
            raise RuntimeError('Current version incorrectly offered an update.')
        client.install(candidate, VerifyOnly, lambda *_: None, fetch=fetch)


def main():
    current = json.loads(subprocess.check_output(['node', 'tool/version.cjs'], cwd=release.ROOT))
    for attempt in range(5):
        try:
            check(current)
            return
        except (RuntimeError, OSError) as error:
            if attempt == 4:
                raise
            # A newly published tag can take time to reach anonymous API clients.
            print(type(error).__name__, 'while reading the public release. Retrying.', flush=True)
            time.sleep(15 * (attempt + 1))


if __name__ == '__main__':
    main()
