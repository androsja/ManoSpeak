#!/usr/bin/env python3
"""Capture a verified local backup of the production Firebase project.

Read-only for production data. The only cloud write is the native Firestore
export, which lands in the private backup bucket before it is downloaded.
Nothing is ever deleted. See docs/FIREBASE_BACKUPS.md.

    python3 scripts/backup-firebase.py                    # new backup
    python3 scripts/backup-firebase.py --resume <STAMP>   # continue a failed run
    python3 scripts/backup-firebase.py --verify <STAMP>   # recheck local checksums
"""
import argparse
import base64
import concurrent.futures
import datetime
import gzip
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

PROJECT = 'vozual-lsc-prod'
BUCKET = 'vozual-lsc-prod-firestore-backup-20261130'
REPO = pathlib.Path(__file__).resolve().parent.parent
ARCHIVE = pathlib.Path(os.environ.get('VOZUAL_FIREBASE_ARCHIVE_DIR')
                       or REPO.parent / 'Vozual-Firebase-Backups' / PROJECT)
MIN_FREE_BYTES = 10 * 1024 ** 3
STAMP = re.compile(r'\d{4}-\d{2}-\d{2}T\d{6}Z')
FIRESTORE = 'https://firestore.googleapis.com/v1/'
DATABASE = f'projects/{PROJECT}/databases/(default)'


def log(message):
    print(f'[backup] {message}', flush=True)


def run(args, **options):
    result = subprocess.run(args, capture_output=True, text=True, **options)
    if result.returncode:
        raise RuntimeError(f'{args[0]} {args[1]} failed: {result.stderr.strip()[-600:]}')
    return result.stdout


def token():
    if time.time() - token.at > 1500:
        token.value, token.at = run(['gcloud', 'auth', 'print-access-token']).strip(), time.time()
    return token.value


token.value, token.at = '', 0


def request(url, body=None):
    headers = {'Authorization': 'Bearer ' + token(), 'X-Goog-User-Project': PROJECT}
    data = None
    if body is not None:
        headers['Content-Type'], data = 'application/json', json.dumps(body).encode()
    for attempt in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers), timeout=90) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            # Only reads are retried, so a second export can never be started.
            if body is not None or error.code not in (429, 500, 503) or attempt == 3:
                raise RuntimeError(f'HTTP {error.code} for {url.split("?")[0]}') from error
            time.sleep(5 * (attempt + 1))


def api(url, body=None):
    return json.loads(request(url, body))


def listing(url, key):
    """Read every page so that a growing project is never truncated silently."""
    items, page = [], ''
    while True:
        separator = '&' if '?' in url else '?'
        data = api(url + (f'{separator}pageToken={urllib.parse.quote(page, safe="")}' if page else ''))
        items.extend(data.get(key, []))
        page = data.get('nextPageToken', '')
        if not page:
            return {key: items}


def write(path, value):
    path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
    if isinstance(value, bytes):
        path.write_bytes(value)
    else:
        path.write_text(json.dumps(value, indent=2, ensure_ascii=False) + '\n', encoding='utf-8')


def digest(path, algorithm='sha256'):
    value = hashlib.new(algorithm)
    with path.open('rb') as source:
        for block in iter(lambda: source.read(1024 * 1024), b''):
            value.update(block)
    return value


def start_export(root, stamp):
    state = root / 'firestore-export-operation.json'
    if not state.exists():
        operation = api(f'{FIRESTORE}{DATABASE}:exportDocuments',
                        {'outputUriPrefix': f'gs://{BUCKET}/{stamp}/firestore'})
        write(state, {'name': operation['name']})
        log('Firestore export started.')
    return json.loads(state.read_text())['name']


def finish_export(root, stamp, name):
    deadline = time.time() + 3600
    while True:
        operation = api(FIRESTORE + name)
        if operation.get('done'):
            break
        if time.time() > deadline:
            raise RuntimeError(f'The export is still running; continue with --resume {stamp}.')
        time.sleep(15)
    if operation.get('error') or operation['metadata'].get('operationState') != 'SUCCESSFUL':
        raise RuntimeError(f'Firestore export failed: {operation.get("error")}')
    write(root / 'ServiceInventory/firestore-export-status.json', operation)

    prefix = f'{stamp}/firestore/'
    objects = listing(f'https://storage.googleapis.com/storage/v1/b/{BUCKET}/o?prefix={prefix}', 'items')['items']
    log(f'Downloading {len(objects)} Firestore files '
        f'({sum(int(item["size"]) for item in objects) / 1e9:.2f} GB)...')
    target = root / 'Firestore'
    target.mkdir(exist_ok=True, mode=0o700)
    run(['gcloud', 'storage', 'rsync', '--recursive', f'gs://{BUCKET}/{prefix}', str(target)])
    for item in objects:
        path = target / item['name'][len(prefix):]
        if not path.is_file() or path.stat().st_size != int(item['size']):
            raise RuntimeError(f'Incomplete Firestore file: {path.name}')
        # Composite objects have no MD5; gcloud already checked their CRC32C.
        if item.get('md5Hash') and base64.b64encode(digest(path, 'md5').digest()).decode() != item['md5Hash']:
            raise RuntimeError(f'Firestore checksum mismatch: {path.name}')
    if not (target / 'firestore.overall_export_metadata').is_file():
        raise RuntimeError('The Firestore export has no overall metadata file.')
    return {'documents': int(operation['metadata']['progressDocuments']['completedWork']), 'files': len(objects)}


def capture_auth(root):
    path = root / 'Authentication/users.json'
    path.parent.mkdir(exist_ok=True, mode=0o700)
    run(['firebase', 'auth:export', str(path), '--format=json', '--project', PROJECT])
    base = f'https://identitytoolkit.googleapis.com/admin/v2/projects/{PROJECT}'
    # The hash parameters in this file are required to import password accounts.
    write(root / 'Authentication/project-config.json', api(base + '/config'))
    write(root / 'Authentication/default-idp-configs.json',
          listing(base + '/defaultSupportedIdpConfigs?pageSize=100', 'defaultSupportedIdpConfigs'))
    return {'accounts': len(json.loads(path.read_text()).get('users', []))}


def capture_config(root):
    groups = f'{FIRESTORE}{DATABASE}/collectionGroups/-'
    write(root / 'ProjectConfig/remoteconfig-active.json',
          api(f'https://firebaseremoteconfig.googleapis.com/v1/projects/{PROJECT}/remoteConfig'))
    write(root / 'ProjectConfig/firestore-indexes.json', listing(groups + '/indexes', 'indexes'))
    write(root / 'ProjectConfig/firestore-fields.json',
          listing(groups + '/fields?filter=indexConfig.usesAncestorConfig=false', 'fields'))
    rules = 'https://firebaserules.googleapis.com/v1/'
    releases = listing(f'{rules}projects/{PROJECT}/releases?pageSize=100', 'releases')
    write(root / 'ProjectConfig/rule-releases.json', releases)
    for name in {release['rulesetName'] for release in releases['releases']}:
        write(root / f'ProjectConfig/deployed-rules/{name.rsplit("/", 1)[-1]}.json', api(rules + name))
    inventory = {
        'enabled-services': ['services', 'list', '--enabled'],
        'cloud-run-services': ['run', 'services', 'list', '--region=us-central1'],
        'scheduler-jobs': ['scheduler', 'jobs', 'list', '--location=us-central1'],
        'pubsub-topics': ['pubsub', 'topics', 'list'],
        'pubsub-subscriptions': ['pubsub', 'subscriptions', 'list'],
        'eventarc-triggers': ['eventarc', 'triggers', 'list', '--location=us-central1'],
        'service-accounts': ['iam', 'service-accounts', 'list'],
    }
    for name, args in inventory.items():
        write(root / f'ServiceInventory/{name}.json',
              json.loads(run(['gcloud', *args, f'--project={PROJECT}', '--format=json'])))
    write(root / 'ServiceInventory/project-iam.json',
          json.loads(run(['gcloud', 'projects', 'get-iam-policy', PROJECT, '--format=json'])))
    return {'ruleReleases': len(releases['releases'])}


def capture_functions(root):
    functions = listing(f'https://cloudfunctions.googleapis.com/v2/projects/{PROJECT}/locations/-/functions?pageSize=100',
                        'functions')['functions']
    if not functions:
        raise RuntimeError('No deployed Functions were found.')

    def save(function):
        folder = root / 'FunctionsDeployed' / function['name'].rsplit('/', 1)[-1]
        write(folder / 'config.json', function)
        source = function['buildConfig']['source']['storageSource']
        archive = folder / 'function-source.zip'
        archive.write_bytes(request(
            f'https://storage.googleapis.com/storage/v1/b/{source["bucket"]}/o/'
            f'{urllib.parse.quote(source["object"], safe="")}?alt=media&generation={source["generation"]}'))
        with zipfile.ZipFile(archive) as bundle:
            if bundle.testzip() is not None:
                raise RuntimeError(f'Damaged Function source: {folder.name}')
        service = function['serviceConfig']['service'].split('/')
        write(folder / 'run-iam.json', json.loads(run([
            'gcloud', 'run', 'services', 'get-iam-policy', service[-1], f'--region={service[3]}',
            f'--project={PROJECT}', '--format=json'])))
        return folder.name

    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        return {'names': sorted(pool.map(save, functions))}


def capture_hosting(root):
    base = 'https://firebasehosting.googleapis.com/v1beta1/'
    total = 0
    for site in listing(f'{base}projects/{PROJECT}/sites?pageSize=100', 'sites')['sites']:
        name = site['name'].rsplit('/', 1)[-1]
        folder = root / 'HostingDeployed' / name
        releases = api(f'{base}sites/{name}/releases?pageSize=1').get('releases', [])
        if not releases or not releases[0].get('version'):
            continue
        version = releases[0]['version']
        write(folder / 'active-version.json', version)
        files = listing(f'{base}{version["name"]}/files?pageSize=1000', 'files')['files']
        write(folder / 'files.json', files)
        for item in files:
            relative = item['path'].lstrip('/')
            if '..' in pathlib.PurePosixPath(relative).parts:
                raise RuntimeError('Unexpected Hosting path.')
            address = f'https://{name}.web.app/' + urllib.parse.quote(relative)
            with urllib.request.urlopen(urllib.request.Request(
                    address, headers={'Accept-Encoding': 'gzip'}), timeout=60) as response:
                payload, encoding = response.read(), response.headers.get('Content-Encoding')
            # Hosting publishes the SHA-256 of the gzip payload.
            if encoding == 'gzip':
                if hashlib.sha256(payload).hexdigest() != item['hash']:
                    raise RuntimeError(f'Hosting checksum mismatch: {relative}')
                payload = gzip.decompress(payload)
            write(folder / 'files' / relative, payload)
            total += 1
    return {'files': total}


def node_environment():
    """The publisher requires Node 24; use the nvm copy when PATH has another."""
    environment = dict(os.environ)
    if not run(['node', '--version']).startswith('v24.'):
        versions = sorted((pathlib.Path.home() / '.nvm/versions/node').glob('v24.*/bin'))
        if not versions:
            raise RuntimeError('Node 24 LTS is required for the sign backup.')
        environment['PATH'] = f'{versions[-1]}:{environment["PATH"]}'
    return environment


def capture_signs(root):
    # Reuse the publisher's own backup, which checks each motion it downloads.
    run(['npm', '--prefix', 'mobile', 'run', 'publish:sign', '--', '--backup-only'], cwd=REPO, env=node_environment())
    latest = max((ARCHIVE / 'json-release-backups').glob('20*'), key=lambda path: path.name)
    target = root / 'Signs/active-release'
    shutil.copytree(latest, target, dirs_exist_ok=True)
    manifest = json.loads((target / 'backup-manifest.json').read_text())
    for item in manifest['files']:
        if digest(target / item['path']).hexdigest() != item['sha256']:
            raise RuntimeError(f'Sign checksum mismatch: {item["path"]}')
    return {'release': manifest['activeReleaseId'], 'signs': manifest['signs'], 'phrases': manifest['phrases']}


def capture_local_source(root):
    """Save what Git cannot restore: ignored configuration and uncommitted work."""
    target = root / 'LocalSource'
    ignore = shutil.ignore_patterns('node_modules', '*.log', '.DS_Store', '__pycache__')
    for relative in ('functions', 'mobile/assets/motions', 'mobile/assets/data', 'mobile/tools'):
        shutil.copytree(REPO / relative, target / relative, ignore=ignore, dirs_exist_ok=True)
    for relative in ('firebase.json', '.firebaserc', 'firestore.rules', 'firestore.indexes.json',
                     'remoteconfig.template.json'):
        if (REPO / relative).is_file():
            shutil.copy2(REPO / relative, target / relative)
    write(target / 'git-state.json', {
        'commit': run(['git', 'rev-parse', 'HEAD'], cwd=REPO).strip(),
        'status': run(['git', 'status', '--short'], cwd=REPO).splitlines()})
    return {'motions': len(list((target / 'mobile/assets/motions').rglob('*.motion.json')))}


def seal(root, stamp, started, summary):
    write(root / 'backup-manifest.json', {
        'schema': 'vozual.firebase-project-backup', 'projectId': PROJECT, 'stamp': stamp, 'startedAtUtc': started,
        'completedAtUtc': datetime.datetime.now(datetime.timezone.utc).isoformat(),
        'cloudExport': f'gs://{BUCKET}/{stamp}/firestore', **summary})
    files = sorted(path for path in root.rglob('*') if path.is_file() and path.name != 'SHA256SUMS')
    (root / 'SHA256SUMS').write_text(''.join(
        f'{digest(path).hexdigest()}  ./{path.relative_to(root)}\n' for path in files), encoding='utf-8')
    for path in [root, *root.rglob('*')]:
        path.chmod(0o700 if path.is_dir() else 0o600)


def verify(root):
    lines = (root / 'SHA256SUMS').read_text(encoding='utf-8').splitlines()
    for line in lines:
        expected, relative = line.split('  ./', 1)
        if digest(root / relative).hexdigest() != expected:
            raise RuntimeError(f'Checksum mismatch: {relative}')
    return len(lines)


def main():
    parser = argparse.ArgumentParser(description='Local backup of the production Firebase project.')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--resume', metavar='STAMP')
    group.add_argument('--verify', metavar='STAMP')
    options = parser.parse_args()
    os.umask(0o077)
    now = datetime.datetime.now(datetime.timezone.utc)
    stamp = options.resume or options.verify or now.strftime('%Y-%m-%dT%H%M%SZ')
    if not STAMP.fullmatch(stamp):
        parser.error('STAMP must look like 2026-12-31T170000Z.')
    root = ARCHIVE / stamp
    if options.verify:
        log(f'{verify(root)} files verified in {root}')
        return
    if options.resume and not root.is_dir():
        parser.error(f'No backup folder {root}')
    if (root / 'SHA256SUMS').exists():
        parser.error('This backup is already complete.')
    ARCHIVE.mkdir(parents=True, exist_ok=True, mode=0o700)
    if shutil.disk_usage(ARCHIVE).free < MIN_FREE_BYTES:
        raise SystemExit('Less than 10 GB free on this Mac; the backup was not started.')
    if run(['gcloud', 'storage', 'buckets', 'describe', f'gs://{BUCKET}',
            '--format=value(public_access_prevention)']).strip() != 'enforced':
        raise SystemExit('The backup bucket must block public access.')
    root.mkdir(exist_ok=True, mode=0o700)
    log(f'Saving to {root}')

    operation = start_export(root, stamp)
    steps = {'authentication': capture_auth, 'configuration': capture_config, 'functions': capture_functions,
             'hosting': capture_hosting, 'signs': capture_signs, 'localSource': capture_local_source}
    summary, failures = {}, []
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        pending = {pool.submit(step, root): name for name, step in steps.items()}
        for future in concurrent.futures.as_completed(pending):
            name = pending[future]
            try:
                summary[name] = future.result()
                log(f'{name}: {json.dumps(summary[name])}')
            except Exception as error:  # Report every failed part, not only the first one.
                failures.append(f'{name}: {error}')
                log(f'FAILED {name}: {error}')
    try:
        summary['firestore'] = finish_export(root, stamp, operation)
        log(f'firestore: {json.dumps(summary["firestore"])}')
    except Exception as error:
        failures.append(f'firestore: {error}')
    if failures:
        raise SystemExit('INCOMPLETE backup:\n- ' + '\n- '.join(failures) + f'\nFix it and run --resume {stamp}')
    seal(root, stamp, now.isoformat(), summary)
    log(f'COMPLETE: {verify(root)} files verified in {root}')


if __name__ == '__main__':
    main()
