import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { createServer } from 'node:http';
import { cloudflareCheck, waitForProduction, changedPublicPaths, publishedPaths, compareAssets, ASSETS, REVISION,
  publishedPath, entryScript, firstScreenRefs, verifyFirstScreenHtml, verifyFirstScreenFiles, SETTLE_SAMPLES,
  publishedIncludesSha, fetchPublishedRevision } from '../tools/postdeploy/production-gate.mjs';

const workflow = readFileSync(new URL('../.github/workflows/production-postdeploy.yml', import.meta.url), 'utf8');
test('main push rebuilds dist and runs read-only production checks', () => {
  assert.match(workflow, /push:\s*\n\s*branches: \[main\]/);
  // #1958: 운영이 뒤 커밋으로 넘어갔는지(git merge-base) 보려면 두 커밋의 이력이 다 필요하다.
  assert.match(workflow, /fetch-depth: 0/);
  assert.match(workflow, /npm ci[\s\S]*npm run build[\s\S]*production-gate\.mjs/);
  assert.match(workflow, /timeout-minutes: 30/);
  assert.match(workflow, /postdeploy\.mjs https:\/\/lovetree-4-0\.pages\.dev\/v41\//);
  assert.match(workflow, /--strict/);
  assert.match(workflow, /production-routes\.mjs/);
  assert.doesNotMatch(workflow, /--write|--login|--auto-login|--share/);
});

// #3078: Pages 설정 파일(_headers·_redirects·_routes.json)은 주소로 받을 수 없다 — 바뀐 파일로 견주지 않는다.
test("#3078 Pages 설정 파일은 바뀐 파일 비교에서 뺀다", () => {
  const base = "a".repeat(40), head = "b".repeat(40);
  const changed = changedPublicPaths(base, head, { exec: () => "public/_headers\npublic/_redirects\npublic/_routes.json\npublic/v41/updated.mjs\n" });
  assert.deepEqual(changed, ["v41/updated.mjs"], "설정 파일은 빠지고 다른 바뀐 파일은 남는다");
  assert.ok(publishedPaths(changed, new Set(["v41/updated.mjs", "v41/index.html", REVISION])).includes("v41/updated.mjs"));
});

// #3078: 바뀐 것이 설정 파일뿐이면 커밋 표시(build-revision.json)와 첫 화면 문서로 확인한다.
test("#3078 설정 파일만 바뀌면 커밋 표시와 첫 화면 문서로 확인한다", () => {
  const base = "a".repeat(40), head = "b".repeat(40);
  const changed = changedPublicPaths(base, head, { exec: () => "public/_headers\n" });
  assert.deepEqual(changed, [], "설정 파일만 바뀌면 바뀐 공개 파일이 없다");
  const names = publishedPaths(changed, new Set(["v41/index.html", REVISION]));
  assert.ok(names.includes(REVISION), "커밋 표시를 견준다");
  assert.ok(names.includes("v41/index.html"), "첫 화면 문서로 확인한다");
  assert.equal(names.some(n => n === "_headers" || n === "_redirects" || n === "_routes.json"), false, "설정 파일은 주소로 부르지 않는다");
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
  }), /배포가 아직 바뀌지 않았다.*0\.3분/);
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

test('#2909 folder index.html follows same-site redirect to folder URL and compares built bytes', async () => {
  const f = fixtures();
  try {
    const name = 'v5/index.html';
    const file = join(f.root, 'dist', name);
    mkdirSync(dirname(file), { recursive: true });
    const bytes = Buffer.from('<!doctype html>v5 index');
    writeFileSync(file, bytes);
    const seen = [];
    const fetcher = async (url, init) => {
      const parsed = new URL(url);
      seen.push({ path: parsed.pathname, search: parsed.search, redirect: init?.redirect });
      if (parsed.pathname === '/v5/index.html') {
        return { ok: false, status: 308, headers: new Headers({ location: '/v5/' + parsed.search }),
          url: String(url), arrayBuffer: async () => new ArrayBuffer(0) };
      }
      if (parsed.pathname === '/v5/') {
        return { ok: true, status: 200, url: 'https://lovetree-4-0.pages.dev/v5/', arrayBuffer: async () => bytes };
      }
      return f.fetcher(url);
    };
    assert.equal(publishedPath('v5/index.html'), '/v5/');
    assert.equal(publishedPath('v41/index.html'), '/v41/');
    assert.equal(await compareAssets(fetcher, f.root, undefined, 10, { changed: [name], revision: f.sha }), true);
    const v5 = seen.filter(s => s.path.startsWith('/v5/'));
    assert.equal(v5[0].path, '/v5/index.html');
    assert.equal(v5[0].redirect, 'manual');
    assert.equal(v5[0].search, '?lt-deploy-check=10');
    assert.equal(v5[1].path, '/v5/');
    assert.equal(v5.length, 2);
  } finally { f.close(); }
});

test('#2909 index.html redirect outside the site is rejected and never fetched', async () => {
  const f = fixtures();
  try {
    const name = 'v5/index.html';
    const file = join(f.root, 'dist', name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '<!doctype html>v5 index');
    const seen = [];
    const fetcher = async url => {
      const parsed = new URL(url);
      seen.push(parsed.href);
      if (parsed.pathname === '/v5/index.html') {
        return { ok: false, status: 308, headers: new Headers({ location: 'https://other.example/v5/' }),
          url: String(url), arrayBuffer: async () => new ArrayBuffer(0) };
      }
      if (parsed.origin !== 'https://lovetree-4-0.pages.dev') throw new Error('must not fetch ' + url);
      return f.fetcher(url);
    };
    await assert.rejects(compareAssets(fetcher, f.root, undefined, 10, { changed: [name], revision: f.sha }),
      /v5\/index\.html: redirect leaves site: https:\/\/other\.example\/v5\//);
    assert.ok(seen.includes('https://lovetree-4-0.pages.dev/v5/index.html?lt-deploy-check=10'));
    assert.ok(seen.every(href => !href.includes('other.example')), 'outside site never requested');
  } finally { f.close(); }
});

test('#2909 index.html same-site redirect to wrong path still fails', async () => {
  const f = fixtures();
  try {
    const name = 'v5/index.html';
    const file = join(f.root, 'dist', name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, '<!doctype html>v5 index');
    const fetcher = async url => {
      const parsed = new URL(url);
      if (parsed.pathname === '/v5/index.html') {
        return { ok: false, status: 308, headers: new Headers({ location: '/v41/' }),
          url: String(url), arrayBuffer: async () => new ArrayBuffer(0) };
      }
      if (parsed.pathname === '/v41/') {
        return { ok: true, status: 200, url: 'https://lovetree-4-0.pages.dev/v41/', arrayBuffer: async () => Buffer.from('wrong page') };
      }
      return f.fetcher(url);
    };
    await assert.rejects(compareAssets(fetcher, f.root, undefined, 10, { changed: [name], revision: f.sha }),
      /v5\/index\.html: unexpected redirect to \/v41\//);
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

// ── 2026-12-02 사고: 배포 성공 알림 뒤에도 평 주소가 직전 배포의 첫 화면(옛 진입 파일)을 잠깐 내보냈다. ──
// 아래는 진짜 HTTP 가짜 서버로 그 모양을 만든다: 캐시를 피한 꼬리 주소는 새 화면, 꼬리 없는 평 주소는 정해진 순서대로 옛/새 화면.
const entryHtml = (entry, preloads, extra = '') => '<!doctype html><html><head><link rel="canonical" href="https://lovetree.padiem.net/">'
  + `<script type="module" crossorigin src="/assets/${entry}.js"></script>`
  + preloads.map(name => `<link rel="modulepreload" crossorigin href="/assets/${name}.js">`).join('')
  + '<link rel="stylesheet" href="/v41/shell.css"><script src="/v41/deploy-recovery.js"></script>' + extra
  + `</head><body>${entry}</body></html>`;
const NEW_INDEX = entryHtml('v41shell-NEW', ['chunk-a-NEW', 'chunk-b-NEW']);
const OLD_INDEX = entryHtml('v41shell-OLD', ['chunk-a-NEW', 'chunk-old-only']);
const NEW_HOME = entryHtml('v41home-NEW', ['chunk-a-NEW']);

async function fakeProduction({ plain, files = {} }) {
  const f = fixtures();
  writeFileSync(join(f.root, 'dist', 'v41', 'index.html'), NEW_INDEX);
  writeFileSync(join(f.root, 'dist', 'v41', 'home.html'), NEW_HOME);
  f.content.set('v41/index.html', Buffer.from(NEW_INDEX));
  const seen = [];
  let plainCount = 0;
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://x');
    seen.push({ path: url.pathname, search: url.search, cache: req.headers['cache-control'] || '' });
    const send = (status, type, body, headers = {}) => { res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...headers }); res.end(body); };
    if (url.pathname === '/v41/index.html') return send(308, 'text/plain', '', { location: '/v41/' + url.search });
    if (url.pathname === '/v41/home.html') return send(308, 'text/plain', '', { location: '/v41/home' });
    if (url.pathname === '/v41/') {
      if (url.search) return send(200, 'text/html; charset=utf-8', NEW_INDEX); // 게이트의 캐시 우회 표본은 항상 새 화면
      plainCount += 1;
      return send(200, 'text/html; charset=utf-8', plain(plainCount) === 'old' ? OLD_INDEX : NEW_INDEX);
    }
    if (url.pathname === '/v41/home') return send(200, 'text/html; charset=utf-8', NEW_HOME);
    if (url.pathname === '/v41/shell.css') return send(200, 'text/css', 'body{}');
    if (url.pathname.startsWith('/assets/')) {
      const name = url.pathname.slice('/assets/'.length).replace(/\.js$/, '');
      const rule = files[name];
      const status = typeof rule === 'function' ? rule(seen.filter(s => s.path === url.pathname).length) : (rule ?? 200);
      if (status === 'html') return send(200, 'text/html; charset=utf-8', '<html>fallback</html>');
      return status === 200 ? send(200, 'application/javascript', 'export{}') : send(status, 'text/html; charset=utf-8', '<html>not found</html>');
    }
    const bytes = f.content.get(url.pathname.slice(1));
    const type = /\.m?js$/.test(url.pathname) ? 'application/javascript' : /\.json$/.test(url.pathname) ? 'application/json' : 'application/octet-stream';
    return bytes ? send(200, type, bytes) : send(404, 'text/html; charset=utf-8', '<html>not found</html>');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = `http://127.0.0.1:${server.address().port}`;
  const cloudflareDone = { ok: true, json: async () => ({ check_runs: [{ id: 1, name: 'Cloudflare Pages', app: { slug: 'cloudflare-workers-and-pages' }, status: 'completed', conclusion: 'success' }] }) };
  const fetcher = (url, init) => String(url).startsWith('https://api.github.com/') ? Promise.resolve(cloudflareDone) : fetch(url, init);
  let clock = 0;
  const options = { repo: 'padiem-ai/lovetree-4.0', sha: f.sha, token: 'fake', root: f.root, changes: [], origin, fetcher,
    now: () => clock, pause: async ms => { clock += ms; } };
  return { f, seen, options, clock: () => clock, plainCount: () => plainCount,
    close: async () => { await new Promise(resolve => server.close(resolve)); f.close(); } };
}

test('(가) 평 주소가 처음엔 옛 화면이다가 몇 번 뒤 새 화면이 되면 기다렸다가 통과한다', async () => {
  const fake = await fakeProduction({ plain: n => n <= 3 ? 'old' : 'new' });
  try {
    await waitForProduction(fake.options);
    // 옛 화면 3번 + 새 화면 연속 SETTLE_SAMPLES번이 지나서야 통과, 그동안 간격만큼 기다렸다.
    assert.equal(fake.plainCount(), 3 + SETTLE_SAMPLES);
    assert.equal(fake.clock(), (3 + SETTLE_SAMPLES - 1) * 15_000);
    // 브라우저와 같은 주소(꼬리 없음)를 캐시 없이 요청했다.
    const plain = fake.seen.filter(s => s.path === '/v41/' && !s.search);
    assert.equal(plain.length, 3 + SETTLE_SAMPLES);
    assert.ok(plain.every(s => /no-cache/.test(s.cache)));
  } finally { await fake.close(); }
});

test('(가-2) 새 화면 확인 뒤 옛 화면이 다시 나오면 연속 확인을 처음부터 센다(캐시 우회 표본만 믿지 않는다)', async () => {
  const fake = await fakeProduction({ plain: n => n === 3 ? 'old' : 'new' });
  try {
    await waitForProduction(fake.options);
    assert.equal(fake.plainCount(), 3 + SETTLE_SAMPLES, '옛 화면이 끼면 그 뒤로 새 화면 연속 3번이 더 필요하다');
  } finally { await fake.close(); }
});

test('(나) 끝까지 옛 화면이면 정해진 시간 뒤 "배포가 아직 바뀌지 않았다"로 실패하고 받은·기대 진입 파일을 적는다', async () => {
  const fake = await fakeProduction({ plain: () => 'old' });
  try {
    await assert.rejects(waitForProduction({ ...fake.options, deadlineMs: 120_000 }), error => {
      assert.match(error.message, /^배포가 아직 바뀌지 않았다: 운영이 e{7} 커밋으로 바뀐 것을 2분 안에 확인하지 못했다/);
      assert.match(error.message, /받은 진입 파일 \/assets\/v41shell-OLD\.js, 기대 \/assets\/v41shell-NEW\.js/);
      assert.doesNotMatch(error.message, /콘솔|console/i);
      return true;
    });
    assert.equal(fake.clock(), 120_000);
    assert.ok(fake.plainCount() >= 8);
  } finally { await fake.close(); }
});

test('(다) 표시는 새 화면인데 부르는 파일이 404면 실패하고 파일 이름을 적는다', async () => {
  const fake = await fakeProduction({ plain: () => 'new', files: { 'chunk-a-NEW': 404 } });
  try {
    await assert.rejects(waitForProduction({ ...fake.options, deadlineMs: 120_000 }), error => {
      assert.match(error.message, /운영 첫 화면은 e{7} 커밋으로 바뀌었지만 그 화면이 부르는 파일을 받지 못한다/);
      assert.match(error.message, /\/assets\/chunk-a-NEW\.js HTTP 404/);
      assert.doesNotMatch(error.message, /배포가 아직 바뀌지 않았다/);
      return true;
    });
  } finally { await fake.close(); }
});

test('(다-2) 없는 파일에 200 문서가 돌아와도(SPA 대체) 종류가 달라 실패한다', async () => {
  const fake = await fakeProduction({ plain: () => 'new', files: { 'chunk-b-NEW': 'html' } });
  try {
    await assert.rejects(waitForProduction({ ...fake.options, deadlineMs: 60_000 }), /chunk-b-NEW\.js 종류 text\/html/);
  } finally { await fake.close(); }
});

test('(다-3) 부르는 파일이 조금 늦게 올라오면 기다렸다가 통과한다', async () => {
  const fake = await fakeProduction({ plain: () => 'new', files: { 'chunk-a-NEW': n => n <= 2 ? 404 : 200 } });
  try {
    await waitForProduction(fake.options);
    // 파일 확인은 연속 3번 뒤에 한 번씩이라, 두 번 실패(각 3회 연속 뒤) + 성공 뒤에야 끝난다.
    assert.equal(fake.plainCount(), SETTLE_SAMPLES * 3);
  } finally { await fake.close(); }
});

test('첫 화면 확인은 문서·파일 모두 브라우저가 받는 평 주소를 쓴다', async () => {
  const fake = await fakeProduction({ plain: () => 'new' });
  try {
    await verifyFirstScreenHtml(fake.options.fetcher, fake.f.root, fake.options.origin);
    await verifyFirstScreenFiles(fake.options.fetcher, fake.f.root, fake.options.origin);
    assert.ok(fake.seen.length > 0 && fake.seen.every(s => !s.search), '꼬리(캐시 우회 표본)를 붙이지 않는다');
    const files = fake.seen.map(s => s.path);
    for (const path of ['/v41/', '/v41/home', '/assets/v41shell-NEW.js', '/assets/v41home-NEW.js', '/assets/chunk-a-NEW.js', '/assets/chunk-b-NEW.js', '/v41/shell.css', '/v41/deploy-recovery.js'])
      assert.ok(files.includes(path), path + ' 확인');
  } finally { await fake.close(); }
});

test('진입 파일 이름과 부르는 파일 목록 읽기', () => {
  assert.equal(entryScript(NEW_INDEX), '/assets/v41shell-NEW.js');
  assert.equal(entryScript('<html><script src="/v41/a.js"></script></html>'), null);
  assert.deepEqual(firstScreenRefs(NEW_INDEX + '<script src="https://other.example/x.js"></script><link rel="icon" href="/favicon.ico"><link rel="manifest" href="manifest.webmanifest">', 'https://lovetree-4-0.pages.dev/v41/'), [
    '/assets/chunk-a-NEW.js', '/assets/chunk-b-NEW.js', '/assets/v41shell-NEW.js', '/v41/deploy-recovery.js', '/v41/manifest.webmanifest', '/v41/shell.css',
  ]);
});

test('배포 확인 게이트는 브라우저 설치 뒤 본 검사 바로 앞에서 돈다', () => {
  assert.match(workflow, /npm run build[\s\S]*Install headless browser[\s\S]*production-gate\.mjs[\s\S]*Read-only production smoke test/);
  assert.doesNotMatch(workflow, /production-gate\.mjs[\s\S]*Install headless browser/);
  const between = workflow.slice(workflow.indexOf('production-gate.mjs'), workflow.indexOf('- name: Read-only production smoke test'));
  assert.doesNotMatch(between, /\n\s+- (?:uses|name): (?!Read-only)/, '게이트와 본 검사 사이에 다른 단계가 없다');
});

// #1958: 병합이 잇따르면 앞 실행이 자기 커밋을 영영 못 봐 헛실패했다 — 운영이 이 커밋을 포함한 뒤 커밋이면 통과.
test('#1958 운영의 빌드 표시가 이 실행의 커밋을 포함하면 뒤 커밋이어도 통과로 본다', async () => {
  const sha = 'a'.repeat(40), newer = 'b'.repeat(40), other = 'c'.repeat(40);
  assert.equal(publishedIncludesSha({ sha, published: sha, runGit: () => { throw new Error('부르면 안 된다'); } }), true, '같은 커밋');
  assert.equal(publishedIncludesSha({ sha, published: newer, runGit: () => {} }), true, '뒤 커밋(포함)');
  assert.equal(publishedIncludesSha({ sha, published: other, runGit: () => { const e = new Error('exit 1'); e.status = 1; throw e; } }), false, '포함하지 않는 커밋');
  assert.equal(publishedIncludesSha({ sha, published: 'not-a-sha', runGit: () => {} }), false, '커밋 꼴이 아니다');
  const calls = [];
  publishedIncludesSha({ sha, published: newer, runGit: (cmd, args) => { calls.push([cmd, ...args]); } });
  assert.deepEqual(calls, [['git', 'merge-base', '--is-ancestor', sha, newer]], 'git merge-base --is-ancestor 로 본다');
});

test('#1958 운영이 이 커밋을 포함한 뒤 커밋이면 기다리지 않고 다음 검사로 넘어간다', async () => {
  const sha = 'a'.repeat(40), newer = 'b'.repeat(40);
  let paused = 0;
  const fetcher = async url => String(url).includes('api.github.com')
    ? { ok: true, json: async () => ({ check_runs: [{ id: 1, name: 'Cloudflare Pages', app: { slug: 'cloudflare-workers-and-pages' }, status: 'completed', conclusion: 'success' }] }) }
    : { ok: true, url: String(url), arrayBuffer: async () => Buffer.from(JSON.stringify({ sha: newer })) };
  const result = await waitForProduction({
    repo: 'padiem-ai/lovetree-4.0', sha, token: 'fake', changes: [], deadlineMs: 20_000, intervalMs: 5_000,
    now: () => 0, pause: async () => { paused += 1; }, runGit: () => {}, fetcher
  });
  assert.deepEqual(result, { ahead: true, revision: newer });
  assert.equal(paused, 0, '기다리지 않고 바로 넘어간다');

  // 포함하지 않는 커밋이면 지금처럼 기다린다(대기 기준은 그대로).
  const behind = async url => String(url).includes('api.github.com')
    ? { ok: true, json: async () => ({ check_runs: [{ id: 1, name: 'Cloudflare Pages', app: { slug: 'cloudflare-workers-and-pages' }, status: 'completed', conclusion: 'success' }] }) }
    : { ok: true, url: String(url), arrayBuffer: async () => Buffer.from(JSON.stringify({ sha: 'c'.repeat(40) })) };
  let clock = 0;
  await assert.rejects(waitForProduction({
    repo: 'padiem-ai/lovetree-4.0', sha, token: 'fake', changes: [], deadlineMs: 20_000, intervalMs: 5_000,
    now: () => clock, pause: async ms => { clock += ms; },
    runGit: () => { const e = new Error('exit 1'); e.status = 1; throw e; }, fetcher: behind
  }), /배포가 아직 바뀌지 않았다/);
  assert.equal(clock, 20_000);
});
