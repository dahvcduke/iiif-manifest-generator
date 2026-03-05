# iiif-manifest-generator

Node CLI tool to generate IIIF Presentation 3 manifests from IIIF image links

## Install

```bash
npm install
```

## Use as global command during development (`npm link`)

From the project folder, create a global symlink:

```bash
npm link
```

Then run from any folder:

```bash
iiif-manifest --help
```

If you move this project folder, run `npm link` again from the new location.

To remove the global link:

```bash
npm unlink -g iiif-manifest-generator
```

## CLI

Run directly:

```bash
node bin/iiif-manifest.js --help
```

Or via npm script:

```bash
npm run manifest -- --help
```

If installed globally or linked, command name is:

```bash
iiif-manifest --help
```

## Usage

```bash
iiif-manifest --id <manifest-id> --label <manifest-label> [options] <iiif-image-url...>
```

Multi-manifest mode:

```bash
iiif-manifest --multi --input <manifests.json> [options] [--output <output-folder>]
```

### Required options (single-manifest mode)

- `--id <url>`: Manifest ID
- `--label <text>`: Manifest label

### Required options (`--multi` mode)

- `--multi`
- `--input <file>` (JSON object/array)
- `filename` field on each manifest object in the input JSON

### Input sources for image links

- Direct URL arguments (put image URLs directly in the command)
- `--images <csv>` (comma-separated URLs)
- `--input <file>`
  - text file: one URL per line
  - JSON file: array of URL strings

### Other options

- `--output <path>`:
  - single mode: write one JSON file (default: stdout)
  - multi mode: output folder for per-manifest files (default: `build/manifests`)
- `--summary <text>`: optional manifest summary
- `--rights <uri>`: optional rights URI
- `--multi`: generate multiple manifests from recursive JSON input
- `--continue-on-error`: continue if `info.json` fetch fails
- `--help`: show help

## Examples

### 1) Direct URLs in the command

```bash
iiif-manifest \
  --id https://example.org/iiif/book-1/manifest \
  --label "Book 1" \
  https://images.example.org/iiif/page1/full/max/0/default.jpg \
  https://images.example.org/iiif/page2/full/max/0/default.jpg \
  --output manifest.json
```

### 2) Input text file

`images.txt`:

```txt
https://images.example.org/iiif/page1/full/max/0/default.jpg
https://images.example.org/iiif/page2/full/max/0/default.jpg
```

Run:

```bash
iiif-manifest \
  --id https://example.org/iiif/book-1/manifest \
  --label "Book 1" \
  --input images.txt \
  --output manifest.json
```

### 3) Input JSON file

`images.json`:

```json
[
  "https://images.example.org/iiif/page1/full/max/0/default.jpg",
  "https://images.example.org/iiif/page2/full/max/0/default.jpg"
]
```

Run:

```bash
iiif-manifest \
  --id https://example.org/iiif/book-1/manifest \
  --label "Book 1" \
  --input images.json
```

### 4) Generate multiple manifests from recursive JSON

A ready-to-run sample is included in this repository root at `manifest-input-sample.json`.

`manifest-input-sample.json`:

```json
{
  "collections": [
    {
      "manifestId": "https://example.org/iiif/book-1/manifest",
      "filename": "book-1-manifest.json",
      "label": "Book 1",
      "images": {
        "pages": [
          "https://images.example.org/iiif/book1-page1/full/max/0/default.jpg",
          "https://images.example.org/iiif/book1-page2/full/max/0/default.jpg"
        ]
      }
    },
    {
      "id": "https://example.org/iiif/book-2/manifest",
      "filename": "book-2-manifest.json",
      "title": "Book 2",
      "imageLinks": [
        "https://images.example.org/iiif/book2-page1/full/max/0/default.jpg",
        "https://images.example.org/iiif/book2-page2/full/max/0/default.jpg"
      ]
    }
  ]
}
```

Run:

```bash
iiif-manifest --multi --input manifest-input-sample.json --output ./manifests
```

Notes for `--multi` JSON:

- The tool recursively scans for objects with `manifestId` or `id` plus nested image links.
- Each manifest object must include a `filename` field (for example, `book-1-manifest.json`).
- Label can be `manifestLabel`, `label`, `title`, or `name`.
- Image data can be nested under `images`, `imageLinks`, `iiifImages`, or `imageUrls`.
- The tool writes one manifest JSON file per object into the output folder.
- Manifests are generated and written one by one (streamed), which keeps memory usage lower.

## Generate input from folders

Use the reusable script to build a multi-manifest input JSON by counting files in each subfolder.

Default run:

```bash
npm run manifest-input:from-folders
```

Show options:

```bash
npm run manifest-input:from-folders -- --help
```

Pass custom arguments via npm (use `--` before script args):

```bash
npm run manifest-input:from-folders -- \
  --images-root ./images \
  --output ./manifest-input-new.json \
  --manifest-base-url https://example.org/iiif/manifests \
  --iiif-base-url https://images.example.org/iiif/3/my-collection \
  --include-empty-folders
```

Custom paths/base URLs:

```bash
node scripts/generate_manifest_input_from_folders.js \
  --images-root ./images \
  --output ./manifest-input-new.json \
  --manifest-base-url https://example.org/iiif/manifests \
  --iiif-base-url https://images.example.org/iiif/3/my-collection
```

## Notes

- The tool creates one Canvas per image.
- It attempts to resolve dimensions from IIIF `info.json` when possible.
- If metadata fetch fails, use `--continue-on-error` to still produce a manifest.