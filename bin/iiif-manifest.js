#!/usr/bin/env node

const fs = require('node:fs/promises');
const path = require('node:path');
const {
  generateManifestFromImageLinks,
  generateManifestsFromRecursiveData
} = require('../index');

function printHelp() {
  process.stdout.write(
    `iiif-manifest - generate an IIIF Presentation 3 manifest\n\n` +
      `Usage:\n` +
      `  iiif-manifest --id <manifest-id> --label <manifest-label> [options] <iiif-image-url...>\n\n` +
      `  iiif-manifest --multi --input <manifests.json> [options]\n\n` +
      `Options:\n` +
      `  --id <url>              Manifest id (required)\n` +
      `  --label <text>          Manifest label (required)\n` +
      `  --images <csv>          Comma-separated IIIF image links\n` +
      `  --input <file>          Text or JSON file with image links\n` +
      `  --multi                 Generate multiple manifests from recursive JSON input\n` +
      `  --output <path>         Output file (single mode) or folder (multi mode)\n` +
      `  --summary <text>        Optional manifest summary\n` +
      `  --rights <uri>          Optional rights statement URI\n` +
      `  --continue-on-error     Skip failed info.json requests\n` +
      `  --help                  Show this help\n\n` +
      `Examples:\n` +
      `  iiif-manifest --id https://example.org/iiif/book-1/manifest --label "Book 1" \\\n` +
      `    https://images.example.org/iiif/abc/full/max/0/default.jpg\n\n` +
      `  iiif-manifest --id https://example.org/iiif/book-1/manifest --label "Book 1" \\\n` +
      `    --input ./images.txt --output ./manifest.json\n`
  );
}

function normalizeOutputFilename(filename) {
  const value = String(filename || '').trim();
  if (!value) {
    throw new Error('Each manifest input object must include a non-empty filename field');
  }

  const basename = path.basename(value);
  if (basename !== value) {
    throw new Error(`Invalid filename "${value}". Use a file name without directories.`);
  }

  return basename.toLowerCase().endsWith('.json') ? basename : `${basename}.json`;
}

function parseArgs(argv) {
  const options = {
    imageLinks: []
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];

    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }

    if (arg === '--continue-on-error') {
      options.continueOnError = true;
      continue;
    }

    if (arg === '--multi') {
      options.multi = true;
      continue;
    }

    if (arg === '--id') {
      options.manifestId = argv[++i];
      continue;
    }

    if (arg === '--label') {
      options.label = argv[++i];
      continue;
    }

    if (arg === '--output') {
      options.output = argv[++i];
      continue;
    }

    if (arg === '--input') {
      options.inputFile = argv[++i];
      continue;
    }

    if (arg === '--images') {
      const csv = argv[++i] || '';
      options.imageLinks.push(
        ...csv
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean)
      );
      continue;
    }

    if (arg === '--summary') {
      options.summary = argv[++i];
      continue;
    }

    if (arg === '--rights') {
      options.rights = argv[++i];
      continue;
    }

    if (arg.startsWith('--')) {
      throw new Error(`Unknown option: ${arg}`);
    }

    options.imageLinks.push(arg);
  }

  return options;
}

async function readImageLinksFromFile(filePath) {
  const content = await fs.readFile(filePath, 'utf8');
  const trimmed = content.trim();

  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    const parsed = JSON.parse(trimmed);
    if (!Array.isArray(parsed)) {
      throw new Error('--input JSON must be an array of URL strings');
    }

    return parsed.map((value) => String(value).trim()).filter(Boolean);
  }

  return trimmed
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#'));
}

async function readInputData(filePath) {
  const content = await fs.readFile(filePath, 'utf8');
  const trimmed = content.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return JSON.parse(trimmed);
  }

  return trimmed;
}

async function main() {
  try {
    const args = parseArgs(process.argv.slice(2));

    if (args.help) {
      printHelp();
      return;
    }

    if (args.multi) {
      if (!args.inputFile) {
        throw new Error('Missing required option --input when using --multi');
      }

      const inputPath = path.resolve(process.cwd(), args.inputFile);
      const inputData = await readInputData(inputPath);
      if (!inputData || typeof inputData === 'string') {
        throw new Error('--multi requires JSON input data');
      }

      const outputDir = path.resolve(process.cwd(), args.output || 'build/manifests');
      await fs.mkdir(outputDir, { recursive: true });

      const seenFileNames = new Set();
      let writtenCount = 0;

      await generateManifestsFromRecursiveData(inputData, {
        continueOnError: Boolean(args.continueOnError),
        defaultSummary: args.summary,
        defaultRights: args.rights,
        includeFilenames: true,
        requireFilename: true,
        onManifest: async (entry) => {
          const fileName = normalizeOutputFilename(entry.filename);
          const dedupeKey = fileName.toLowerCase();
          if (seenFileNames.has(dedupeKey)) {
            throw new Error(`Duplicate filename in input: ${fileName}`);
          }

          seenFileNames.add(dedupeKey);
          const outputPath = path.join(outputDir, fileName);
          await fs.writeFile(outputPath, `${JSON.stringify(entry.manifest, null, 2)}\n`, 'utf8');
          writtenCount += 1;
          process.stdout.write(`Wrote ${outputPath}\n`);
        }
      });

      process.stdout.write(`Wrote ${writtenCount} manifests to ${outputDir}\n`);
      return;
    }

    if (args.inputFile) {
      const fileLinks = await readImageLinksFromFile(path.resolve(process.cwd(), args.inputFile));
      args.imageLinks.push(...fileLinks);
    }

    if (!args.manifestId) throw new Error('Missing required option --id');
    if (!args.label) throw new Error('Missing required option --label');
    if (!args.imageLinks.length) {
      throw new Error('No image links found. Pass URLs as args, --images, or --input');
    }

    const manifest = await generateManifestFromImageLinks({
      manifestId: args.manifestId,
      label: args.label,
      imageLinks: args.imageLinks,
      summary: args.summary,
      rights: args.rights,
      continueOnError: Boolean(args.continueOnError)
    });

    const output = `${JSON.stringify(manifest, null, 2)}\n`;

    if (args.output) {
      const outputPath = path.resolve(process.cwd(), args.output);
      await fs.writeFile(outputPath, output, 'utf8');
      process.stdout.write(`Manifest written to ${outputPath}\n`);
      return;
    }

    process.stdout.write(output);
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = 1;
  }
}

main();
