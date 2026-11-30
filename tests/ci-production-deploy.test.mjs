import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { cloudflareCheck, waitForProduction, changedPublicPaths, publishedPaths, compareAssets, ASSETS, REVISION } from '../tools/postdeploy/production-gate.mjs';

const workflow = readFileSync(new URL('../.github/workflows/production-postdeploy.yml', import.meta.url), 'utf8');
test('main push rebuilds dist and runs read-only production checks', () => {
  assert.match(workflow, /push:\s*\n\s*branches: \[main\]/);
  assert.match(workflow, /fetch-depth: 2/);
  assert.match(workflow, /npm ci[\s\S]*npm run build[\s\S]*production-gate\.mjs/);
  assert.match(workflow, /timeout-minutes: 30/);
  assert.match(workflow, /postdeploy\.mjs https:\/\/lovetree-4-0\.pages\.dev\/v41\//);
  assert.match(workflow, /--strict/);
  assert.match(workflow, /production-routes\.mjs/);
  assert.doesNotMatch(workflow, /--write|--login|--auto-login|--share/);
});

test('commit-scoped diff adds modified public asset, and only build-transformed changes fall back to dist HTML', () => {
  const base = 'a'.repeat(40), head = 'b'.repeat(40);
  const changed = changedPublicPaths(base, head, { exec: (_cmd, args) => {
    assert.deepEqual(args.slice(0, 4), ['diff', '--diff-filter=ACMRT', '--name-only', base]);
    return 'public/v41/updated.mjs\npublic/v41/updated.mjs\npublic/v41/index.html\n';
  } });
  assert.deepEqual(changed, ['v41/index.html', 'v41/updated.mjs']);
  assert.ok(publishedPaths(changed, new Set(['v41/updated.mjs', 'v41/index.html', REVISION])).includes('v41/updated.mjs'));
  assert.ok(publishedPaths([], new Set(['v41/index.html', REVISION])).includes('v41/index.html'));
  assert.ok(publishedPaths(['v41/nonpublished.mjs'], new Set(['v41/index.html', REVISION])).includes('v41/index.html'));
  assert.ok(publishedPaths(changed, new Set(['v41/updated.mjs', REVISION])).includes(REVISION));
});

test('Vite emits the exact build SHA as public marker', () => {
  const vite = readFileSync(new URL('../vite.config.js', import.meta.url), 'utf8');
  assert.match(vite, /v41\/build-revision\.json/);
  assert.match(vite, /resolveBuildRevision\(\)/);
  assert.match(vite, /build-revision\.mjs/);
});

test('Cloudflare completion is read from the correct app and exact commit', async () => {
  let url;
  const check = await cloudflareCheck(async u => {
    url = u;
    return { ok: true, json: async () => ({ check_runs: [
      { id: 1, name: 'Cloudflare Pages', app: { slug: 'github-actions' }, status: 'completed', conclusion: 'success' },
      { id: 2, name: 'Cloudflare Pages', app: { slug: 'cloudflare-workers-and-pages' }, status: 'completed', conclusion: 'failure' },
    ] }) };
  }, 'padiem-ai/lovetree-4.0', 'a'.repeat(40), 'fake');
  assert.equal(check.id, 2);
  assert.match(url, /commits\/a{40}\/check-runs/);
});

function fixtures() {
  const root = mkdtempSync(join(tmpdir(), 'lt-production-check-'));
  const sha = 'e'.repeat(40);
  const changed = 'v41/updated-asset.mjs';
  const assets = [...ASSETS, changed, 'v41/index.html', REVISION];
  const content = new Map(assets.map(n => [n, Buffer.from(n === REVISION ? JSON.stringify({ sha }) + '\n' : 'current:' + n)]));
  for (const [name, bytes] of content) {
    const file = join(root, 'dist', name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
  const fetcher = async url => {
    const path = new URL(url).pathname;
    const name = path.slice(1);
    const bytes = content.get(name);
    return { ok: !!bytes, status: bytes ? 200 : 404, url: name === 'v41/index.html' ? 'https://lovetree-4-0.pages.dev/v41/' : String(url),
      arrayBuffer: async () => bytes };
  };
  return { root, sha, changed, content, fetcher, close: () => rmSync(root, { recursive: true, force: true }) };
}

test('modified public file with old deployed content fails even when fixed five match', async () => {
  const f = fixtures();
  try {
    const fetcher = async url => {
      const response = await f.fetcher(url);
      if (new URL(url).pathname === '/' + f.changed) return { ...response, arrayBuffer: async () => Buffer.from('old deployed asset') };
      return response;
    };
    await assert.rejects(compareAssets(fetcher, f.root, undefined, 10, { changed: [f.changed], revision: f.sha }),
      /updated-asset.mjs: published SHA-256 differs/);
  } finally { f.close(); }
});

test('fallback compares built HTML when no public file changed', async () => {
  const f = fixtures();
  try {
    const fetcher = async url => {
      const response = await f.fetcher(url);
      if (new URL(url).pathname === '/v41/index.html') return { ...response, arrayBuffer: async () => Buffer.from('old html') };
      return response;
    };
    await assert.rejects(compareAssets(fetcher, f.root, undefined, 10, { changed: [], revision: f.sha }), /index.html: published SHA-256 differs/);
  } finally { f.close(); }
});

test('revision mismatch fails even when all content assets are unchanged', async () => {
  const f = fixtures();
  try {
    const fetcher = async url => {
      const response = await f.fetcher(url);
      if (new URL(url).pathname === '/' + REVISION) return { ...response, arrayBuffer: async () => Buffer.from(JSON.stringify({ sha: '0'.repeat(40) }) + '\n') };
      return response;
    };
    await assert.rejects(compareAssets(fetcher, f.root, undefined, 10, { changed: [f.changed], revision: f.sha }),
      /build-revision.json: published SHA-256 differs/);
  } finally { f.close(); }
});

test('success requires all changed public assets and revision marker to match', async () => {
  const f = fixtures();
  try { assert.equal(await compareAssets(f.fetcher, f.root, undefined, 10, { changed: [f.changed], revision: f.sha }), true); }
  finally { f.close(); }
});

test('failed Cloudflare check fails before production comparison', async () => {
  const f = fixtures();
  try {
    const options = { repo: 'padiem-ai/lovetree-4.0', sha: f.sha, base: 'a'.repeat(40), token: 'fake', root: f.root };
    // Use real repo worktree for diff; fail before compare through Cloudflare status.
    await assert.rejects(waitForProduction({ ...options, root: process.cwd(), changes: [], fetcher: async () => ({ ok: true, json: async () => ({
      check_runs: [{ id: 1, name: 'Cloudflare Pages', app: { slug: 'cloudflare-workers-and-pages' }, status: 'completed', conclusion: 'failure' }]
    }) }) }), /concluded failure/);
  } finally { f.close(); }
});

test('absent Cloudflare check exhausts the full deployment deadline', async () => {
  let clock = 0;
  await assert.rejects(waitForProduction({
    repo: 'padiem-ai/lovetree-4.0', sha: 'd'.repeat(40), token: 'fake', changes: [],
    deadlineMs: 20_000, intervalMs: 5_000,
    now: () => clock, pause: async ms => { clock += ms; },
    fetcher: async () => ({ ok: true, json: async () => ({ check_runs: [] }) }),
  }), /within 0.3333333333333333 min/);
  assert.equal(clock, 20_000);
});

test('changed HTML compares built bytes after Pages removes .html with 308', async () => {
  const f = fixtures();
  try {
    const name = 'v41/views/track32-bookshelf.html';
    const file = join(f.root, 'dist', name);
    mkdirSync(dirname(file), { recursive: true });
    const bytes = Buffer.from('published transformed html');
    writeFileSync(file, bytes);
    const fetcher = async url => new URL(url).pathname === '/' + name
      ? { ok: true, url: 'https://lovetree-4-0.pages.dev/v41/views/track32-bookshelf',
          arrayBuffer: async () => bytes }
      : f.fetcher(url);
    assert.equal(await compareAssets(fetcher, f.root, undefined, 10, { changed: [name], revision: f.sha }), true);
  } finally { f.close(); }
});

test('build SHA uses Cloudflare first, then GitHub, then Git; invalid values fall through', async () => {
  const { resolveBuildRevision } = await import('../tools/postdeploy/build-revision.mjs');
  const cf = 'a'.repeat(40), gh = 'b'.repeat(40), git = 'c'.repeat(40);
  let called = 0;
  const readGit = () => { called++; return git + '\n'; };
  assert.equal(resolveBuildRevision({ CF_PAGES_COMMIT_SHA: cf, GITHUB_SHA: gh }, readGit), cf);
  assert.equal(resolveBuildRevision({ CF_PAGES_COMMIT_SHA: 'invalid', GITHUB_SHA: gh }, readGit), gh);
  assert.equal(resolveBuildRevision({ GITHUB_SHA: 'not-sha' }, readGit), git);
  assert.equal(called, 1, 'Git must be attempted only when environment values are invalid');
  assert.equal(resolveBuildRevision({ CF_PAGES_COMMIT_SHA: 'bad', GITHUB_SHA: 'bad' }, () => 'bad'), 'unknown');
  assert.equal(resolveBuildRevision({}, () => { throw Object.assign(new Error('git missing'), { code: 'ENOENT' }); }), 'unknown');
});

test('Vite build succeeds without Git or commit variables and emits unknown revision', async () => {
  const { spawnSync } = await import('node:child_process');
  const root = new URL('../', import.meta.url);
  const output = mkdtempSync(join(tmpdir(), 'lt-unknown-build-'));
  const fakePath = mkdtempSync(join(tmpdir(), 'lt-no-git-'));
  try {
    const env = { ...process.env, PATH: fakePath, Path: fakePath, CF_PAGES_COMMIT_SHA: '', GITHUB_SHA: '' };
    const result = spawnSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', output], {
      cwd: root, env, encoding: 'utf8', timeout: 120_000,
    });
    assert.equal(result.status, 0, [result.error?.message, result.stdout, result.stderr].filter(Boolean).join('\n').slice(-1600));
    const marker = JSON.parse(readFileSync(join(output, 'v41', 'build-revision.json'), 'utf8'));
    assert.deepEqual(marker, { sha: 'unknown' });
  } finally {
    rmSync(output, { recursive: true, force: true });
    rmSync(fakePath, { recursive: true, force: true });
  }
});

test('production gate rejects unknown marker even if all other assets match', async () => {
  const f = fixtures();
  try {
    const fetcher = async url => {
      const result = await f.fetcher(url);
      if (new URL(url).pathname === '/' + REVISION) {
        return { ...result, arrayBuffer: async () => Buffer.from('{"sha":"unknown"}\n') };
      }
      return result;
    };
    await assert.rejects(compareAssets(fetcher, f.root, undefined, 10, {
      changed: [f.changed], revision: f.sha,
    }), /build-revision\.json|revision.*match/);
  } finally { f.close(); }
});
