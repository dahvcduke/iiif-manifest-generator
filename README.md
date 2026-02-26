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

### Required options

- `--id <url>`: Manifest ID
- `--label <text>`: Manifest label

### Input sources for image links

- Direct URL arguments (put image URLs directly in the command)
- `--images <csv>` (comma-separated URLs)
- `--input <file>`
  - text file: one URL per line
  - JSON file: array of URL strings

### Other options

- `--output <file>`: write JSON to file (default: stdout)
- `--summary <text>`: optional manifest summary
- `--rights <uri>`: optional rights URI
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

## Notes

- The tool creates one Canvas per image.
- It attempts to resolve dimensions from IIIF `info.json` when possible.
- If metadata fetch fails, use `--continue-on-error` to still produce a manifest.