"""Read only pinned, built-in UTF-8 starter archives, without filesystem extraction."""
import hashlib
import io
import json
from pathlib import Path
import stat
import zipfile
from fastapi import HTTPException

ROOT = Path(__file__).with_name('starters')
TITLES = {'calculator': 'Calculator', 'snake': 'Snake', 'draftline-resume': 'Draftline Résumé Builder'}


def extract(sid):
    if sid not in TITLES:
        raise HTTPException(404, 'Unknown starter.')
    try:
        pin = json.loads((ROOT / 'pins.json').read_text())[sid]
        path = ROOT / (sid + '.zip')
        if path.stat().st_size > 2_000_000:
            raise ValueError()
        data = path.read_bytes()
        if hashlib.sha256(data).hexdigest() != pin['archive']:
            raise ValueError()
        files = {}
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            entries = archive.infolist()
            if len(entries) > 32 or sum(e.file_size for e in entries) > 3_000_000:
                raise ValueError()
            for entry in entries:
                name = entry.filename
                if (name not in pin['entries'] or name in files or name.startswith('.') or '/' in name
                        or '\\' in name or ':' in name or entry.orig_filename != name or entry.flag_bits & 1
                        or entry.file_size > 1_600_000 or stat.S_ISLNK(entry.external_attr >> 16)):
                    raise ValueError()
                raw = archive.read(entry)
                if hashlib.sha256(raw).hexdigest() != pin['entries'][name]:
                    raise ValueError()
                files[name] = raw.decode('utf8')
        if files.keys() != pin['entries'].keys() or json.loads(files['starter.json']) != {'id':sid,'version':1,'entry':'index.html'}:
            raise ValueError()
        return files
    except (KeyError, ValueError, OSError, zipfile.BadZipFile) as exc:
        raise HTTPException(503, 'Starter package is missing or failed verification.') from exc
