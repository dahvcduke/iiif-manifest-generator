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

module.exports = {
  generateManifestFromImageLinks,
  parseIiifImageInput
};
