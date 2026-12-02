// #1423 Only explicitly flagged non-production previews may offer the alternate tree.
export function xmasPreviewAllowed(hostname, query) {
  const host = String(hostname || '').toLowerCase();
  const preview = (host.endsWith('.lovetree-4-0.pages.dev') &&
    host !== 'lovetree-4-0.pages.dev') ||
    host === 'localhost' || host === '127.0.0.1';
  return preview && new URLSearchParams(query).get('ltxmas') === '1';
}
