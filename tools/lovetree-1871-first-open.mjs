#!/usr/bin/env node
/**
 * #1871 첫 열기 — 주소를 연 때부터 쓸 수 있을 때까지를 구간별로 잰다.
 *
 * 이 파일은 측정만 한다. 제품 코드·운영 DB·운영 주소를 건드리지 않는다.
 * 서버는 제품의 작업공간 API(server/http.js + workspace-service)를 메모리 저장소에 물려 루프백에 띄우고,
 * 화면은 빌드 결과(dist)를 그대로 준다. 그래서 요약 읽기·트리 읽기·바뀐 트리 저장이 제품과 같은 길로 돈다.
 * API는 따로 떨어진 일꾼 스레드에서 돈다 — 운영에서 화면 파일(정적 호스팅)과 API 서버가 따로인 것과 같게,
 * 큰 문서를 읽느라 API가 바쁜 동안에도 화면 파일은 바로 나간다.
 *
 * 재는 것(계정 모양 × 여는 화면 × 화면 크기, 번갈아 여러 번)
 *   - 응답 받기: /api/workspace 요청마다 시작·첫 바이트·끝, 바이트 수
 *   - 제품이 남기는 구간 기록(performance.measure 'lt41:*'): JSON 풀기, 검증, 기기 저장본 읽기·쓰기,
 *     화면 모델 만들기, 배치 계산, 그리기
 *   - 첫 그림(제품의 lt41-view-ready), 서버 확인 끝(lt41:synced), 쓸 수 있을 때(둘 중 늦은 쪽)
 *   - 다시 열기(같은 기기에서 새로 고침), 화면·트리 전환, 저장 한 번
 *
 * 사용
 *   npm run build
 *   node tools/lovetree-1871-first-open.mjs --shapes 300x50,3000x1,1000x10 --screens shelf,tree,board \
 *     --viewports 1440x900,390x844 --runs 5 --out <결과.json>
 *   --root public   빌드 없이 원본 모듈로 연다(함수 이름이 살아 있어 --profile 과 함께 쓴다)
 *   --profile       CPU 기록을 떠서 파일·함수별 자기 시간을 적는다(시간 판정에는 쓰지 않는다)
 *   --screens home,network,book  미리보기 밖 화면(첫 화면·지도·책)도 열 수 있다(기본은 서재·트리·보드)
 *   --no-warm / --no-transitions / --no-save   해당 측정을 건너뛴다
 *   --shift         전체 문서 읽기를 붙잡아 미리보기만 그려진 상태와 확인 뒤 상태의 카드 자리·크기를 견준다(첫 열기 읽기가 있는 빌드에서)
 *
 * 포트는 0(자동)이다. 브라우저는 헤드리스 하나만 띄우고 끝나면 닫는다(BROWSER_LEFT 출력).
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createServer, request as httpRequest } from 'node:http';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { setTimeout as sleep } from 'node:timers/promises';
import { AsyncLocalStorage } from 'node:async_hooks';
import { performance as nodePerformance } from 'node:perf_hooks';

import { validateState } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createApiHandler, createNodeHandler } from '../server/http.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { ownerSelectionRoute } from '../public/v41/selection-location.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const PRODUCT_ID = 'lovetree-measure-1871';
const SCREEN_FILE = { home: 'src064-orbit.html', shelf: 'track32-bookshelf.html', tree: 'track61-tree.html', board: 'track58-pinboard.html', book: 'track59-sketchbook.html', network: 'track56-network.html' };
const OPEN_TIMEOUT_MS = 120_000;

// ---------------------------------------------------------------- 시험 자료

// tools/lovetree-1815-measure.mjs 의 보통 기록과 같은 모양이다(앞선 측정과 견줄 수 있게).
export function buildState(moments, trees) {
  const dateAt = i => new Date(Date.UTC(2026, 0, 1) + (i % 364) * 86_400_000).toISOString().slice(0, 10);
  const videoIdFor = (t, i) => 'vid' + String(t).padStart(2, '0') + String(i).padStart(6, '0');
  const treeList = [];
  for (let t = 0; t < trees; t += 1) {
    const list = [];
    for (let i = 0; i < moments; i += 1) {
      const url = i % 3 === 0 ? 'https://www.youtube.com/watch?v=' + videoIdFor(t, i) : '';
      const moment = {
        id: 'm' + t + '_' + i,
        parentId: i === 0 ? null : 'm' + t + '_' + (i - 1),
        relation: i === 0 ? '' : '이어서 보고 싶어서',
        title: '무대 뒤에서 들은 노래 ' + (i + 1),
        note: i % 5 === 0
          ? '오래 기억하고 싶은 마음이 남아서 몇 번이고 다시 들었다. 그날의 공기가 아직도 생각난다.'
          : '오래 기억하고 싶은 마음이 남아서 다시 들었다.',
        emotion: ['설렘', '위로', '벅참', '그리움', '고마움', '즐거움'][i % 6],
        date: dateAt(i),
        url,
        links: i % 10 === 9 ? ['m' + t + '_' + (i - 1)] : [],
        createdAt: dateAt(i) + 'T00:00:00.000Z'
      };
      if (url) {
        moment.mediaMetadata = {
          title: '라이브 무대 영상 ' + (i + 1), channel: '무대 채널',
          thumbnail: 'https://i.ytimg.com/vi/' + videoIdFor(t, i) + '/hqdefault.jpg',
          vertical: false, width: 1280, height: 720
        };
        if (i % 6 === 0) { moment.startSeconds = 30; moment.endSeconds = 90; }
      }
      if (i % 5 === 0) {
        moment.x = (i % 10) * 300; moment.y = Math.floor(i / 10) * 424; moment.rot = (i % 7) - 3;
        moment.pinStyle = 'pin'; moment.cardStyle = 'paper'; moment.color = 'rose';
        moment.keywords = ['라이브', '무대', '기억'];
      }
      list.push(moment);
    }
    treeList.push({
      id: 't' + t, subject: '측정 대상 ' + (t + 1), title: '측정 트리 ' + (t + 1), openView: 'tree',
      coverMomentId: '', coverDesign: '', inbox: false,
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z', moments: list
    });
  }
  return { version: 1, trees: treeList, prefs: { theme: 'garden' } };
}

// ---------------------------------------------------------------- 서버

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon'
};

async function resolveStatic(root, clean) {
  let target = path.resolve(root, '.' + clean);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  try { if ((await stat(target)).isDirectory()) target = path.join(target, 'index.html'); } catch { return null; }
  try { return (await stat(target)).isFile() ? target : null; } catch { return null; }
}

// 일꾼 스레드: 제품 API만 돌린다. 본 스레드는 화면 파일을 주고 /api/workspace 를 이쪽으로 넘긴다.
async function runApiWorker() {
  // 서버 쪽 시간: 요청마다 저장소 읽기(load), 그 밖의 처리(검증·요약, app−load), 본문 글자로 만들기(json)를
  // Server-Timing 머리로 돌려준다. 화면은 Resource Timing의 serverTiming으로 읽는다(같은 출처). 동작은 바꾸지 않는다.
  const timing = new AsyncLocalStorage();
  const memoryRepo = createMemoryWorkspaceRepo();
  const repo = { ...memoryRepo, async load(...args) {
    const started = nodePerformance.now();
    try { return await memoryRepo.load(...args); } finally { const slot = timing.getStore(); if (slot) slot.load += nodePerformance.now() - started; }
  } };
  const service = createWorkspaceService({ repo, productId: PRODUCT_ID });
  const subjectOf = request => String(request?.headers?.['x-measure-account'] || 'usr_1871_default');
  const authenticate = async request => ({ productId: PRODUCT_ID, subjectId: subjectOf(request) });
  const handler = createApiHandler({ authenticate, service, productId: PRODUCT_ID });
  const timedHandler = request => timing.run({ load: 0 }, async () => {
    const started = nodePerformance.now();
    const result = await handler(request);
    const app = nodePerformance.now() - started;
    if (request?.path !== '/api/workspace' || request?.method !== 'GET' || !result?.body || result.binary || result.serializedJson) return result;
    const jsonStarted = nodePerformance.now();
    const serializedJson = JSON.stringify(result.body);
    const json = nodePerformance.now() - jsonStarted;
    const load = timing.getStore().load;
    const header = ['load;dur=' + load.toFixed(1), 'work;dur=' + (app - load).toFixed(1), 'json;dur=' + json.toFixed(1)].join(', ');
    return { ...result, serializedJson, headers: { ...(result.headers || {}), 'server-timing': header } };
  });
  const api = createNodeHandler(timedHandler);
  const server = createServer((request, response) => { api(request, response).catch(() => { try { response.destroy(); } catch {} }); });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const shapes = new Map();
  parentPort.on('message', async message => {
    try {
      if (message.type === 'shape') { shapes.set(message.key, message.state); parentPort.postMessage({ id: message.id, ok: true }); return; }
      if (message.type === 'seed') {
        const saved = await service.write({ productId: PRODUCT_ID, subjectId: message.subject }, { state: shapes.get(message.key), expectedRevision: 0, clientKey: 'seed-' + message.subject });
        parentPort.postMessage({ id: message.id, ok: true, revision: saved.revision });
        return;
      }
      if (message.type === 'close') {
        await new Promise(resolve => { server.close(() => resolve()); server.closeAllConnections?.(); });
        await api.closeAfterResponse?.();
        parentPort.postMessage({ id: message.id, ok: true });
      }
    } catch (error) {
      parentPort.postMessage({ id: message.id, ok: false, error: String(error?.message || error) });
    }
  });
  parentPort.postMessage({ type: 'ready', port: server.address().port });
}

export async function startMeasureServer({ staticRoot: givenRoot }) {
  const staticRoot = path.resolve(givenRoot);
  const worker = new Worker(new URL(import.meta.url), { workerData: { role: 'lt1871-api' } });
  const apiPort = await new Promise((resolve, reject) => {
    worker.once('error', reject);
    worker.once('message', message => message?.type === 'ready' ? resolve(message.port) : reject(new Error('API 일꾼이 뜨지 않았어요.')));
  });
  let serial = 0;
  const waiting = new Map();
  worker.on('message', message => { const done = waiting.get(message?.id); if (done) { waiting.delete(message.id); done(message); } });
  const ask = message => new Promise((resolve, reject) => {
    const id = (serial += 1);
    waiting.set(id, answer => answer.ok ? resolve(answer) : reject(new Error(answer.error || 'API 일꾼 오류')));
    worker.postMessage({ ...message, id });
  });
  const subjectOf = request => String(request?.headers?.['x-measure-account'] || 'usr_1871_default');
  const server = createServer(async (request, response) => {
    const pathname = decodeURIComponent(String(request.url || '/').split('?')[0]);
    try {
      if (pathname === '/__blank') { response.writeHead(200, { 'content-type': MIME['.html'] }); response.end('<!doctype html><title>blank</title>'); return; }
      if (pathname === '/api/workspace') {
        // 운영의 중계(Pages 함수 → API 서버)처럼 그대로 넘긴다.
        const upstream = httpRequest({ host: '127.0.0.1', port: apiPort, method: request.method, path: request.url, headers: request.headers }, answer => {
          response.writeHead(answer.statusCode || 502, answer.headers);
          answer.pipe(response);
        });
        upstream.on('error', () => { try { response.destroy(); } catch {} });
        request.pipe(upstream);
        return;
      }
      if (pathname === '/api/account') {
        response.writeHead(200, { 'content-type': MIME['.json'], 'cache-control': 'no-store' });
        response.end(JSON.stringify({ subject: subjectOf(request) }));
        return;
      }
      if (pathname.startsWith('/api/')) {
        response.writeHead(200, { 'content-type': MIME['.json'], 'cache-control': 'no-store' });
        response.end(JSON.stringify({ ok: true, items: [], shares: [], moments: [], total: 0 }));
        return;
      }
      const file = await resolveStatic(staticRoot, pathname);
      if (!file) { response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); response.end('not found'); return; }
      response.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      fs.createReadStream(file).pipe(response);
    } catch {
      try { response.destroy(); } catch {}
    }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  return {
    base,
    addShape: (key, state) => ask({ type: 'shape', key, state }),
    seed: (subject, key) => ask({ type: 'seed', subject, key }),
    async close() {
      await new Promise(resolve => { server.close(() => resolve()); server.closeAllConnections?.(); });
      try { await ask({ type: 'close' }); } catch {}
      await worker.terminate();
    }
  };
}

// ---------------------------------------------------------------- 화면 안에서 모으는 기록

// 모든 문서(셸·화면 틀)에 심는다. 제품이 남기는 표시를 시각과 함께 적어 둘 뿐 동작은 바꾸지 않는다.
const INIT_SCRIPT = () => {
  try {
    localStorage.setItem('lt41.theme', 'garden');
    localStorage.setItem('lt41.tips.firstTree', '1');
  } catch {}
  const log = { ready: [], long: [] };
  Object.defineProperty(window, '__LT1871__', { value: log, configurable: true });
  if (window.top === window) {
    window.addEventListener('lt41-view-ready', event => {
      log.ready.push({ t: performance.now(), view: event.detail?.view, screen: event.detail?.screen });
    });
  }
  try {
    new PerformanceObserver(list => { for (const entry of list.getEntries()) log.long.push({ t: entry.startTime, ms: entry.duration }); })
      .observe({ type: 'longtask', buffered: true });
  } catch {}
};

function collectInPage() {
  const origin = performance.timeOrigin;
  const measuresOf = (win, frameName) => {
    try {
      const shift = win.performance.timeOrigin - origin;
      const rows = [];
      for (const entry of win.performance.getEntriesByType('measure')) {
        if (entry.name.startsWith('lt41:')) rows.push({ name: entry.name.slice(5), t: entry.startTime + shift, ms: entry.duration, frame: frameName });
      }
      for (const entry of win.performance.getEntriesByType('mark')) {
        if (entry.name.startsWith('lt41:')) rows.push({ name: entry.name.slice(5), t: entry.startTime + shift, ms: 0, mark: true, frame: frameName });
      }
      return rows;
    } catch { return []; }
  };
  const phases = measuresOf(window, 'shell');
  const long = [...(window.__LT1871__?.long || [])];
  for (const frame of document.querySelectorAll('iframe')) {
    try {
      const win = frame.contentWindow;
      if (!win || win.location.href === 'about:blank') continue;
      phases.push(...measuresOf(win, frame.id || 'frame'));
      const shift = win.performance.timeOrigin - origin;
      for (const item of (win.__LT1871__?.long || [])) long.push({ t: item.t + shift, ms: item.ms });
    } catch {}
  }
  const nav = performance.getEntriesByType('navigation')[0];
  const resources = performance.getEntriesByType('resource');
  const workspace = resources.filter(entry => new URL(entry.name).pathname === '/api/workspace').map(entry => ({
    query: new URL(entry.name).search, start: entry.startTime, requestStart: entry.requestStart, responseStart: entry.responseStart,
    end: entry.responseEnd, bytes: entry.decodedBodySize, wire: entry.encodedBodySize,
    server: Object.fromEntries((entry.serverTiming || []).map(item => [item.name, item.duration]))
  }));
  const scripts = resources.filter(entry => /\.(?:m?js|css|html)(?:\?|$)/.test(entry.name));
  const view = document.querySelector('#view:not([hidden])');
  let dom = null;
  try {
    const doc = view?.contentDocument;
    dom = doc ? {
      nodes: doc.querySelectorAll('*').length,
      cards: doc.querySelectorAll('#cards [data-kind="moment"], #cardLayer .card, #shelfRail .book, .shelf-book, [data-book-id]').length
    } : null;
  } catch {}
  return {
    nav: nav ? { responseStart: nav.responseStart, domContentLoaded: nav.domContentLoadedEventEnd, load: nav.loadEventEnd } : null,
    workspace, phases, long,
    ready: [...(window.__LT1871__?.ready || [])],
    resourceCount: resources.length,
    scriptBytes: scripts.reduce((sum, entry) => sum + (entry.decodedBodySize || 0), 0),
    lastScriptEnd: scripts.reduce((max, entry) => Math.max(max, entry.responseEnd), 0),
    dom,
    now: performance.now()
  };
}

// 여는 화면이 그 트리로 그려졌는지 본다. since 뒤에 온 첫 그림 신호만 센다.
function openedPredicate({ view, treeId, moments, trees, since, needSynced }) {
  const log = window.__LT1871__;
  const context = window.LT41;
  if (!log || !context?.tree || document.body.dataset.member !== 'in') return null;
  if (context.tree.id !== treeId || context.tree.moments?.length !== moments || context.trees?.length !== trees) return null;
  const ready = log.ready.find(item => item.view === view && item.t >= since);
  if (!ready) return null;
  const frame = document.querySelector('#view:not([hidden])');
  let doc = null;
  try { doc = frame?.contentDocument; } catch {}
  // 첫 화면(home)은 셸이 안쪽 문서에 화면 이름 속성을 달지 않는다 — 첫 그림 신호(lt41-view-ready)로 판정한다.
  if (view !== 'home' && (!doc || doc.documentElement?.dataset?.v41Screen !== view)) return null;
  if (view === 'tree' && !doc.querySelector('#cards [data-kind="moment"]')) return null;
  if (view === 'board' && !doc.querySelector('#cardLayer .card')) return null;
  const synced = performance.getEntriesByName('lt41:synced').filter(entry => entry.startTime >= since)[0];
  if (needSynced && !synced) return null;
  return { readyAt: ready.t, syncedAt: synced ? synced.startTime : null };
}

// ---------------------------------------------------------------- 한 번 열기

const round = (value, digits = 1) => value === null || value === undefined || Number.isNaN(value) ? null : Math.round(value * 10 ** digits) / 10 ** digits;
const sum = values => values.reduce((total, value) => total + value, 0);
export function median(values) {
  const sorted = values.filter(value => typeof value === 'number' && Number.isFinite(value)).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function summarizeOpen(raw, opened, since = 0) {
  const inWindow = item => item.t >= since - 0.5;
  const phases = raw.phases.filter(inWindow);
  // 구간은 첫 그림까지(before)와 그 뒤(after, 전체 문서 확인 등)로 나눠 적는다.
  const byName = {}, afterPaint = {};
  for (const item of phases) {
    if (item.mark) continue;
    const slot = byName[item.name] ||= { ms: 0, count: 0 };
    slot.ms += item.ms; slot.count += 1;
    if (item.t >= opened.readyAt - 0.5) {
      const late = afterPaint[item.name] ||= { ms: 0, count: 0 };
      late.ms += item.ms; late.count += 1;
    }
  }
  const workspace = raw.workspace.filter(item => item.start >= since - 0.5);
  const serverMsOf = item => item?.server && Object.keys(item.server).length ? round(sum(Object.values(item.server))) : null;
  const requestOf = item => item ? ({ kind: item.query.includes('view=open') ? 'open' : 'full', startMs: round(item.start - since), waitMs: round(item.responseStart - item.requestStart), bodyMs: round(item.end - item.responseStart), totalMs: round(item.end - item.start), bytes: item.bytes,
    serverMs: serverMsOf(item), server: item.server || null }) : null;
  const usable = Math.max(opened.readyAt, opened.syncedAt ?? 0) - since;
  const long = raw.long.filter(inWindow);
  return {
    usableMs: round(usable),
    firstPaintMs: round(opened.readyAt - since),
    syncedMs: opened.syncedAt === null ? null : round(opened.syncedAt - since),
    shellStartMs: workspace.length ? round(workspace[0].start - since) : null,
    fetch: workspace.map(item => ({ query: item.query, startMs: round(item.start - since), waitMs: round(item.responseStart - item.requestStart), bodyMs: round(item.end - item.responseStart), totalMs: round(item.end - item.start), bytes: item.bytes, wire: item.wire })),
    fetchMs: round(sum(workspace.map(item => item.end - item.start))),
    fetchBytes: sum(workspace.map(item => item.bytes || 0)),
    // 첫 요청(첫 그림에 쓰는 응답)과 뒤이은 요청(미리보기 뒤의 전체 문서)을 따로 적는다.
    firstFetch: requestOf(workspace[0]),
    laterFetch: workspace.length > 1 ? { ...requestOf(workspace.at(-1)), totalMs: round(sum(workspace.slice(1).map(item => item.end - item.start))), bytes: sum(workspace.slice(1).map(item => item.bytes || 0)) } : null,
    phases: Object.fromEntries(Object.entries(byName).map(([name, slot]) => [name, { ms: round(slot.ms), count: slot.count }])),
    phasesAfterPaint: Object.fromEntries(Object.entries(afterPaint).map(([name, slot]) => [name, { ms: round(slot.ms), count: slot.count }])),
    longTaskMs: round(sum(long.map(item => item.ms))),
    longTaskMaxMs: round(Math.max(0, ...long.map(item => item.ms))),
    dom: raw.dom,
    scriptBytes: raw.scriptBytes,
    resourceCount: raw.resourceCount
  };
}

async function waitOpened(page, target, since, needSynced) {
  const handle = await page.waitForFunction(openedPredicate, { ...target, since, needSynced }, { polling: 50, timeout: OPEN_TIMEOUT_MS });
  try { return await handle.jsonValue(); } finally { await handle.dispose(); }
}

async function measureSession(browser, { base, shape, screen, viewport, subject, options, profiler }) {
  const context = await browser.newContext({
    viewport, reducedMotion: 'reduce', serviceWorkers: 'block',
    extraHTTPHeaders: { 'x-measure-account': subject }
  });
  const pageErrors = [];
  const out = { shape: shape.key, screen, viewport: viewport.width + 'x' + viewport.height };
  try {
    await context.addInitScript(INIT_SCRIPT);
    const page = await context.newPage();
    page.on('pageerror', error => pageErrors.push(String(error?.message || error).slice(0, 200)));
    const target = { view: screen, treeId: 't0', moments: shape.moments, trees: shape.trees };
    const url = base + '/v41/?account=1' + ownerSelectionRoute({ view: screen, treeId: 't0', momentId: 'm0_0' });
    let cdp = null;
    if (profiler) {
      await page.goto(base + '/__blank');
      cdp = await context.newCDPSession(page);
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 200 });
      await cdp.send('Profiler.start');
    }
    await page.goto(url, { waitUntil: 'commit', timeout: OPEN_TIMEOUT_MS });
    const opened = await waitOpened(page, target, 0, options.needSynced);
    await page.waitForTimeout(options.settleMs);
    if (cdp) {
      const { profile } = await cdp.send('Profiler.stop');
      out.profile = summarizeProfile(profile);
    }
    out.cold = summarizeOpen(await page.evaluate(collectInPage), opened);

    if (options.warm) {
      // 같은 기기에서 다시 연다(새로 고침). 기기 저장본이 있으면 그것으로 먼저 그린다.
      await page.reload({ waitUntil: 'commit', timeout: OPEN_TIMEOUT_MS });
      const again = await waitOpened(page, target, 0, options.needSynced);
      await page.waitForTimeout(options.settleMs);
      out.warm = summarizeOpen(await page.evaluate(collectInPage), again);
    }

    if (options.transitions && screen === 'shelf') {
      out.transitions = {};
      const go = async (name, view, treeId, moments) => {
        const since = await page.evaluate(route => { const at = performance.now(); location.hash = route; return at; },
          ownerSelectionRoute({ view, treeId, momentId: treeId.replace('t', 'm') + '_0' }));
        const moved = await waitOpened(page, { view, treeId, moments, trees: shape.trees }, since, false);
        await page.waitForTimeout(options.settleMs);
        out.transitions[name] = summarizeOpen(await page.evaluate(collectInPage), moved, since);
      };
      await go('shelf→tree', 'tree', 't0', shape.moments);
      await go('tree→board', 'board', 't0', shape.moments);
      if (shape.trees > 1) await go('board→다른 트리 보드', 'board', 't1', shape.moments);
      if (shape.trees > 1) await go('다른 트리 트리', 'tree', 't1', shape.moments);
      await go('→shelf', 'shelf', shape.trees > 1 ? 't1' : 't0', shape.moments);
    }

    if (options.save && screen === 'tree') {
      out.save = await measureSave(page, shape);
    }
    out.pageErrors = pageErrors;
  } catch (error) {
    out.error = String(error?.message || error).slice(0, 300);
    out.pageErrors = pageErrors;
  } finally {
    try { await context.close(); } catch {}
  }
  return out;
}

// 저장 한 번: 화면 틀이 보내는 꼬리표 저장 알림으로 순간 하나를 고친다(제품의 저장 길 그대로).
// 적용(화면에 반영) 시간과, 저장 대기 900ms 뒤 서버 확인까지의 보내기 시간을 따로 적는다.
async function measureSave(page, shape) {
  const frame = page.frames().filter(item => item.url().includes(SCREEN_FILE.tree)).at(-1);
  if (!frame) return { error: '트리 화면 틀이 없어요.' };
  const stamp = String(Date.now() % 100000);
  const sent = await frame.evaluate(({ stamp }) => new Promise(resolve => {
    const top = window.parent;
    const since = top.performance.now();
    const started = performance.now();
    const onMessage = event => {
      if (event.data?.type !== 'lt41-tags-saved') return;
      removeEventListener('message', onMessage);
      resolve({ since, replyMs: performance.now() - started, ok: event.data.ok !== false, error: event.data.error || '' });
    };
    addEventListener('message', onMessage);
    top.postMessage({ type: 'lt41-tags', treeId: 't0', momentId: 'm0_1', keywords: ['측정' + stamp] }, location.origin);
    setTimeout(() => { removeEventListener('message', onMessage); resolve({ since, replyMs: null, ok: false, error: '응답 없음' }); }, 10_000);
  }), { stamp });
  if (!sent.ok) return { error: sent.error || '저장 알림이 거절됐어요.' };
  const handle = await page.waitForFunction(since => {
    const synced = performance.getEntriesByName('lt41:synced').filter(entry => entry.startTime > since)[0];
    return synced ? { syncedAt: synced.startTime } : null;
  }, sent.since, { polling: 25, timeout: 30_000 });
  const done = await handle.jsonValue();
  await handle.dispose();
  const raw = await page.evaluate(collectInPage);
  const phases = {};
  for (const item of raw.phases) {
    if (item.mark || item.t < sent.since - 0.5) continue;
    const slot = phases[item.name] ||= { ms: 0, count: 0 };
    slot.ms += item.ms; slot.count += 1;
  }
  const requests = raw.workspace.filter(item => item.start >= sent.since);
  return {
    applyMs: round(sent.replyMs),
    untilSyncedMs: round(done.syncedAt - sent.since),
    // 저장 대기(900ms)는 제품이 일부러 두는 묶음 시간이라 빼고 적는다.
    saveMs: round(sent.replyMs + sum(requests.map(item => item.end - item.start)) + (phases['push-prepare']?.ms || 0)),
    requestMs: round(sum(requests.map(item => item.end - item.start))),
    requests: requests.length,
    phases: Object.fromEntries(Object.entries(phases).map(([name, slot]) => [name, { ms: round(slot.ms), count: slot.count }]))
  };
}

// ---------------------------------------------------------------- CPU 기록 요약

function summarizeProfile(profile) {
  const nodes = new Map(profile.nodes.map(node => [node.id, node]));
  const self = new Map();
  const deltas = profile.timeDeltas || [];
  profile.samples.forEach((id, index) => { self.set(id, (self.get(id) || 0) + (deltas[index] || 0)); });
  const byFunction = new Map();
  const byFile = new Map();
  let total = 0;
  for (const [id, micros] of self) {
    const frame = nodes.get(id)?.callFrame;
    if (!frame || frame.functionName === '(idle)') continue;
    const file = frame.url ? decodeURIComponent(new URL(frame.url).pathname.split('/').pop() || frame.url) : '(내장)';
    const name = (frame.functionName || '(이름 없음)') + ' @ ' + file + (frame.url ? ':' + (frame.lineNumber + 1) : '');
    byFunction.set(name, (byFunction.get(name) || 0) + micros);
    const fileKey = frame.url ? file : frame.functionName;
    byFile.set(fileKey, (byFile.get(fileKey) || 0) + micros);
    total += micros;
  }
  const top = (map, count) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, count).map(([name, micros]) => ({ name, ms: round(micros / 1000) }));
  return { totalMs: round(total / 1000), files: top(byFile, 25), functions: top(byFunction, 40) };
}


// ---------------------------------------------------------------- 미리보기 → 확인 뒤 자리 차이

// 전체 문서 읽기를 붙잡아 미리보기만 그려진 상태에서 보이는 카드의 자리·크기를 재고, 풀어 준 뒤 다시 잰다.
// 같은 카드(id)가 두 상태에서 같은 자리·크기여야 전체 문서가 온 뒤 화면이 움직이지 않는다.
const SHIFT_PROBES = {
  shelf: '#shelfRail .book-card',
  tree: '#cards .ts-card[data-id]',
  board: '#cardLayer .card[data-id]',
  book: '.moment[data-moment]'
};

function probeCards({ selector, screen }) {
  const rows = [];
  for (const card of document.querySelectorAll(selector)) {
    const rect = card.getBoundingClientRect();
    if (!rect.width || !rect.height) continue;
    const id = screen === 'shelf' ? (card.querySelector('[data-book-id]')?.dataset.bookId || '') : screen === 'book' ? (card.dataset.moment || '') : (card.dataset.id || '');
    rows.push({ id, x: rect.left, y: rect.top, w: rect.width, h: rect.height,
      images: card.querySelectorAll('img').length, loadButtons: /영상 썸네일 불러오기/.test(card.textContent || '') ? 1 : 0 });
  }
  return rows;
}

function probeShell() {
  const visible = element => !!element && element.getClientRects().length > 0 && getComputedStyle(element).visibility !== 'hidden';
  const labels = [...document.querySelectorAll('button')].filter(visible).map(button => (button.textContent || '').trim());
  const context = window.LT41;
  return {
    member: document.body.dataset.member || '',
    ownerVerified: context?.ownerVerified === true,
    writable: context?.writable === true,
    trees: context?.trees?.length ?? null,
    stubTrees: (context?.trees || []).filter(tree => tree.previewStub).length,
    chosenMoments: context?.tree?.moments?.length ?? null,
    writeButtons: labels.filter(text => text.includes('순간 추가')).length,
    accountButtons: labels.filter(text => text === '나').length
  };
}

export function compareCards(preview, final, tolerance = 0.5) {
  const byId = new Map(final.map(card => [card.id, card]));
  const seen = new Set();
  let common = 0, moved = 0, maxPos = 0, maxSize = 0, previewOnly = 0;
  for (const card of preview) {
    const other = byId.get(card.id);
    if (!other) { previewOnly += 1; continue; }
    seen.add(card.id);
    common += 1;
    const pos = Math.max(Math.abs(card.x - other.x), Math.abs(card.y - other.y));
    const size = Math.max(Math.abs(card.w - other.w), Math.abs(card.h - other.h));
    maxPos = Math.max(maxPos, pos); maxSize = Math.max(maxSize, size);
    if (pos > tolerance || size > tolerance) moved += 1;
  }
  return { common, moved, previewOnly, finalOnly: final.filter(card => !seen.has(card.id)).length, maxPosPx: round(maxPos, 1), maxSizePx: round(maxSize, 1) };
}

async function measureShift(browser, { base, shape, screen, viewport, subject, settleMs }) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce', serviceWorkers: 'block', extraHTTPHeaders: { 'x-measure-account': subject } });
  const out = { shape: shape.key, screen, viewport: viewport.width + 'x' + viewport.height, pageErrors: [] };
  try {
    await context.addInitScript(INIT_SCRIPT);
    let release;
    const held = new Promise(resolve => { release = resolve; });
    await context.route('**/api/workspace*', async route => {
      const url = new URL(route.request().url());
      if (route.request().method() === 'GET' && !url.searchParams.has('view') && !url.searchParams.has('tree')) await held;
      await route.continue();
    });
    const page = await context.newPage();
    page.on('pageerror', error => out.pageErrors.push(String(error?.message || error).slice(0, 200)));
    await page.goto(base + '/v41/?account=1' + ownerSelectionRoute({ view: screen, treeId: 't0', momentId: 'm0_0' }), { waitUntil: 'commit', timeout: OPEN_TIMEOUT_MS });
    try {
      await page.waitForFunction(view => (window.__LT1871__?.ready || []).some(item => item.view === view), screen, { polling: 50, timeout: 20_000 });
    } catch {
      // 큰 계정이 아니면(전체 문서가 곧바로 온다) 읽기를 붙잡은 채로는 열리지 않는다 — 미리보기가 없는 모양이다.
      release();
      out.error = '미리보기가 그려지지 않았어요(이 계정 모양은 전체 문서로 열린다).';
      return out;
    }
    await page.waitForTimeout(settleMs + 300);
    const frameOf = () => page.frames().filter(item => item.url().includes(SCREEN_FILE[screen])).at(-1);
    const probe = () => frameOf().evaluate(probeCards, { selector: SHIFT_PROBES[screen], screen });
    out.previewShell = await page.evaluate(probeShell);
    const previewCards = await probe();
    release();
    await page.waitForFunction(() => performance.getEntriesByName('lt41:synced').length > 0, null, { polling: 25, timeout: 60_000 });
    await page.waitForTimeout(1200);
    out.finalShell = await page.evaluate(probeShell);
    const finalCards = await probe();
    Object.assign(out, compareCards(previewCards, finalCards));
    out.previewCards = previewCards.length;
    out.finalCards = finalCards.length;
    out.previewImages = sum(previewCards.map(card => card.images));
    out.finalImages = sum(finalCards.map(card => card.images));
    out.previewLoadButtons = sum(previewCards.map(card => card.loadButtons));
    out.finalLoadButtons = sum(finalCards.map(card => card.loadButtons));
  } catch (error) {
    out.error = String(error?.message || error).slice(0, 300);
  } finally {
    try { await context.close(); } catch {}
  }
  return out;
}

function printShifts(shifts) {
  console.log('\n### 미리보기 → 확인 뒤: 보이는 카드의 자리·크기 차이(같은 카드끼리, 0.5px 넘게 다르면 바뀐 것)\n');
  console.log('| 계정 | 화면 | 크기 | 카드(미리보기/확인 뒤) | 겹친 카드 | 바뀐 카드 | 최대 자리 차이 px | 최대 크기 차이 px | 썸네일 그림(미리보기/확인 뒤) | 불러오기 단추(미리보기/확인 뒤) |');
  console.log('|---|---|---|---|---:|---:|---:|---:|---|---|');
  for (const item of shifts) {
    if (item.error) { console.log('| ' + [item.shape, item.screen, item.viewport, '—', '—', '—', '—', '—', '—', item.error].join(' | ') + ' |'); continue; }
    console.log('| ' + [item.shape, item.screen, item.viewport, item.previewCards + '/' + item.finalCards, item.common, item.moved, item.maxPosPx, item.maxSizePx,
      item.previewImages + '/' + item.finalImages, item.previewLoadButtons + '/' + item.finalLoadButtons].join(' | ') + ' |');
  }
  const first = shifts.find(item => item.previewShell);
  if (first) {
    console.log('\n### 미리보기 동안 셸 상태(첫 표본)\n');
    console.log('| 시점 | 셸 member | ownerVerified | 쓸 수 있음 | 트리 | 겉만 있는 트리 | 고른 트리 순간 | 순간 추가 단추 | 계정(나) 단추 |');
    console.log('|---|---|---|---|---:|---:|---:|---:|---:|');
    for (const [name, shell] of [['미리보기', first.previewShell], ['확인 뒤', first.finalShell]]) {
      console.log('| ' + [name, shell.member, shell.ownerVerified, shell.writable, shell.trees, shell.stubTrees, shell.chosenMoments, shell.writeButtons, shell.accountButtons].join(' | ') + ' |');
    }
  }
}

// ---------------------------------------------------------------- 본체

function parseShapes(text) {
  return text.split(',').map(item => item.trim()).filter(Boolean).map(item => {
    const [moments, trees] = item.split(/x|×/).map(Number);
    if (!Number.isSafeInteger(moments) || !Number.isSafeInteger(trees)) throw new Error('모양은 "순간x트리"로 적어 주세요: ' + item);
    return { key: moments + 'x' + trees, moments, trees };
  });
}
function parseViewports(text) {
  return text.split(',').map(item => item.trim()).filter(Boolean).map(item => {
    const [width, height] = item.split('x').map(Number);
    return { width, height };
  });
}

export function aggregate(sessions) {
  const groups = new Map();
  for (const session of sessions) {
    const key = [session.shape, session.screen, session.viewport].join('|');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(session);
  }
  const fold = rows => {
    const good = rows.filter(Boolean);
    if (!good.length) return null;
    const names = new Set(good.flatMap(row => Object.keys(row.phases || {})));
    return {
      samples: good.length,
      usableMs: round(median(good.map(row => row.usableMs))),
      usableMaxMs: round(Math.max(...good.map(row => row.usableMs))),
      firstPaintMs: round(median(good.map(row => row.firstPaintMs))),
      syncedMs: round(median(good.map(row => row.syncedMs))),
      shellStartMs: round(median(good.map(row => row.shellStartMs))),
      fetchMs: round(median(good.map(row => row.fetchMs))),
      fetchBytes: round(median(good.map(row => row.fetchBytes)), 0),
      firstFetchKind: good[0].firstFetch?.kind ?? null,
      firstFetchMs: round(median(good.map(row => row.firstFetch?.totalMs ?? null))),
      firstFetchWaitMs: round(median(good.map(row => row.firstFetch?.waitMs ?? null))),
      firstFetchServerMs: round(median(good.map(row => row.firstFetch?.serverMs ?? null))),
      firstFetchServer: ['load', 'work', 'json'].map(name => round(median(good.map(row => row.firstFetch?.server?.[name] ?? null)))),
      firstFetchBytes: round(median(good.map(row => row.firstFetch?.bytes ?? null)), 0),
      laterFetchMs: round(median(good.map(row => row.laterFetch?.totalMs ?? null))),
      laterFetchBytes: round(median(good.map(row => row.laterFetch?.bytes ?? null)), 0),
      phasesAfterPaint: Object.fromEntries([...new Set(good.flatMap(row => Object.keys(row.phasesAfterPaint || {})))].sort().map(name => [name, {
        ms: round(median(good.map(row => row.phasesAfterPaint?.[name]?.ms ?? 0))),
        count: round(median(good.map(row => row.phasesAfterPaint?.[name]?.count ?? 0)), 0)
      }])),
      fetchCount: round(median(good.map(row => row.fetch?.length ?? 0)), 0),
      longTaskMs: round(median(good.map(row => row.longTaskMs))),
      cards: round(median(good.map(row => row.dom?.cards ?? null)), 0),
      nodes: round(median(good.map(row => row.dom?.nodes ?? null)), 0),
      phases: Object.fromEntries([...names].sort().map(name => [name, {
        ms: round(median(good.map(row => row.phases?.[name]?.ms ?? 0))),
        count: round(median(good.map(row => row.phases?.[name]?.count ?? 0)), 0)
      }]))
    };
  };
  const cells = [];
  for (const [key, rows] of groups) {
    const [shape, screen, viewport] = key.split('|');
    const transitionNames = new Set(rows.flatMap(row => Object.keys(row.transitions || {})));
    const saves = rows.map(row => row.save).filter(save => save && !save.error);
    cells.push({
      shape, screen, viewport,
      runs: rows.length,
      failed: rows.filter(row => row.error).map(row => row.error),
      pageErrors: sum(rows.map(row => row.pageErrors?.length || 0)),
      cold: fold(rows.map(row => row.cold)),
      warm: fold(rows.map(row => row.warm)),
      transitions: Object.fromEntries([...transitionNames].map(name => [name, fold(rows.map(row => row.transitions?.[name]))])),
      save: saves.length ? {
        samples: saves.length,
        applyMs: round(median(saves.map(save => save.applyMs))),
        saveMs: round(median(saves.map(save => save.saveMs))),
        requestMs: round(median(saves.map(save => save.requestMs))),
        untilSyncedMs: round(median(saves.map(save => save.untilSyncedMs)))
      } : null
    });
  }
  return cells;
}

// 구간 열. '첫 그림까지'는 첫 그림 전에 끝난 일만, '뒤'는 첫 그림 뒤(미리보기 뒤의 전체 문서 확인)에 든 일이다.
const mib = bytes => bytes === null || bytes === undefined ? null : (bytes / 1024 / 1024).toFixed(2) + 'MiB';
const PHASE_COLUMNS = [
  ['셸 시작', row => row.shellStartMs],
  ['받기', row => row.firstFetchMs],
  ['(서버 대기)', row => row.firstFetchWaitMs],
  ['(서버 처리: 읽기/검증·요약/글자로)', row => row.firstFetchServerMs === null || row.firstFetchServerMs === undefined ? null : row.firstFetchServerMs + ' (' + (row.firstFetchServer || []).map(value => value ?? '—').join('/') + ')'],
  ['크기', row => mib(row.firstFetchBytes)],
  ['풀기', row => beforePaint(row, ['ws-parse'])],
  ['검증', row => beforePaint(row, ['guard'])],
  ['저장본 읽기', row => beforePaint(row, ['cache-read'])],
  ['화면 모델', row => beforePaint(row, ['clone', 'state-clone', 'model', 'view-model'])],
  ['배치', row => beforePaint(row, ['layout'])],
  ['그리기', row => beforePaint(row, ['draw'])],
  ['첫 그림', row => row.firstPaintMs],
  ['뒤: 전체 받기', row => row.laterFetchMs],
  ['뒤: 크기', row => mib(row.laterFetchBytes)],
  ['뒤: 풀기·검증·모델', row => afterPaintMs(row, ['ws-parse', 'guard', 'clone', 'state-clone', 'model'])],
  ['저장본 쓰기', row => phaseMs(row, ['cache-write', 'serialize'])],
  ['서버 확인', row => row.syncedMs],
  ['쓸 수 있음', row => row.usableMs]
];
function phaseMs(row, names) {
  const found = names.map(name => row.phases?.[name]?.ms).filter(value => typeof value === 'number');
  return found.length ? round(sum(found)) : null;
}
function afterPaintMs(row, names) {
  const found = names.map(name => row.phasesAfterPaint?.[name]?.ms).filter(value => typeof value === 'number');
  return found.length ? round(sum(found)) : null;
}
function beforePaint(row, names) {
  const all = phaseMs(row, names);
  return all === null ? null : round(all - (afterPaintMs(row, names) ?? 0));
}

export function printTable(title, cells, pick) {
  console.log('\n### ' + title + '\n');
  console.log('| 계정(순간×트리) | 화면 | 크기 | ' + PHASE_COLUMNS.map(column => column[0]).join(' | ') + ' |');
  console.log('|---|---|---|' + PHASE_COLUMNS.map(() => '---:').join('|') + '|');
  for (const cell of cells) {
    const row = pick(cell);
    if (!row) continue;
    console.log('| ' + [cell.shape, cell.screen, cell.viewport, ...PHASE_COLUMNS.map(column => column[1](row) ?? '—')].join(' | ') + ' |');
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    shapes: { type: 'string', default: '300x50,3000x1,1000x10' },
    screens: { type: 'string', default: 'shelf,tree,board' },
    viewports: { type: 'string', default: '1440x900,390x844' },
    runs: { type: 'string', default: '5' },
    root: { type: 'string', default: 'dist' },
    out: { type: 'string' },
    profile: { type: 'boolean', default: false },
    'no-warm': { type: 'boolean', default: false },
    'no-transitions': { type: 'boolean', default: false },
    'no-save': { type: 'boolean', default: false },
    'no-synced': { type: 'boolean', default: false },
    shift: { type: 'boolean', default: false },
    settle: { type: 'string', default: '400' }
  } });
  const shapes = parseShapes(values.shapes);
  const screens = values.screens.split(',').map(item => item.trim()).filter(Boolean);
  const viewports = parseViewports(values.viewports);
  const runs = Number(values.runs);
  const staticRoot = path.resolve(ROOT, values.root);
  if (!fs.existsSync(path.join(staticRoot, 'v41', 'index.html'))) throw new Error('화면 파일이 없어요. 먼저 npm run build 를 돌려 주세요: ' + values.root);
  const options = {
    warm: !values['no-warm'], transitions: !values['no-transitions'], save: !values['no-save'],
    needSynced: !values['no-synced'], settleMs: Number(values.settle)
  };

  const server = await startMeasureServer({ staticRoot });
  const report = { generatedAt: new Date().toISOString(), node: process.version, root: values.root, apiThread: 'separate', runs, shapes: [], sessions: [], cells: [] };
  const { chromium } = await import('playwright');
  let browser = null;
  let browserLeft = 0;
  try {
    for (const shape of shapes) {
      const state = validateState(buildState(shape.moments, shape.trees));
      const json = JSON.stringify(state);
      report.shapes.push({ key: shape.key, moments: shape.moments, trees: shape.trees, jsonBytes: Buffer.byteLength(json), gzipBytes: zlib.gzipSync(json, { level: 6 }).length });
      await server.addShape(shape.key, state);
    }
    // 외부 주소(영상 썸네일 등)는 이름 풀이 단계에서 막는다 — 요청마다 가로채면 그 시간이 측정에 섞인다.
    browser = await chromium.launch({ headless: true, args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
    report.browser = browser.version();
    let serial = 0;
    for (const shape of shapes) {
      for (const screen of screens) {
        // 화면 크기를 번갈아 잰다(1440 → 390 → 1440 → …).
        for (let run = 0; run < runs; run += 1) {
          for (const viewport of viewports) {
            // 저장 측정이 개정을 올리므로 표본마다 새 계정에 같은 자료를 넣는다.
            const subject = 'usr_1871_' + (serial += 1);
            await server.seed(subject, shape.key);
            if (values.shift) {
              const shift = await measureShift(browser, { base: server.base, shape, screen, viewport, subject, settleMs: options.settleMs });
              shift.run = run + 1;
              (report.shifts ||= []).push(shift);
              console.log('[1871] 자리 차이 ' + shape.key + ' ' + screen + ' ' + shift.viewport + ' #' + (run + 1) + ' — ' + (shift.error ? '실패: ' + shift.error : '겹친 카드 ' + shift.common + '개 중 바뀐 것 ' + shift.moved + '개, 최대 ' + shift.maxPosPx + 'px·' + shift.maxSizePx + 'px'));
              if (values.out) fs.writeFileSync(values.out, JSON.stringify(report, null, 1));
              continue;
            }
            const session = await measureSession(browser, {
              base: server.base, shape, screen, viewport, subject, options,
              profiler: values.profile && run === 0
            });
            session.run = run + 1;
            report.sessions.push(session);
            const cold = session.cold;
            console.log('[1871] ' + shape.key + ' ' + screen + ' ' + session.viewport + ' #' + (run + 1) + ' — '
              + (session.error ? '실패: ' + session.error : '쓸 수 있음 ' + cold.usableMs + 'ms (첫 그림 ' + cold.firstPaintMs + ', 받기 ' + cold.fetchMs + 'ms/' + (cold.fetchBytes / 1048576).toFixed(2) + 'MiB)'
              + (session.warm ? ', 다시 열기 ' + session.warm.usableMs + 'ms' : '')
              + (session.save ? ', 저장 ' + (session.save.error || session.save.saveMs + 'ms') : ''))
              + (session.pageErrors?.length ? ' 페이지 오류 ' + session.pageErrors.length : ''));
            if (values.out) fs.writeFileSync(values.out, JSON.stringify(report, null, 1));
          }
        }
      }
    }
  } finally {
    const pid = browser?.process?.()?.pid ?? null;
    try { await browser?.close(); } catch {}
    if (pid) {
      for (let i = 0; i < 30; i += 1) {
        try { process.kill(pid, 0); await sleep(100); } catch { break; }
      }
      try { process.kill(pid, 0); browserLeft = 1; } catch { browserLeft = 0; }
    }
    await server.close();
  }
  report.cells = aggregate(report.sessions);
  report.browserLeft = browserLeft;
  report.pageErrors = sum(report.sessions.map(session => session.pageErrors?.length || 0));
  if (values.out) fs.writeFileSync(values.out, JSON.stringify(report, null, 1));

  if (values.shift) {
    printShifts(report.shifts || []);
    console.log('\nPAGE_ERRORS=' + sum((report.shifts || []).map(item => item.pageErrors?.length || 0)));
    console.log('BROWSER_LEFT=' + browserLeft);
    return;
  }
  console.log('\n## 계정 모양\n');
  for (const shape of report.shapes) console.log('- ' + shape.key + ': JSON ' + (shape.jsonBytes / 1048576).toFixed(2) + 'MiB, gzip ' + (shape.gzipBytes / 1048576).toFixed(2) + 'MiB');
  printTable('첫 열기(새 기기) — 중앙값 ms', report.cells, cell => cell.cold);
  if (options.warm) printTable('다시 열기(같은 기기) — 중앙값 ms', report.cells, cell => cell.warm);
  if (options.transitions) {
    console.log('\n### 화면·트리 전환 — 첫 그림까지 중앙값 ms\n');
    console.log('| 계정 | 크기 | 전환 | 첫 그림 | 받기 | 긴 작업 합 |');
    console.log('|---|---|---|---:|---:|---:|');
    for (const cell of report.cells) for (const [name, row] of Object.entries(cell.transitions || {})) {
      if (row) console.log('| ' + [cell.shape, cell.viewport, name, row.firstPaintMs, row.fetchMs ?? '—', row.longTaskMs ?? '—'].join(' | ') + ' |');
    }
  }
  // 줄인 구간이 되돌아가면 여기 횟수가 달라진다: 문서 전체 복제(설정 읽기용 state())는 0번,
  // 화면 모델은 기록을 받은 횟수만큼(미리보기가 있으면 2번, 없으면 1번), 작업공간 요청은 1~2번이다.
  console.log('\n### 지킴 확인 — 첫 열기 한 번에 일어난 횟수(중앙값)\n');
  console.log('| 계정 | 화면 | 크기 | 작업공간 요청 | 첫 응답 | 문서 전체 복제(state) | 화면 모델 | 검증 | 연결 세기 ms | 화면 순간 변환 ms |');
  console.log('|---|---|---|---:|---|---:|---:|---:|---:|---:|');
  for (const cell of report.cells) {
    const row = cell.cold;
    if (!row) continue;
    console.log('| ' + [cell.shape, cell.screen, cell.viewport, row.fetchCount, row.firstFetchKind === 'open' ? (row.laterFetchMs === null ? '열기(전체 문서)' : '열기(미리보기)') : '전체',
      row.phases?.['state-clone']?.count ?? 0, row.phases?.model?.count ?? 0, row.phases?.guard?.count ?? 0, row.phases?.links?.ms ?? '—', row.phases?.['view-model']?.ms ?? '—'].join(' | ') + ' |');
  }
  if (options.save) {
    console.log('\n### 저장 한 번(순간 하나 고침) — 중앙값 ms\n');
    console.log('| 계정 | 크기 | 화면 반영 | 요청 | 저장(대기 900ms 제외) |');
    console.log('|---|---|---:|---:|---:|');
    for (const cell of report.cells) if (cell.save) console.log('| ' + [cell.shape, cell.viewport, cell.save.applyMs, cell.save.requestMs, cell.save.saveMs].join(' | ') + ' |');
  }
  if (values.profile) {
    for (const session of report.sessions) if (session.profile) {
      console.log('\n### CPU ' + session.shape + ' ' + session.screen + ' ' + session.viewport + ' — 합 ' + session.profile.totalMs + 'ms');
      for (const item of session.profile.files.slice(0, 18)) console.log('  ' + String(item.ms).padStart(8) + 'ms  ' + item.name);
      console.log('  -- 함수');
      for (const item of session.profile.functions.slice(0, 30)) console.log('  ' + String(item.ms).padStart(8) + 'ms  ' + item.name);
    }
  }
  console.log('\nPAGE_ERRORS=' + report.pageErrors);
  console.log('BROWSER_LEFT=' + browserLeft);
  if (values.out) console.log('[1871] 결과 파일: ' + path.basename(values.out));
}

if (!isMainThread && workerData?.role === 'lt1871-api') {
  await runApiWorker();
} else if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await main().catch(error => {
    console.error('[1871] 측정 실패:', error?.stack || error);
    process.exitCode = 1;
  });
}
