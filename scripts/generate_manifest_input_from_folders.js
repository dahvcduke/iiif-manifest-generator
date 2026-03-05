#!/usr/bin/env node

const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');

const DEFAULTS = {
  imagesRoot: 'images',
  output: 'manifest-input-new.json',
  manifestBaseUrl: 'https://example.org/iiif/manifests',
  iiifBaseUrl: 'https://images.example.org/iiif/3/my-collection',
  includeEmptyFolders: false,
  help: false
};

function printHelp() {
  process.stdout.write(
    `Generate multi-manifest input JSON from subfolder file counts.\n\n` +
      `Usage:\n` +
      `  node scripts/generate_manifest_input_from_folders.js [options]\n\n` +
      `Options:\n` +
      `  --images-root <path>       Folder containing per-manifest subfolders (default: images)\n` +
      `  --output <file>            Output JSON file path (default: manifest-input-new.json)\n` +
      `  --manifest-base-url <url>  Base URL used for manifestId values\n` +
      `  --iiif-base-url <url>      Base URL used for page info.json links\n` +
      `  --include-empty-folders    Include folders with zero files\n` +
      `  --help                     Show help\n`
  );
}

function expandHome(inputPath) {
  if (!inputPath || !inputPath.startsWith('~')) return inputPath;
  if (inputPath === '~') return os.homedir();
  if (inputPath.startsWith('~/')) return path.join(os.homedir(), inputPath.slice(2));
  return inputPath;
}

function resolvePath(inputPath) {
  const expanded = expandHome(inputPath);
  return path.isAbsolute(expanded) ? expanded : path.resolve(process.cwd(), expanded);
}

function parseArgs(argv) {
  const options = { ...DEFAULTS };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];

    if (arg === '--help' || arg === '-h') {
      options.help = true;
      continue;
    }

    if (arg === '--include-empty-folders') {
      options.includeEmptyFolders = true;
      continue;
    }

    if (arg === '--images-root') {
      options.imagesRoot = argv[++index];
      continue;
    }

    if (arg === '--output') {
      options.output = argv[++index];
      continue;
    }

    if (arg === '--manifest-base-url') {
      options.manifestBaseUrl = argv[++index];
      continue;
    }

    if (arg === '--iiif-base-url') {
      options.iiifBaseUrl = argv[++index];
      continue;
    }

    throw new Error(`Unknown option: ${arg}`);
  }

  if (!options.imagesRoot) throw new Error('--images-root requires a value');
  if (!options.output) throw new Error('--output requires a value');
  if (!options.manifestBaseUrl) throw new Error('--manifest-base-url requires a value');
  if (!options.iiifBaseUrl) throw new Error('--iiif-base-url requires a value');

  return options;
}

async function listSubfolders(folderPath) {
  const entries = await fs.readdir(folderPath, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((left, right) => left.localeCompare(right));
}

async function countNonHiddenFiles(folderPath) {
  const entries = await fs.readdir(folderPath, { withFileTypes: true });
  return entries.filter((entry) => entry.isFile() && !entry.name.startsWith('.')).length;
}

function buildPages(iiifBaseUrl, folderName, count) {
  const base = iiifBaseUrl.replace(/\/$/, '');
  const pages = [];

  for (let index = 1; index <= count; index += 1) {
    const padded = String(index).padStart(2, '0');
    pages.push(`${base}/${folderName}/${folderName}-${padded}/info.json`);
  }

  return pages;
}

function buildManifestEntry(manifestBaseUrl, folderName, pages) {
  const base = manifestBaseUrl.replace(/\/$/, '');
  return {
    manifestId: `${base}/${folderName}.json`,
    filename: `${folderName}.json`,
    label: folderName,
    images: {
      pages
    }
  };
}

async function main() {
  try {
    const options = parseArgs(process.argv.slice(2));

    if (options.help) {
      printHelp();
      return;
    }

    const imagesRoot = resolvePath(options.imagesRoot);
    let imageStats;
    try {
      imageStats = await fs.stat(imagesRoot);
    } catch {
      throw new Error(`images root does not exist: ${imagesRoot}`);
    }

    if (!imageStats.isDirectory()) {
      throw new Error(`images root is not a directory: ${imagesRoot}`);
    }

    const folders = await listSubfolders(imagesRoot);
    const collections = [];

    for (const folderName of folders) {
      const folderPath = path.join(imagesRoot, folderName);
      const count = await countNonHiddenFiles(folderPath);
      if (count === 0 && !options.includeEmptyFolders) {
        continue;
      }

      const pages = buildPages(options.iiifBaseUrl, folderName, count);
      collections.push(buildManifestEntry(options.manifestBaseUrl, folderName, pages));
    }

    const output = {
      collections
    };

    const outputPath = resolvePath(options.output);
    await fs.mkdir(path.dirname(outputPath), { recursive: true });
    await fs.writeFile(outputPath, `${JSON.stringify(output, null, 2)}\n`, 'utf8');

    const totalPages = collections.reduce((sum, item) => sum + item.images.pages.length, 0);
    process.stdout.write(`folders_scanned=${folders.length}\n`);
    process.stdout.write(`manifests_written=${collections.length}\n`);
    process.stdout.write(`total_pages=${totalPages}\n`);
    process.stdout.write(`output=${outputPath}\n`);
  } catch (error) {
    process.stderr.write(`Error: ${error.message}\n`);
    process.exitCode = 1;
  }
}

main();
