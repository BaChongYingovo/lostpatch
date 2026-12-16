"""Build the self-contained skill from the same release CLI as the download."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZIP_STORED, ZipFile, ZipInfo

root = Path(__file__).resolve().parents[1]
dist = root / 'dist'
files = {
    'SKILL.md': root / 'SKILL.md',
    'LICENSE': root / 'LICENSE',
    'bin/lostpatch.mjs': dist / 'lostpatch.mjs',
}
with ZipFile(dist / 'lostpatch-skill.zip', 'w', compression=ZIP_STORED) as archive:
    for name, path in files.items():
        entry = ZipInfo('lostpatch/' + name, (2026, 1, 1, 0, 0, 0))
        entry.create_system = 3
        entry.external_attr = (0o100755 if name.endswith('.mjs') else 0o100644) << 16
        archive.writestr(entry, path.read_bytes())
assets = ['LostPatch.html', 'lostpatch.mjs', 'lostpatch-skill.zip']
(dist / 'SHA256SUMS').write_bytes(''.join(
    f'{sha256((dist / name).read_bytes()).hexdigest()}  {name}\n' for name in assets
).encode())
print('Built dist/lostpatch-skill.zip and SHA256SUMS')
