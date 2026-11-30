#!/usr/bin/env node
// Check the redirect behavior found only on production Pages.
const host = 'https://lovetree-4-0.pages.dev';
for (const name of ['track32-bookshelf', 'track59-sketchbook', 'track58-pinboard', 'track56-network']) {
  const path = `/v41/views/${name}.html`;
  const res = await fetch(host + path, { redirect: 'manual' });
  const location = res.headers.get('location') || '';
  const resolved = new URL(location || path, host);
  if (res.status !== 308 || resolved.pathname !== path.slice(0, -5)) {
    throw new Error(`${path}: expected 308 to extensionless path, got ${res.status} ${resolved.pathname}`);
  }
  console.log(`ROUTE 308 ${path} -> ${resolved.pathname}`);
}
