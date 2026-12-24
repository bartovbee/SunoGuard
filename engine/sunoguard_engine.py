import json
import os
import sys
from datetime import datetime, timezone
from pathlib import Path

AUDIO_EXTS = {'.mp3', '.wav', '.flac', '.m4a', '.ogg', '.opus', '.aiff', '.aif'}
C2PA_MARKERS = (b'c2pa', b'jumbf', b'c2pa_manifest')


def collect_files(paths):
    found = []
    for raw in paths:
        p = Path(raw)
        if p.is_file() and p.suffix.lower() in AUDIO_EXTS:
            found.append(p)
        elif p.is_dir():
            found.extend(x for x in p.rglob('*') if x.is_file() and x.suffix.lower() in AUDIO_EXTS)
    unique = {}
    for p in found:
        try:
            unique[str(p.resolve())] = p
        except OSError:
            pass
    return sorted(unique.values(), key=lambda x: str(x).lower())


def read_c2pa_hint(path):
    # Lightweight marker check only; this does not validate a C2PA manifest or signature.
    try:
        with path.open('rb') as f:
            overlap = b''
            while True:
                chunk = f.read(1024 * 1024)
                if not chunk:
                    break
                data = (overlap + chunk).lower()
                if any(marker in data for marker in C2PA_MARKERS):
                    return 'Marker ditemukan; validasi tanda tangan memerlukan pemeriksa C2PA khusus.'
                overlap = data[-32:]
        return 'Marker C2PA tidak ditemukan pada pemeriksaan sederhana.'
    except OSError as exc:
        return 'Tidak dapat membaca file: ' + str(exc)


def scan_one(path):
    result = {
        'file': str(path),
        'name': path.name,
        'extension': path.suffix.lower(),
        'size_bytes': path.stat().st_size,
        'duration_seconds': None,
        'bitrate': None,
        'sample_rate': None,
        'channels': None,
        'metadata': {},
        'c2pa_check': read_c2pa_hint(path),
        'warnings': []
    }
    try:
        from mutagen import File as MutagenFile
        audio = MutagenFile(str(path), easy=True)
        if audio is None:
            result['warnings'].append('Format audio tidak dikenali oleh pembaca metadata.')
        else:
            info = getattr(audio, 'info', None)
            if info:
                result['duration_seconds'] = round(float(getattr(info, 'length', 0)), 2)
                result['bitrate'] = getattr(info, 'bitrate', None)
                result['sample_rate'] = getattr(info, 'sample_rate', None)
                result['channels'] = getattr(info, 'channels', None)
            tags = getattr(audio, 'tags', None)
            if tags:
                for key in ('title', 'artist', 'album', 'date', 'genre', 'comment'):
                    try:
                        value = tags.get(key)
                        if value:
                            result['metadata'][key] = str(value[0] if isinstance(value, list) else value)[:500]
                    except Exception:
                        pass
        if result['size_bytes'] == 0:
            result['warnings'].append('File kosong.')
        if not result['metadata']:
            result['warnings'].append('Metadata dasar belum lengkap.')
    except Exception as exc:
        result['warnings'].append('Gagal membaca metadata: ' + str(exc)[:250])
    return result


def main():
    try:
        with open(sys.argv[1], 'r', encoding='utf-8') as f:
            config = json.load(f)
        files = collect_files(config.get('paths', []))
        results = [scan_one(p) for p in files]
        report = {
            'application': 'SunoGuard by BartovBee',
            'version': '1.0.0',
            'generated_at': datetime.now(timezone.utc).isoformat(),
            'files_scanned': len(results),
            'results': results,
            'disclaimer': 'Pemeriksaan lokal ini bukan verifikasi lisensi, bukan pemindaian database YouTube Content ID, dan tidak menjamin monetisasi. Marker C2PA hanya pemeriksaan indikatif, bukan validasi kriptografis.'
        }
        print(json.dumps(report, ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({'error': str(exc)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == '__main__':
    main()
