import assert from 'node:assert/strict';
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { register } from 'node:module';
import { arch, cpus, platform, tmpdir, totalmem } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { gzipSync } from 'node:zlib';
import { ownerSelectionRoute } from '../public/v41/selection-location.mjs';

const serverDomain = new URL('../src/domain.js', import.meta.url);
const browserDomain = new URL('../public/v41/domain.mjs', import.meta.url);
const root = fileURLToPath(new URL('..', import.meta.url));
const productId = 'lovetree-scale-test';
const subjectId = 'scale-test';
const shareId = 'scale-test-public-tree01';
const clock = '2026-06-01T00:00:00.000Z';
const workspacePath = '/api/workspace?features=bound-writes';
const publicPath = '/api/public/shares/' + shareId;
const screens = ['tree', 'book', 'board', 'network'];
const momentCounts = [300, 600, 1000, 2000];
const treeCounts = [1, 10, 50];
const samples = 3;
const testMaxBody = 128 * 1024 * 1024;
const screenTimeoutMs = 20_000;

function extendMomentLimit(source) {
  const declaration = /^export const MAX_MOMENTS = (?:DEFAULT_TREE_MOMENT_LIMIT|[0-9_]+);$/m;
  assert.match(source, declaration);
  return source.replace(declaration, 'export const MAX_MOMENTS = 2000;');
}

// 이 프로세스에서 불러오는 서버 도메인 한 벌에만 적용한다.
export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  if (url !== serverDomain.href) return result;
  const source = await readFile(serverDomain, 'utf8');
  return { ...result, source: extendMomentLimit(source) };
}

const titles = ['첫 무대', '앵콜 공연', '녹음실의 하루', '여름 합주', '팬과 만난 날',
  '오래 기다린 라이브', '잊지 못할 인터뷰', '마지막 인사', '다시 만난 계절', '새 앨범 이야기'];
const notes = [
  '첫 소절을 듣자 앞줄에 있던 사람들이 같이 숨을 고르던 장면이 떠올랐다.',
  '중간에 멤버들이 서로 바라보고 웃는 모습이 좋아서 영상을 한 번 더 돌려 봤다.',
  '바쁘게 보내던 저녁에 잠깐 멈춰 들었다. 그날의 기분까지 같이 기억하고 싶다.',
  '댓글에서 다들 같은 부분을 이야기했다. 내게도 오래 남은 짧은 장면이었다.',
  '뒤에서 들리던 관객의 목소리와 합이 맞는 순간에 마음이 놓였다.',
  '끝난 줄 알았는데 마지막 인사 뒤에 노래가 다시 시작되었다.',
  '여행에서 돌아오던 기차 안에서 들었다. 창 밖 불빛과 같이 떠오른다.',
  '처음 들을 때와 마음이 달라진 이유를 이 기록을 다시 읽을 때 기억하고 싶다.',
  '어쿠스틱으로 바꾼 구간이 마음에 남았다. 다른 날의 무대와 이어서 듣고 싶다.',
  '친구가 추천한 영상이다. 나중에 같이 보면서 어느 장면이 좋았는지 얘기해야겠다.',
];
const videoCharacters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_-';
const reasons = ['앞 무대에서 이어 들었다.', '같은 노래를 다르게 부른 날.', '친구와 같이 떠올린 기억.',
  '그날의 기분을 다시 생각나게 한 장면.', '비슷한 느낌으로 이어진 두 영상.'];

function videoSample(treeIndex, momentIndex) {
  const serial = treeIndex * 2000 + momentIndex;
  let value = Math.imul(serial + 1, 0x9e3779b1);
  const bytes = Array.from({ length: 8 }, () => {
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    return value >>> 24;
  });
  const id = [...bytes, serial >> 12, serial >> 6, serial]
    .map(part => videoCharacters[part & 63]).join('');
  return { bytes, id };
}

function fixture(momentsPerTree, trees, emotions) {
  return {
    version: 1,
    prefs: { startPlace: 'resume', displayName: '규모 측정 시험계정' },
    trees: Array.from({ length: trees }, (_, t) => {
      const id = 'scale-tree-' + String(t + 1).padStart(2, '0');
      const momentId = i => id + '-moment-' + String(i + 1).padStart(4, '0');
      const moments = Array.from({ length: momentsPerTree }, (_, i) => {
        const { bytes: seed, id: videoId } = videoSample(t, i);
        const title = titles[seed[0] % titles.length] + '에서 다시 보고 싶은 장면 ' + (i + 1);
        const note = notes[seed[1] % notes.length] + ' ' + notes[seed[2] % notes.length];
        const startSeconds = (seed[3] * 256 + seed[4]) % 2400;
        const date = new Date(Date.UTC(2021, 0, 1 + i)).toISOString().slice(0, 10);
        return {
          id: momentId(i), parentId: i ? momentId(Math.floor((i - 1) / 4)) : null,
          title, note, emotion: emotions[seed[5] % emotions.length], date,
          url: 'https://www.youtube.com/watch?v=' + videoId,
          startSeconds, endSeconds: startSeconds + 12 + (seed[6] % 50),
          relation: i ? reasons[seed[7] % reasons.length] : '',
          links: [momentId((i + 7) % momentsPerTree), momentId((i + momentsPerTree - 7) % momentsPerTree)],
          createdAt: date + 'T12:00:00.000Z',
        };
      });
      return { id, subject: '시험 공연 ' + (t + 1), title: '공연을 기억하는 기록 ' + (t + 1),
        coverMomentId: moments[0].id, coverDesign: '', inbox: false, createdAt: clock, updatedAt: clock, moments };
    }),
  };
}

const sizes = value => {
  const bytes = Buffer.from(value);
  return { bytes: bytes.length, gzip: gzipSync(bytes).length };
};
const timed = async run => {
  const start = performance.now();
  const value = await run();
  return { ms: performance.now() - start, value };
};
const median = values => [...values].sort((a, b) => a - b)[1];
const medianFields = records => Object.fromEntries(Object.keys(records[0])
  .map(key => [key, median(records.map(record => record[key]))]));

async function closeServer(server) {
  await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
    server.closeAllConnections();
  });
}

async function runServerCase(state, modules) {
  const { domain, original, http, share, workspace, memoryWorkspace, memoryShare, memoryVisibility } = modules;
  const repo = memoryWorkspace.createMemoryWorkspaceRepo();
  const shareRepo = memoryShare.createMemoryShareRepo();
  const visibilityRepo = memoryVisibility.createMemoryTreeVisibilityRepo();
  const principal = { productId, subjectId };
  const authenticate = async () => principal;
  const workspaceService = workspace.createWorkspaceService({ repo, productId });
  const workspaceHandler = http.createApiHandler({
    authenticate, service: workspaceService, productId, maxBodyBytes: testMaxBody,
  });
  const shareService = share.createShareService({ shareRepo, workspaceRepo: repo, visibilityRepo, productId });
  const shareHandler = share.createShareHandler({ authenticate, service: shareService, productId });
  const handler = http.createNodeHandler(
    request => request.path.startsWith('/api/public/shares/') ? shareHandler(request) : workspaceHandler(request),
    { maxBodyBytes: testMaxBody },
  );
  const expectedMoments = state.trees[0].moments.length;
  const treeId = state.trees[0].id;
  const seed = await workspaceService.write(principal, { state, expectedRevision: 0, clientKey: 'seed' });
  await visibilityRepo.set({ productId, subjectId, treeId, visibility: 'public' });
  await shareRepo.create({ productId, subjectId, shareId, treeId, view: 'book',
    momentCount: expectedMoments, entryMomentId: state.trees[0].moments[0].id });
  const server = createServer(handler);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  try {
    const base = 'http://127.0.0.1:' + server.address().port;
    let revision = seed.revision;
    const results = [];
    let savedResponse;
    for (let i = 0; i < samples; i++) {
      // 실제 수정 저장처럼 이미 저장된 문서에서 첫 트리의 한 순간만 바꾼다.
      state.trees[0].moments[0].note += ' 수정';
      const validation = await timed(() => domain.validateState(state));
      const normalized = validation.value;
      assert.equal(normalized.trees[0].moments.length, expectedMoments);
      assert.equal(normalized.trees[0].moments[0].startSeconds, state.trees[0].moments[0].startSeconds);
      assert.equal(normalized.trees[0].moments[0].links.length, 2);
      const payload = JSON.stringify({ state: normalized, expectedRevision: revision,
        clientKey: 'sample-' + i, expectedSubject: subjectId });
      assert.ok(Buffer.byteLength(payload) <= testMaxBody);
      const request = (path, options) => timed(async () => {
        const response = await fetch(base + path, { ...options, signal: AbortSignal.timeout(60_000) });
        const bytes = Buffer.from(await response.arrayBuffer());
        assert.equal(response.status, 200, path + ' ' + bytes.subarray(0, 256).toString());
        return bytes;
      });
      const put = await request(workspacePath, { method: 'PUT', body: payload,
        headers: { 'content-type': 'application/json' } });
      revision = JSON.parse(put.value).revision;
      assert.equal(revision, seed.revision + i + 1);
      const get = await request(workspacePath);
      const saved = JSON.parse(get.value);
      assert.equal(saved.revision, revision);
      assert.equal(saved.state.trees.length, state.trees.length);
      assert.equal(saved.state.trees[0].moments.length, expectedMoments);
      assert.equal(saved.quarantined, undefined);
      savedResponse = get.value;
      const projection = await timed(() => share.projectSharedTreeFromScan({ state: saved.state, quarantined: [] }, treeId, shareId));
      assert.equal(projection.value.tree.moments.length, expectedMoments);
      const publicGet = await request(publicPath);
      assert.equal(JSON.parse(publicGet.value).tree.moments.length, expectedMoments);
      const workspaceSizes = sizes(JSON.stringify(saved.state));
      const projectionSizes = sizes(JSON.stringify(projection.value.tree));
      const publicSizes = sizes(publicGet.value);
      results.push({ workspaceBytes: workspaceSizes.bytes, workspaceGzip: workspaceSizes.gzip,
        putBytes: Buffer.byteLength(payload), workspaceGetBytes: get.value.length, validationMs: validation.ms, putMs: put.ms, getMs: get.ms,
        projectionBytes: projectionSizes.bytes, projectionGzip: projectionSizes.gzip, projectionMs: projection.ms,
        publicBytes: publicSizes.bytes, publicGzip: publicSizes.gzip, publicMs: publicGet.ms });
    }
    const metrics = medianFields(results);
    let domainAccepts = true;
    try { original.validateState(state); } catch { domainAccepts = false; }
    const defaultPut = metrics.putBytes > http.DEFAULT_MAX_BODY_BYTES ? 413 : domainAccepts ? 200 : 400;
    return { metrics, defaultPut, domainAccepts, savedResponse };
  } finally {
    await closeServer(server);
    await handler.closeAfterResponse();
  }
}

async function waitForPaint(page, tree, treeCount, screen, since, timeout) {
  const ready = await page.waitForFunction(({ screen, treeId, count, treeCount, since }) => {
    const mark = performance.getEntriesByName('lt41-view-ready').at(-1);
    const chosen = window.LT41;
    const frame = document.querySelector('#view:not([hidden])');
    const data = frame?.contentWindow?.LTDEMO;
    if (mark?.detail.view === screen && mark.startTime >= since && chosen?.tree?.id === treeId &&
        chosen.trees.length === treeCount && (screen === 'shelf' || (data?.treeId === treeId && data.moments.length === count))) {
      return { firstDrawMs: mark.startTime - since };
    }
    return null;
  }, { screen, treeId: tree.id, count: tree.moments.length, treeCount, since }, { timeout });
  try { return await ready.jsonValue(); }
  finally { await ready.dispose(); }
}

async function measureScreens(browser, base, patchedDomain, state, capturePids) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'block' });
  const tree = state.trees[0];
  try {
    await context.route('**/*', route => {
      const { origin, pathname } = new URL(route.request().url());
      if (origin !== base) return route.abort();
      if (pathname === '/v41/domain.mjs') return route.fulfill({
        contentType: 'text/javascript; charset=utf-8', body: patchedDomain,
      });
      if (pathname === '/api/workspace') return route.continue();
      if (pathname === '/api/account') return route.fulfill({ json: { ok: true, subject: subjectId } });
      if (pathname.startsWith('/api/')) return route.fulfill({ json: { ok: true, items: [], shares: [] } });
      return route.continue();
    });
    const page = await context.newPage();
    const routeFor = view => ownerSelectionRoute({ view, treeId: tree.id, momentId: tree.moments[0].id });
    await page.goto(base + '/v41/' + routeFor('shelf'), { waitUntil: 'commit' });
    const { firstDrawMs: openWorkspaceMs } = await waitForPaint(page, tree, state.trees.length, 'shelf', 0, 180_000);
    const cdp = await context.newCDPSession(page);
    const views = {};
    for (const screen of screens) {
      const openScreen = async () => {
        const since = await page.evaluate(route => {
          const start = performance.now();
          setTimeout(() => { location.hash = route; }, 0);
          return start;
        }, routeFor(screen));
        return waitForPaint(page, tree, state.trees.length, screen, since, screenTimeoutMs);
      };
      // Playwright의 응답이 바쁜 렌더러에 묶여도 바깥 타이머로 상한을 지킨다.
      const deadline = new AbortController();
      let paint;
      try {
        paint = await Promise.race([openScreen(), delay(screenTimeoutMs, null, { signal: deadline.signal })]);
      } catch (error) {
        if (error.name !== 'TimeoutError') throw error;
      } finally {
        deadline.abort();
      }
      if (!paint) {
        console.error(screen + ' 첫 그림 신호 시간 초과');
        views[screen] = { firstDrawMs: null, jsHeapBytes: null };
        // 마지막 화면의 렌더러가 계속 계산하면 이 시험 페이지의 렌더러를 닫는다.
        // 브라우저와 다음 표본의 컨텍스트는 그대로 사용한다.
        if (screen === screens.at(-1)) {
          await Promise.race([cdp.send('Page.crash').catch(() => {}), delay(1000)]);
        }
        continue;
      }
      const heap = await cdp.send('Runtime.getHeapUsage');
      views[screen] = { ...paint, jsHeapBytes: heap.usedSize };
    }
    await capturePids();
    return { openWorkspaceMs, views };
  } finally {
    await context.close();
  }
}

async function withBrowser(run) {
  const { chromium } = await import('playwright');
  const { build, preview } = await import('vite');
  const tempRoot = resolve(tmpdir());
  const outDir = await mkdtemp(join(tempRoot, 'lovetree-moment-scale-'));
  let web, browserServer, browser, cdp;
  const browserPids = new Set();
  let browserLeft = 0;
  const capturePids = async () => {
    const { processInfo } = await cdp.send('SystemInfo.getProcessInfo');
    for (const entry of processInfo) if (entry.id > 0) browserPids.add(entry.id);
  };
  try {
    const patchedDomain = extendMomentLimit(await readFile(browserDomain, 'utf8'));
    await build({
      root, logLevel: 'error', build: { outDir, emptyOutDir: true },
      plugins: [{ name: 'measure-moment-limit', enforce: 'pre', transform(_source, id) {
        if (id.replaceAll('\\', '/').endsWith('/public/v41/domain.mjs')) return patchedDomain;
      } }],
    });
    let workspaceResponse;
    web = await preview({
      root, logLevel: 'error', build: { outDir }, preview: { host: '127.0.0.1', port: 0 },
      plugins: [{ name: 'measure-workspace-fixture', configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url?.split('?')[0] !== '/api/workspace' || req.method !== 'GET' || !workspaceResponse) return next();
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
          res.end(workspaceResponse);
        });
      } }],
    });
    const base = 'http://127.0.0.1:' + web.httpServer.address().port;
    browserServer = await chromium.launchServer({ headless: true });
    browserPids.add(browserServer.process().pid);
    browser = await chromium.connect(browserServer.wsEndpoint());
    cdp = await browser.newBrowserCDPSession();
    await capturePids();
    const rows = await run((state, response) => {
      workspaceResponse = response;
      return measureScreens(browser, base, patchedDomain, state, capturePids);
    });
    return { rows, browserVersion: browser.version() };
  } finally {
    try {
      try { await browser?.close(); }
      finally { await browserServer?.close(); }
    } finally {
      let left = [...browserPids];
      for (let i = 0; i < 20 && left.length; i++) {
        left = left.filter(pid => {
          try { process.kill(pid, 0); return true; }
          catch (error) { return error.code !== 'ESRCH'; }
        });
        if (left.length) await delay(100);
      }
      browserLeft = left.length;
      console.error('BROWSER_LEFT=' + browserLeft);
      try { if (web) await closeServer(web.httpServer); }
      finally {
        assert.equal(dirname(resolve(outDir)), tempRoot);
        assert.ok(basename(outDir).startsWith('lovetree-moment-scale-'));
        await rm(outDir, { recursive: true, force: true });
      }
    }
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    'server-only': { type: 'boolean' }, case: { type: 'string', multiple: true }, checkpoint: { type: 'string' },
  } });
  const cases = momentCounts.flatMap(moments => treeCounts.map(trees => ({ moments, trees })))
    .filter(({ moments, trees }) => !values.case || values.case.includes(moments + 'x' + trees));
  assert.equal(cases.length, values.case?.length ?? momentCounts.length * treeCounts.length, '예: --case 300x1');
  if (values.checkpoint) await writeFile(values.checkpoint, '', { flag: 'wx' });
  const original = await import(serverDomain.href + '?original');
  const browserOriginal = await import(browserDomain);
  const limits = {};
  for (const key of ['MAX_MOMENTS', 'MAX_TREES', 'MAX_LINKS']) {
    assert.equal(original[key], browserOriginal[key]);
    limits[key] = original[key];
  }
  register(new URL('?loader', import.meta.url));
  const [domain, http, share, workspace, memoryWorkspace, memoryShare, memoryVisibility] = await Promise.all([
    import(serverDomain),
    import('../server/http.js'),
    import('../server/share-service.js'),
    import('../server/workspace-service.js'),
    import('../server/testing/memory-workspace-repo.js'),
    import('../server/testing/memory-share-repo.js'),
    import('../server/testing/memory-tree-visibility-repo.js'),
  ]);
  assert.equal(domain.MAX_MOMENTS, 2000);
  const modules = { domain, original, http, share, workspace, memoryWorkspace, memoryShare, memoryVisibility };
  const run = async browserMeasure => {
    const rows = [];
    for (const { moments, trees } of cases) {
      console.error('트리당 순간 ' + moments + '개 × 트리 ' + trees + '개');
      const state = fixture(moments, trees, domain.EMOTIONS);
      const { metrics, defaultPut, domainAccepts, savedResponse } = await runServerCase(state, modules);
      const views = {};
      let openWorkspaceMs;
      if (browserMeasure) {
        const runs = [];
        for (let i = 0; i < samples; i++) runs.push(await browserMeasure(state, savedResponse));
        openWorkspaceMs = median(runs.map(run => run.openWorkspaceMs));
        for (const screen of screens) {
          const results = runs.map(run => run.views[screen]);
          const successful = results.filter(result => result.firstDrawMs !== null);
          views[screen] = {
            // 시간 초과는 가장 긴 표본으로 취급하며, 절반 이상이 초과하면 중앙값은 표시하지 않는다.
            firstDrawMs: successful.length >= 2 ? median(successful.map(result => result.firstDrawMs)) : null,
            jsHeapBytes: successful.length === samples ? median(successful.map(result => result.jsHeapBytes)) : null,
            timeouts: samples - successful.length,
          };
        }
      }
      const row = { moments, trees, defaultPut, domainAccepts, ...metrics, openWorkspaceMs, views };
      rows.push(row);
      if (values.checkpoint) await appendFile(values.checkpoint, JSON.stringify(row) + '\n');
    }
    return rows;
  };
  const { rows, browserVersion } = values['server-only'] ? { rows: await run() } : await withBrowser(run);
  console.log(JSON.stringify({ environment: { platform: platform(), arch: arch(), cpu: cpus()[0]?.model,
    memoryBytes: totalmem(), node: process.version, browserVersion }, samples, screenTimeoutMs, limits,
    defaultMaxBody: http.DEFAULT_MAX_BODY_BYTES, rows }, null, 2));
}

if (!new URL(import.meta.url).search) await main();
