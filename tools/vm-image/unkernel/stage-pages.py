#!/usr/bin/env python3
"""Stage an unkernel build for the VM data repository's current/unkernel directory."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

CHUNK_SIZE = 512 * 1024
ASSETS = ('unkernel.js', 'unkernel.wasm', 'LICENSE', 'LICENSE-MIT', 'THIRD-PARTY.md')


def stage(source, destination):
    image = source / 'ocaml.erofs'
    for name in ASSETS:
        if not (source / name).is_file():
            raise ValueError(f'Missing build asset {name}')
    with image.open('rb') as stream:
        size = image.stat().st_size
        if not size or size % 512:
            raise ValueError('The course disk must contain whole sectors')
        digest = hashlib.file_digest(stream, 'sha256').hexdigest()
        stream.seek(0)
        chunks = destination / 'disks' / digest
        chunks.mkdir(parents=True, exist_ok=True)
        for index, block in enumerate(iter(lambda: stream.read(CHUNK_SIZE), b'')):
            (chunks / f'{index}.bin').write_bytes(block)

    for name in ASSETS:
        shutil.copyfile(source / name, destination / name)
    manifest = {'size': size, 'chunkSize': CHUNK_SIZE, 'sha256': digest}
    pending = destination / 'disk.json.tmp'
    pending.write_text(json.dumps(manifest) + '\n')
    pending.replace(destination / 'disk.json')
    print(f'Staged {index + 1} disk chunks in {destination}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('build', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    stage(args.build, args.destination)
