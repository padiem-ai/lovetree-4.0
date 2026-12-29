// #3135: 빌드 디렉터리별 첫 방문만 잰다. 외부 사이트를 여는 기능은 없다.
import assert from 'node:assert/strict';
import { appendFileSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// 시험 서버의 원문에만 전송 압축을 씌운다. API·인증은 그대로 통과시킨다.
// 압축 결과만 본문별로 재사용한다. 브라우저 캐시는 회차마다 새로 시작한다.
import { createServer, request } from 'node:http';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { brotliCompressSync, constants } from 'node:zlib';

const encoded = new Map();
function compress(body) {
  const key = createHash('sha256').update(body).digest('hex');
  if (!encoded.has(key)) encoded.set(key, brotliCompressSync(body, {
    params: { [constants.BROTLI_PARAM_QUALITY]: 5 }
  }));
  return encoded.get(key);
}

async function transport(site) {
  const upstream = new URL(site.origin);
  const wire = createServer((req, res) => {
    const headers = { ...req.headers, host: upstream.host };
    if (headers.origin === origin) headers.origin = upstream.origin;
    const forward = request({ hostname: upstream.hostname, port: upstream.port,
      path: req.url, method: req.method, headers }, incoming => {
      const h = { ...incoming.headers };
      if (incoming.statusCode !== 200 || /^\/(api|auth)\//.test(req.url) ||
          !/^(text\/|application\/(javascript|json)|image\/svg)/.test(h['content-type']) ||
          !/\bbr\b/.test(headers['accept-encoding'])) {
        res.writeHead(incoming.statusCode, h);
        incoming.pipe(res);
        return;
      }
      const chunks = [];
      incoming.on('data', chunk => chunks.push(chunk));
      incoming.on('end', () => {
        const body = compress(Buffer.concat(chunks));
        delete h['transfer-encoding'];
        res.writeHead(200, { ...h, 'content-encoding': 'br', 'content-length': body.length });
        res.end(body);
      });
      incoming.on('error', () => res.destroy());
    });
    forward.on('error', () => res.destroy());
    req.pipe(forward);
  });
  wire.listen(0, '127.0.0.1');
  await once(wire, 'listening');
  const origin = `http://127.0.0.1:${wire.address().port}`;
  return { origin, url: path => site.url(path).replace(site.origin, origin), async close() {
    wire.closeAllConnections();
    await new Promise(done => wire.close(done));
    await site.close();
  } };
}

export function routes(root) {
  const entries = readdirSync(join(root, 'v51'), { recursive: true })
    .map(name => name.replaceAll('\\', '/')).filter(name => /(^|\/)index\.html$/.test(name))
    .map(name => '/v51/' + name.slice(0, -'index.html'.length));
  const rules = readFileSync(join(root, '_redirects'), 'utf8');
  for (const [, route] of rules.matchAll(/^(\/v51\/\S+)\s+\/v51\/\s+200\s*$/gm)) entries.push(route);
  return [...new Set(entries)].sort();
}

export function summarize(rows) {
  const fields = ['build', 'path', 'role', 'width', 'net'];
  const metrics = ['fcp', 'load', 'ready', 'bytes', 'requests'];
  const groups = Map.groupBy(rows, row => JSON.stringify(fields.map(f => row[f])));
  return Array.from(groups.values(), group => {
    const out = Object.fromEntries(fields.map(f => [f, group[0][f]]));
    assert.deepEqual(group.map(r => r.round).sort(), [1, 2, 3, 4, 5], JSON.stringify(out));
    assert.ok(group.every(r => r.status === 200 && !r.errors), JSON.stringify(out));
    for (const k of metrics) {
      const values = group.map(r => r[k]);
      assert.ok(values.every(n => Number.isFinite(n) && n > 0), `${k}: ${JSON.stringify(out)}`);
      out[k] = values.sort((a, b) => a - b)[2];
    }
    return out;
  });
}

// 처음 여는 화면 기준. 새로 만들기·결과·방 등 앞 단계가 없는 주소의 복귀도 기록한다.
export async function fixture(root) {
  const { startV5Server } = await import('../tests/helpers/v5-server-2840.mjs');
  const { TREE, document } = await import('../tests/helpers/v5-story-books.mjs');
  const server = await startV5Server({ root: resolve(root), agreement: true, realFeed: true });
  try {
    for (const subjectId of ['subject-a', 'subject-b']) {
      const doc = document('속도 확인');
      doc.trees[0].subject = '속도 확인';
      doc.trees[0].moments = doc.trees[0].moments.slice(0, 1);
      const saved = await server.repo.commit({ productId: 'lovetree', subjectId, doc,
        expectedRevision: 0, clientKey: 'first', requestHash: 'first' });
      assert.equal(saved.status, 'saved');
    }
    const { shareId } = await server.publish({ subjectId: 'subject-b', treeId: TREE });
    for (const path of ['/v51/', '/v51/app.js']) {
      const response = await fetch(server.origin + path);
      assert.equal(response.status, 200);
      const file = path.endsWith('/') ? path + 'index.html' : path;
      assert.ok(Buffer.from(await response.arrayBuffer()).equals(readFileSync(join(root, file))), file);
    }
    const params = { '/v51/tree': '?t=' + shareId, '/v51/lovee': '?n=tester_b' };
    const catalog = readFileSync(join(root, 'v51/people.js'), 'utf8');
    const person = catalog.match(/const LIST=\[\s*\['([a-z0-9_-]+)'/)?.[1];
    assert.ok(person);
    const url = path => server.origin + path.replace('/p/*', '/p/' + person) + (params[path] || '');
    return await transport({ ...server, url });
  } catch (error) {
    await server.close();
    throw error;
  }
}

export function observe() {
  if (window !== window.top) return;
  performance.setResourceTimingBufferSize(3000);
  const info = window.__speed51 = { ready: null };
  const shared = !location.pathname.endsWith('/') || location.pathname === '/v51/';
  const check = () => {
    if (shared && !document.documentElement.classList.contains('up')) return requestAnimationFrame(check);
    if (location.pathname === '/v51/vip/' && !document.querySelector('#tkList > *')) return requestAnimationFrame(check);
    const room = location.pathname === '/v51/room';
    const root = room ? document.getElementById('arcade')?.shadowRoot : document;
    if (!root) return requestAnimationFrame(check);
    const selector = room ? '#roomHome' : 'a[href],button,input,select,textarea,[role="button"]';
    for (const el of root.querySelectorAll(selector)) {
      if (el.matches(':disabled,[aria-disabled="true"]') || el.closest('[inert],[hidden]')) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = el.getBoundingClientRect();
      const hit = root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      if (!r.width || !r.height || !hit || !el.contains(hit)) continue;
      info.ready = performance.now();
      info.control = el.id || el.tagName;
      return;
    }
    requestAnimationFrame(check);
  };
  document.addEventListener('DOMContentLoaded', () => requestAnimationFrame(check), { once: true });
}

export async function collect(page) {
  await page.waitForFunction(() => window.__speed51?.ready && performance.getEntriesByName('first-contentful-paint').length,
    null, { timeout: 15000 });
  return page.evaluate(async () => {
    const nav = performance.getEntriesByType('navigation')[0];
    const fcp = performance.getEntriesByName('first-contentful-paint')[0].startTime;
    const load = nav.loadEventEnd;
    const { ready, control } = window.__speed51;
    const cutoff = Math.max(fcp, load, ready) + 250;
    await new Promise(done => setTimeout(done, Math.max(0, cutoff - performance.now())));
    const entries = [nav, ...performance.getEntriesByType('resource')].filter(e =>
      e.name.startsWith(location.origin + '/') && e.responseEnd <= cutoff && e.transferSize > 0);
    const bytes = entries.reduce((sum, e) => sum + e.encodedBodySize, 0);
    const at = location.pathname.replace(/\/p\/[^/]+/, '/p/*');
    return { fcp, load: Math.round(load), ready: Math.round(Math.max(ready, fcp)), bytes,
      requests: entries.length, at, control, viewport: innerWidth, member: document.documentElement.classList.contains('up') && typeof Store === 'object' ? !!Store.nick : null };
  });
}

export async function visit(browser, site, { path, role, width, net }, inspect) {
  const mobile = width === 390;
  const context = await browser.newContext({ viewport: { width, height: mobile ? 844 : 900 }, locale: 'ko-KR',
    deviceScaleFactor: 1, isMobile: mobile, hasTouch: mobile, reducedMotion: 'reduce', serviceWorkers: 'block' });
  try {
    if (role === 'member') {
      const login = await context.request.get(site.origin + '/auth/login', { maxRedirects: 0 });
      assert.equal(login.status(), 302);
    }
    const account = await context.request.get(site.origin + '/api/account');
    assert.equal(account.status(), role === 'member' ? 200 : 401);
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    if (net === 'slow') {
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 100,
        downloadThroughput: 625000, uploadThroughput: 125000, connectionType: 'cellular4g' });
    }
    let errors = 0;
    page.on('pageerror', () => errors++);
    page.on('response', r => { if (r.status() === 429 || r.status() >= 500) errors++; });
    await page.addInitScript(observe);
    const response = await page.goto(site.url(path), { waitUntil: 'load', timeout: 60000 });
    const result = await collect(page);
    if (inspect) await inspect(page, result);
    assert.equal(result.viewport, width, path);
    if (result.member !== null) assert.equal(result.member, role === 'member', path);
    return { ...result, status: response.status(), errors };
  } finally {
    await context.close();
  }
}

export async function offlineBrowser() {
  const { chromium } = await import('playwright');
  return chromium.launch({ headless: true, args: ['--no-proxy-server',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1', '--disable-background-networking'] });
}

async function measure([root, build, net, role, size, output, ...selection]) {
  const width = Number(size);
  assert.ok(root && build && output && ['fast', 'slow'].includes(net));
  assert.ok(['guest', 'member'].includes(role) && [390, 1366].includes(width));
  const all = routes(root);
  const paths = selection.length ? selection : all;
  assert.ok(paths.length && new Set(paths).size === paths.length && paths.every(p => all.includes(p)));
  writeFileSync(output, '', { flag: 'wx' });
  const browser = await offlineBrowser();
  const rows = [];
  try {
    for (const path of paths) {
      const site = await fixture(root);
      try {
        for (let round = 1; round <= 5; round++) {
          const key = { build, path, net, role, width, round };
          const row = { ...key, ...await visit(browser, site, key) };
          appendFileSync(output, JSON.stringify(row) + '\n');
          rows.push(row);
        }
        summarize(rows.slice(-5));
      } finally {
        await site.close();
      }
    }
    console.log(build, browser.version(), net, role, width, summarize(rows).length, '× 5 =', rows.length);
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [command, ...files] = process.argv.slice(2);
  if (command === 'table') {
    const rows = files.flatMap(file => readFileSync(file, 'utf8').trim().split(/\r?\n/).map(line => JSON.parse(line)));
    console.log(JSON.stringify(summarize(rows)));
  } else if (command === 'run') await measure(files);
  else throw new Error('run <dist> <build> fast|slow guest|member 1366|390 <new.jsonl> [path ...] | table <files...>');
}
