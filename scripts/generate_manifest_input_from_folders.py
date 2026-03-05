#!/usr/bin/env python3

import argparse
import json
from pathlib import Path


def parse_args():
    parser = argparse.ArgumentParser(
        description='Generate multi-manifest input JSON from subfolder file counts.'
    )
    parser.add_argument(
        '--images-root',
        default='images',
        help='Folder containing per-manifest subfolders (default: images)'
    )
    parser.add_argument(
        '--output',
        default='manifest-input-new.json',
        help='Output JSON file path (default: manifest-input-new.json)'
    )
    parser.add_argument(
        '--manifest-base-url',
        default='https://example.org/iiif/manifests',
        help='Base URL used for manifestId values'
    )
    parser.add_argument(
        '--iiif-base-url',
        default='https://images.example.org/iiif/3/my-collection',
        help='Base URL used for page info.json links'
    )
    parser.add_argument(
        '--include-empty-folders',
        action='store_true',
        help='Include folders with zero files'
    )
    return parser.parse_args()


def count_non_hidden_files(folder):
    return sum(1 for entry in folder.iterdir() if entry.is_file() and not entry.name.startswith('.'))


def build_pages(iiif_base_url, folder_name, count):
    base = iiif_base_url.rstrip('/')
    return [
        f"{base}/{folder_name}/{folder_name}-{index:02d}/info.json"
        for index in range(1, count + 1)
    ]


def build_manifest_entry(manifest_base_url, folder_name, pages):
    base = manifest_base_url.rstrip('/')
    return {
        'manifestId': f'{base}/{folder_name}.json',
        'filename': f'{folder_name}.json',
        'label': folder_name,
        'images': {
            'pages': pages
        }
    }


def main():
    args = parse_args()

    images_root = Path(args.images_root).expanduser().resolve()
    if not images_root.exists():
        raise SystemExit(f'Error: images root does not exist: {images_root}')
    if not images_root.is_dir():
        raise SystemExit(f'Error: images root is not a directory: {images_root}')

    folders = sorted(
        [folder for folder in images_root.iterdir() if folder.is_dir()],
        key=lambda folder: folder.name
    )

    collections = []
    for folder in folders:
        count = count_non_hidden_files(folder)
        if count == 0 and not args.include_empty_folders:
            continue

        pages = build_pages(args.iiif_base_url, folder.name, count)
        collections.append(build_manifest_entry(args.manifest_base_url, folder.name, pages))

    output = {
        'collections': collections
    }

    output_path = Path(args.output).expanduser()
    if not output_path.is_absolute():
        output_path = (Path.cwd() / output_path).resolve()

    output_path.parent.mkdir(parents=True, exist_ok=True)
    output_path.write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')

    total_pages = sum(len(item['images']['pages']) for item in collections)
    print(f'folders_scanned={len(folders)}')
    print(f'manifests_written={len(collections)}')
    print(f'total_pages={total_pages}')
    print(f'output={output_path}')


if __name__ == '__main__':
    main()
