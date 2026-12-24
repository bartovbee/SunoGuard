# SunoGuard by BartovBee

A lightweight Windows portable desktop utility for local audio metadata and basic release-readiness checks.

## Current v1.0 scope
- Select multiple audio files or an album folder.
- Read basic audio properties and common tags.
- Perform an indicative byte-marker scan for C2PA-related strings.
- Export a JSON report.

## Important limitations
- The C2PA marker scan is not cryptographic validation of a C2PA manifest or signature.
- The app does not query YouTube Content ID or any copyright-claim database.
- It cannot determine whether a Suno account or track has commercial-use rights. Users must verify the applicable Suno plan terms and retain their own proof.
- No scan can guarantee monetization or absence of copyright claims.
- The app does not remove provenance or alter C2PA data.

## Build on Windows
Requirements: Node.js 20+, Python 3.12+.

```powershell
python -m pip install -r requirements.txt pyinstaller
pyinstaller --noconfirm --clean --onefile --console --name sunoguard-engine --distpath engine/dist --workpath build/pyinstaller --specpath build/pyinstaller engine/sunoguard_engine.py
npm install
npm run dist
```

End users download the `SunoGuard-Portable` artifact from the successful GitHub Actions run and run the EXE without installing Python or Node.js.

## Use
Choose audio files or an album folder, click **PERIKSA SEKARANG**, then save the JSON report.
