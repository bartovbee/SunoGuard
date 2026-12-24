import json
import os
import re
import shutil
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


def assess(result):
    warnings = result.get('warnings', [])
    if result.get('size_bytes', 0) <= 0 or any(w.startswith(('Gagal membaca', 'Format audio tidak dikenali', 'File kosong')) for w in warnings):
        return 'FAILED'
    # Artist and album may be absent on generated audio; they are safely
    # defaulted when creating a repaired copy. Only a missing title needs review.
    if not result.get('metadata', {}).get('title'):
        return 'REVIEW'
    return 'READY'


def scan_one(path):
    result = {
        'file': str(path), 'name': path.name, 'extension': path.suffix.lower(),
        'size_bytes': path.stat().st_size, 'duration_seconds': None, 'bitrate': None,
        'sample_rate': None, 'channels': None, 'metadata': {}, 'c2pa_check': read_c2pa_hint(path),
        'warnings': [], 'status': 'FAILED'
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
                for key in ('title', 'artist', 'album', 'albumartist', 'tracknumber', 'date', 'genre', 'comment'):
                    try:
                        value = tags.get(key)
                        if value:
                            result['metadata'][key] = str(value[0] if isinstance(value, list) else value)[:500]
                    except Exception:
                        pass
        if result['size_bytes'] == 0:
            result['warnings'].append('File kosong.')
        missing = [k for k in ('title', 'artist', 'album') if not result['metadata'].get(k)]
        if missing:
            labels = {'title': 'judul', 'artist': 'artis (default Senja Nada saat perbaikan)', 'album': 'album (default Album Terbaik Senja Nada saat perbaikan)'}
            result['warnings'].append('Metadata kosong: ' + ', '.join(labels[k] for k in missing))
    except Exception as exc:
        result['warnings'].append('Gagal membaca metadata: ' + str(exc)[:250])
    result['status'] = assess(result)
    return result


def repair_metadata(source, output_dir, artist, album):
    source = Path(source)
    output_dir = Path(output_dir)
    if source.suffix.lower() != '.mp3':
        raise ValueError('Perbaikan metadata otomatis saat ini khusus MP3.')
    output_dir.mkdir(parents=True, exist_ok=True)

    # Read current tags before creating the output copy.
    source_info = scan_one(source)
    source_tags = source_info.get('metadata', {})
    current_bitrate = int(source_info.get('bitrate') or 0)
    title = source_tags.get('title') or source.stem
    artist = artist or 'Senja Nada'
    album = album or source_tags.get('album') or 'Album Terbaik Senja Nada'

    destination = output_dir / (source.stem + ' - SENJANADA READY.mp3')
    if destination.exists():
        stem, suffix, n = source.stem + ' - SENJANADA READY', '.mp3', 2
        while (output_dir / f'{stem} ({n}){suffix}').exists():
            n += 1
        destination = output_dir / f'{stem} ({n}){suffix}'

    converted = current_bitrate > 0 and current_bitrate < 320000
    if converted:
        try:
            import imageio_ffmpeg
            ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
        except Exception as exc:
            raise RuntimeError('Mesin konversi FFmpeg belum tersedia: ' + str(exc))
        import subprocess
        command = [
            ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
            '-i', str(source), '-map', '0:a:0', '-vn',
            '-codec:a', 'libmp3lame', '-b:a', '320k',
            '-map_metadata', '0', str(destination)
        ]
        completed = subprocess.run(command, capture_output=True, text=True, timeout=900)
        if completed.returncode != 0 or not destination.exists() or destination.stat().st_size == 0:
            destination.unlink(missing_ok=True)
            raise RuntimeError((completed.stderr or 'Konversi otomatis ke 320 kbps gagal.')[-1200:])
    else:
        shutil.copy2(source, destination)

    try:
        from mutagen.id3 import ID3, ID3NoHeaderError, TIT2, TPE1, TALB, TPE2, TRCK
        try:
            tags = ID3(str(destination))
        except ID3NoHeaderError:
            tags = ID3()
        tags.delall('TIT2'); tags.add(TIT2(encoding=3, text=title))
        tags.delall('TPE1'); tags.add(TPE1(encoding=3, text=artist))
        tags.delall('TALB'); tags.add(TALB(encoding=3, text=album))
        tags.delall('TPE2'); tags.add(TPE2(encoding=3, text=artist))
        match = re.match(r'^\s*(\d{1,3})[ ._-]', source.stem)
        if match:
            tags.delall('TRCK'); tags.add(TRCK(encoding=3, text=match.group(1)))
        tags.save(str(destination), v2_version=3)
    except Exception:
        destination.unlink(missing_ok=True)
        raise

    final_info = scan_one(destination)
    return {
        'output_file': str(destination),
        'converted_to_320': converted,
        'source_bitrate': current_bitrate,
        'output_bitrate': final_info.get('bitrate'),
        'artist': artist,
        'album': album
    }


def convert_mp3_320(source, output_dir):
    source = Path(source)
    output_dir = Path(output_dir)
    if source.suffix.lower() != '.mp3':
        raise ValueError('Konversi 320 kbps saat ini hanya tersedia untuk file MP3.')
    output_dir.mkdir(parents=True, exist_ok=True)
    destination = output_dir / (source.stem + ' - 320kbps.mp3')
    if destination.exists():
        stem, suffix, n = source.stem + ' - 320kbps', '.mp3', 2
        while (output_dir / f'{stem} ({n}){suffix}').exists():
            n += 1
        destination = output_dir / f'{stem} ({n}){suffix}'
    try:
        import imageio_ffmpeg
        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
    except Exception as exc:
        raise RuntimeError('Mesin konversi FFmpeg belum tersedia: ' + str(exc))
    import subprocess
    command = [
        ffmpeg, '-hide_banner', '-loglevel', 'error', '-y',
        '-i', str(source), '-map', '0:a:0', '-vn',
        '-codec:a', 'libmp3lame', '-b:a', '320k',
        '-map_metadata', '0', str(destination)
    ]
    completed = subprocess.run(command, capture_output=True, text=True, timeout=900)
    if completed.returncode != 0 or not destination.exists() or destination.stat().st_size == 0:
        try:
            destination.unlink(missing_ok=True)
        except Exception:
            pass
        raise RuntimeError((completed.stderr or 'Konversi FFmpeg gagal.')[-1200:])
    return {
        'success': True, 'output_file': str(destination),
        'source_bitrate': scan_one(source).get('bitrate'),
        'output_bitrate': scan_one(destination).get('bitrate')
    }

def batch_repair(paths, output_dir, artist, album):
    output_dir = Path(output_dir)
    output_dir.mkdir(parents=True, exist_ok=True)
    files = collect_files(paths)
    results = []
    for source in files:  # sequential by design: safe for PCs with 8 GB RAM
        if source.suffix.lower() != '.mp3':
            results.append({'file': str(source), 'success': False, 'skipped': True,
                            'error': 'Format selain MP3 dilewati; batch metadata/320 kbps saat ini khusus MP3.'})
            continue
        try:
            fixed = repair_metadata(source, output_dir, artist, album)
            results.append({'file': str(source), 'success': True, **fixed})
        except Exception as exc:
            results.append({'file': str(source), 'success': False, 'error': str(exc)[:500]})
    return {
        'success': True, 'total': len(files),
        'processed': sum(1 for x in results if x.get('success')),
        'skipped': sum(1 for x in results if x.get('skipped')),
        'failed': sum(1 for x in results if not x.get('success') and not x.get('skipped')),
        'output_dir': str(output_dir), 'results': results
    }


def main():
    try:
        with open(sys.argv[1], 'r', encoding='utf-8') as f:
            config = json.load(f)
        mode = config.get('mode', 'scan')
        if mode == 'convert_320':
            converted = convert_mp3_320(config['file'], config['output_dir'])
            print(json.dumps(converted, ensure_ascii=False))
            return
        if mode == 'batch_repair':
            result = batch_repair(config.get('paths', []), config['output_dir'],
                                  config.get('artist') or 'Senja Nada',
                                  config.get('album') or 'Album Terbaik Senja Nada')
            print(json.dumps(result, ensure_ascii=False))
            return
        if mode == 'repair':
            fixed = repair_metadata(config['file'], config['output_dir'],
                                    config.get('artist') or 'Senja Nada',
                                    config.get('album') or None)
            print(json.dumps({'success': True, **fixed}, ensure_ascii=False))
            return
        files = collect_files(config.get('paths', []))
        results = [scan_one(p) for p in files]
        report = {
            'application': 'SunoGuard by BartovBee', 'version': '1.1.0',
            'generated_at': datetime.now(timezone.utc).isoformat(),
            'files_scanned': len(results),
            'summary': {s: sum(1 for r in results if r['status'] == s) for s in ('READY', 'REVIEW', 'FAILED')},
            'results': results,
            'disclaimer': 'READY berarti metadata dasar lengkap dan file terbaca secara teknis. Ini bukan verifikasi lisensi, bukan pemindaian database YouTube Content ID, dan tidak menjamin monetisasi. Marker C2PA hanya pemeriksaan indikatif.'
        }
        print(json.dumps(report, ensure_ascii=False))
    except Exception as exc:
        print(json.dumps({'error': str(exc)}, ensure_ascii=False))
        sys.exit(1)


if __name__ == '__main__':
    main()
