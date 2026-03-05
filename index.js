const {
  Manifest,
  Canvas,
  AnnotationPage,
  Annotation,
  Resource,
  Image
} = require('@archival-iiif/presentation-builder');

function detectMimeTypeFromUrl(url) {
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.tif') || clean.endsWith('.tiff')) return 'image/tiff';
  if (clean.endsWith('.jp2')) return 'image/jp2';
  return 'image/jpeg';
}

function toUrl(value) {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

function parseIiifImageInput(rawInput) {
  const url = toUrl(rawInput);
  if (!url) {
    return {
      input: rawInput,
      imageUrl: rawInput,
      infoUrl: null,
      serviceId: null
    };
  }

  const pathname = url.pathname;
  if (pathname.endsWith('/info.json')) {
    const servicePath = pathname.slice(0, -'/info.json'.length);
    const serviceId = `${url.origin}${servicePath}`;
    return {
      input: rawInput,
      imageUrl: `${serviceId}/full/max/0/default.jpg`,
      infoUrl: `${serviceId}/info.json`,
      serviceId
    };
  }

  const parts = pathname.split('/').filter(Boolean);
  if (parts.length >= 4) {
    const qualityAndFormat = parts[parts.length - 1];
    if (qualityAndFormat.includes('.')) {
      const servicePath = `/${parts.slice(0, -4).join('/')}`;
      const serviceId = `${url.origin}${servicePath}`;
      return {
        input: rawInput,
        imageUrl: rawInput,
        infoUrl: `${serviceId}/info.json`,
        serviceId
      };
    }
  }

  const serviceId = `${url.origin}${pathname.replace(/\/$/, '')}`;
  return {
    input: rawInput,
    imageUrl: `${serviceId}/full/max/0/default.jpg`,
    infoUrl: `${serviceId}/info.json`,
    serviceId
  };
}

function looksLikeIiifImageLink(value) {
  if (typeof value !== 'string') return false;
  const v = value.trim().toLowerCase();
  if (!v.startsWith('http://') && !v.startsWith('https://')) return false;
  return (
    v.endsWith('/info.json') ||
    (v.includes('/full/') && /\/default\.[a-z0-9]+$/i.test(v)) ||
    v.includes('/iiif/')
  );
}

function normalizeLabel(value, fallback = 'Untitled manifest') {
  if (typeof value === 'string' && value.trim()) return value.trim();
  if (Array.isArray(value) && value.length > 0) {
    const first = value.find((item) => typeof item === 'string' && item.trim());
    if (first) return first.trim();
  }

  if (value && typeof value === 'object') {
    const keys = Object.keys(value);
    for (const key of keys) {
      const arr = value[key];
      if (Array.isArray(arr) && arr.length > 0 && typeof arr[0] === 'string' && arr[0].trim()) {
        return arr[0].trim();
      }
    }
  }

  return fallback;
}

function collectStringsRecursive(node, results) {
  if (typeof node === 'string') {
    if (looksLikeIiifImageLink(node)) results.push(node.trim());
    return;
  }

  if (Array.isArray(node)) {
    for (const child of node) collectStringsRecursive(child, results);
    return;
  }

  if (!node || typeof node !== 'object') return;

  for (const value of Object.values(node)) {
    collectStringsRecursive(value, results);
  }
}

function extractImageLinksFromManifestObject(obj) {
  const candidates = [];

  if (obj.imageLinks !== undefined) collectStringsRecursive(obj.imageLinks, candidates);
  if (obj.images !== undefined) collectStringsRecursive(obj.images, candidates);
  if (obj.iiifImages !== undefined) collectStringsRecursive(obj.iiifImages, candidates);
  if (obj.imageUrls !== undefined) collectStringsRecursive(obj.imageUrls, candidates);

  if (!candidates.length) {
    collectStringsRecursive(obj, candidates);
  }

  return [...new Set(candidates)];
}

function collectManifestObjectsRecursive(node, manifests) {
  if (Array.isArray(node)) {
    for (const child of node) collectManifestObjectsRecursive(child, manifests);
    return;
  }

  if (!node || typeof node !== 'object') return;

  const manifestId = node.manifestId || node.id || node['@id'];
  const labelCandidate = node.manifestLabel || node.label || node.title || node.name;
  const filenameCandidate = node.filename || node.fileName;
  const filename =
    typeof filenameCandidate === 'string' && filenameCandidate.trim()
      ? filenameCandidate.trim()
      : undefined;
  const imageLinks = extractImageLinksFromManifestObject(node);

  if (manifestId && imageLinks.length > 0) {
    manifests.push({
      manifestId,
      label: normalizeLabel(labelCandidate),
      summary: typeof node.summary === 'string' ? node.summary : undefined,
      rights: typeof node.rights === 'string' ? node.rights : undefined,
      filename,
      imageLinks
    });
    return;
  }

  for (const value of Object.values(node)) {
    collectManifestObjectsRecursive(value, manifests);
  }
}

async function fetchImageInfo(infoUrl) {
  if (!infoUrl || typeof fetch !== 'function') return null;

  const response = await fetch(infoUrl, {
    headers: { Accept: 'application/json' }
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch info.json (${response.status}) at ${infoUrl}`);
  }

  const info = await response.json();
  const id = info.id || info['@id'] || infoUrl.replace(/\/info\.json$/, '');

  return {
    id,
    width: Number.isFinite(info.width) ? info.width : undefined,
    height: Number.isFinite(info.height) ? info.height : undefined
  };
}

async function generateManifestFromImageLinks(options) {
  const {
    manifestId,
    label,
    imageLinks,
    summary,
    rights,
    continueOnError = false
  } = options;

  if (!manifestId) throw new Error('manifestId is required');
  if (!label) throw new Error('label is required');
  if (!Array.isArray(imageLinks) || imageLinks.length === 0) {
    throw new Error('At least one IIIF image link is required');
  }

  const manifest = new Manifest(manifestId, label);
  manifest.setContext([
    'http://www.w3.org/ns/anno.jsonld',
    'http://iiif.io/api/presentation/3/context.json'
  ]);

  if (summary) manifest.setSummary(summary);
  if (rights) manifest.setRights(rights);

  for (let index = 0; index < imageLinks.length; index += 1) {
    const rawInput = imageLinks[index];
    const normalized = parseIiifImageInput(rawInput);

    let width;
    let height;
    let serviceId = normalized.serviceId;

    try {
      const info = await fetchImageInfo(normalized.infoUrl);
      if (info) {
        width = info.width;
        height = info.height;
        serviceId = serviceId || info.id;
      }
    } catch (error) {
      if (!continueOnError) throw error;
      process.stderr.write(`Warning: ${error.message}\n`);
    }

    const canvasId = `${manifestId.replace(/\/$/, '')}/canvas/p${index + 1}`;
    const pageId = `${canvasId}/annotation-page/1`;
    const annotationId = `${canvasId}/annotation/1`;

    const canvas = new Canvas(canvasId, `Page ${index + 1}`, width, height);
    const body = Resource.createResource(
      normalized.imageUrl,
      'Image',
      detectMimeTypeFromUrl(normalized.imageUrl),
      width,
      height
    );

    if (serviceId && width && height) {
      const imageService = new Image(serviceId, width, height);
      imageService.setContext();
      body.setService(imageService);
    }

    const annotation = new Annotation(annotationId, body, 'painting');
    annotation.setCanvas(canvas);

    const annotationPage = new AnnotationPage(pageId);
    annotationPage.setItems(annotation);

    canvas.setItems(annotationPage);
    manifest.setItems(canvas);
  }

  return manifest;
}

async function generateManifestsFromRecursiveData(data, options = {}) {
  const {
    continueOnError = false,
    defaultRights,
    defaultSummary,
    includeFilenames = false,
    requireFilename = false,
    onManifest
  } = options;

  const hasOnManifest = typeof onManifest === 'function';
  if (onManifest !== undefined && !hasOnManifest) {
    throw new Error('onManifest must be a function');
  }

  const found = [];
  collectManifestObjectsRecursive(data, found);

  if (!found.length) {
    throw new Error(
      'No manifest objects found. Expected objects with id/manifestId and nested image links.'
    );
  }

  const manifests = [];
  for (const manifestInput of found) {
    if (requireFilename && !manifestInput.filename) {
      throw new Error(`Missing filename for manifest ${manifestInput.manifestId}`);
    }

    const manifest = await generateManifestFromImageLinks({
      manifestId: manifestInput.manifestId,
      label: manifestInput.label,
      imageLinks: manifestInput.imageLinks,
      summary: manifestInput.summary || defaultSummary,
      rights: manifestInput.rights || defaultRights,
      continueOnError
    });

    const manifestOutput = includeFilenames
      ? {
          manifest,
          filename: manifestInput.filename
        }
      : manifest;

    if (hasOnManifest) {
      await onManifest(manifestOutput, manifestInput);
      continue;
    }

    manifests.push(manifestOutput);
  }

  return manifests;
}

module.exports = {
  generateManifestFromImageLinks,
  generateManifestsFromRecursiveData,
  parseIiifImageInput
};
