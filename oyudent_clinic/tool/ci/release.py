"""Create a draft only after both platform checks, publish only verified files."""
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import subprocess
import sys
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen
from zipfile import ZipFile

REPO = 'Uuganaa0127/oyudent-hospital-new'
MARKER = '<!-- oyudent-hospital-desktop-v1 -->'
ROOT = Path(__file__).resolve().parents[2]


def require(ok, reason):
    if not ok:
        raise RuntimeError(reason)


def request(path, method='GET', body=None, *, missing=False, asset=None):
    hostname = 'uploads.github.com' if asset else 'api.github.com'
    url = f'https://{hostname}/repos/{REPO}/{path}'
    headers = {'Accept': 'application/vnd.github+json', 'User-Agent': 'Oyudent-Hospital-Release',
               'Authorization': 'Bearer ' + os.environ['GH_TOKEN']}
    data = None
    if asset:
        headers['Content-Type'] = 'application/zip' if asset.suffix == '.zip' else 'text/plain'
        data = asset.read_bytes()
    elif body is not None:
        headers['Content-Type'] = 'application/json'
        data = json.dumps(body).encode()
    try:
        with urlopen(Request(url, data, headers, method=method), timeout=180) as response:
            return json.loads(response.read() or b'null')
    except HTTPError as error:
        if missing and error.code == 404:
            return None
        raise RuntimeError(f'{method} {path} returned HTTP {error.code}') from error


def version_key(tag):
    match = re.fullmatch(r'v(\d+)\.(\d+)\.(\d+)(?:\+(\d+))?', tag)
    return tuple(int(part or '0') for part in match.groups()) if match else None


def candidate(sha, tag):
    if request('git/ref/heads/main')['object']['sha'] != sha:
        print('Another commit is now on main. Skipping this stale run.')
        return False
    published = request('releases/tags/' + quote(tag), missing=True)
    if published and not published['draft']:
        print(f'{tag} is already published. Bump pubspec to publish another build.')
        return False
    latest = request('releases/latest', missing=True)
    if latest:
        key = version_key(latest['tag_name'])
        if key and (key >= version_key(tag) or key[-1] >= version_key(tag)[-1]):
            print('Skipping a version older than or equal to the latest release.')
            return False
    existing = request('git/ref/tags/' + quote(tag), missing=True)
    require(not existing or existing['object']['sha'] == sha, 'Tag already points to another commit.')
    return True


def validate(archive, platform, version, build):
    prefix = ('Oyudent Hospital.app/Contents/Resources/' if platform.startswith('macOS')
              else 'Oyudent-Hospital-' + version + '/')
    with ZipFile(archive) as z:
        # .NET Framework on Windows writes backslash separators. Use the
        # original ZipInfo for reads even when the publisher runs on Linux.
        names = {entry.orig_filename.replace('\\', '/'): entry for entry in z.infolist()}
        require(len(names) == len(z.infolist()) and z.testzip() is None, 'Duplicate or corrupt archive entries.')
        for name in names:
            require(not any(p in ('', '.', '..') or ':' in p or '\0' in p
                            for p in name.removesuffix('/').split('/')), 'Unsafe archive path.')
            require(not re.search(r'(?:^|/)(?:paired-data\.|\.env\b)|\.(?:sqlite\w*|db|pem|key|dpapi|log|dcm|dicom|oyuhospital|pyc)$',
                                  name, re.I), 'Unexpected local data in application archive.')
        data = json.loads(z.read(names[prefix + 'web/version.json']))
        require((data['version'], data['build_number']) == (version, build), 'Mismatched package version.')
        require(prefix + 'server/desktop_update.py' in names, 'Missing updater.')


def assets(directory, version, build):
    result = {}
    for platform in ('Windows-x64', 'macOS-universal'):
        archive = directory / f'Oyudent-Hospital-{version}-{platform}.zip'
        validate(archive, platform, version, build)
        result[archive] = sha256(archive.read_bytes()).hexdigest()
    sums = directory / 'SHA256SUMS'
    sums.write_bytes(''.join(f'{digest}  {p.name}\n' for p, digest in result.items()).encode('ascii'))
    result[sums] = sha256(sums.read_bytes()).hexdigest()
    return result


def upload(sha, tag, files):
    # Resume only drafts created by this workflow. A retry may have rebuilt
    # different bytes, so recheck each existing asset before reusing it.
    drafts = [d for d in request('releases?per_page=100') if d['draft'] and d['tag_name'] == tag]
    require(len(drafts) <= 1, 'Ambiguous release drafts.')
    payload = dict(tag_name=tag, name='Oyudent Hospital ' + tag, target_commitish=sha,
                   draft=True, prerelease=False, body=MARKER + '\n\n'
                   'Windows x64 and universal macOS evaluation packages. Use fictional records. '
                   'Back up the clinic profile and update the main computer and workstations together. '
                   'Close the previous version and extract the full archive for first installation. '
                   'The Mac build is ad hoc signed and needs Python 3.11+ for clinic modes.\n\n'
                   f'[Release notes](https://github.com/{REPO}/blob/{sha}/oyudent_clinic/CHANGELOG.md)')
    if drafts:
        require((drafts[0]['body'] or '').startswith(MARKER), 'Refusing to change a manually created draft.')
        release = request(f"releases/{drafts[0]['id']}", 'PATCH', payload)
    else:
        release = request('releases', 'POST', payload)
    require(release['draft'] and release['target_commitish'] == sha, 'Unexpected draft commit.')
    path = f"releases/{release['id']}"
    expected = {p.name: ('sha256:' + digest, p.stat().st_size) for p, digest in files.items()}

    def verified(a):
        return a['state'] == 'uploaded' and (a.get('digest'), a['size']) == expected[a['name']]

    existing = set()
    for asset in request(path + '/assets'):
        require(asset['name'] in expected, 'Unexpected asset in automatic draft.')
        if verified(asset):
            existing.add(asset['name'])
        else:
            request(f"releases/assets/{asset['id']}", 'DELETE')
    for p in files:
        if p.name not in existing:
            request(path + '/assets?name=' + quote(p.name), 'POST', asset=p)
    uploaded = request(path + '/assets')
    require(len(uploaded) == len(expected) and {a['name'] for a in uploaded} == set(expected)
            and all(verified(a) for a in uploaded), 'Asset verification failed. Release remains a draft.')
    if not candidate(sha, tag):
        return
    fresh = request(path)
    require(fresh['draft'] and fresh['target_commitish'] == sha and fresh['tag_name'] == tag,
            'Release changed during upload.')
    result = request(path, 'PATCH', {'draft': False, 'make_latest': 'true'})
    require(not result['draft'] and result['tag_name'] == tag and not result['prerelease'],
            'Release publication failed.')
    print('Published', result['html_url'])


def main(mode):
    require(os.environ['GITHUB_REPOSITORY'] == REPO and os.environ['GITHUB_REF'] == 'refs/heads/main',
            'Use the release workflow on main.')
    sha = os.environ['GITHUB_SHA']
    require(re.fullmatch(r'[0-9a-f]{40}', sha), 'Invalid commit.')
    metadata = json.loads(subprocess.check_output(['node', 'tool/version.cjs'], cwd=ROOT))
    version, build = metadata['version'], metadata['build_number']
    tag = f'v{version}+{build}'
    require(version_key(tag), 'Malformed desktop version.')
    ready = candidate(sha, tag)
    if mode == 'plan':
        latest = None if ready else request('releases/latest', missing=True)
        recheck = bool(latest and latest['tag_name'] == tag and request('git/ref/heads/main')['object']['sha'] == sha)
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as result:
            print('build=' + str(ready).lower(), 'version=' + version,
                  'recheck=' + str(recheck).lower(), sep='\n', file=result)
    elif mode == 'publish' and ready:
        upload(sha, tag, assets(ROOT / 'build/verified', version, build))


if __name__ == '__main__':
    main(sys.argv[1])
