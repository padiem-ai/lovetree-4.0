#!/usr/bin/env node
/**
 * #2196 1단계 — 손님이 많아질 때 로컬 서버가 버티는지 잰다.
 *
 * 이 도구는 측정만 한다. 운영 서버·운영 DB·운영 주소는 한 번도 부르지 않고,
 * PostgreSQL·Docker·WSL도 쓰지 않는다. 서버 저장소는 메모리 짝이다.
 *
 * 잴 방법
 *   - 이 파일을 두 갈래로 돌린다. 자식 프로세스는 메모리 저장소 API 서버를 포트 0으로 띄우고,
 *     부모 프로세스는 가상 손님 N명이 실제 흐름을 반복하게 한다.
 *   - 손님 한 명의 한 바퀴: 로그인된 작업공간 읽기(GET /api/workspace) → 순간 저장(PUT) →
 *     둘러보기 공개 목록(GET /api/community/shares) → 사람 목록(GET /api/community/people, #2824) →
 *     도우미 상태(GET /api/ai-assist/status) → 방문 화면 읽기(GET /api/public/shares/<id>) →
 *     공감(PUT·DELETE /api/community/shares/<id>/reaction 토글).
 *   - 단계마다 요청별 지연(p50·p95·p99), 실패율, 서버 메모리·CPU, 이벤트 루프 지연을 표로 낸다.
 *     서버 CPU·메모리·이벤트 루프는 자식 프로세스의 것이라 부모(부하 발생기)와 섞이지 않는다.
 *
 * 쓰는 법
 *   node tools/lovetree-2196-load.mjs [--customers 10,50,200] [--seconds 20] [--warmup 4]
 *        [--owners 24] [--moments 12] [--out <파일>]
 *   짧은 시험: node tools/lovetree-2196-load.mjs --customers 2 --seconds 1 --warmup 0 --owners 4
 *
 * 한계(문서 docs/LOAD_2196.md 와 같다)
 *   - 저장소가 메모리 짝이라 운영 PostgreSQL과 디스크·연결 풀·잠금 비용이 다르다.
 *   - 이 측정은 속도 제한(rate limit)을 끄고 순수 처리 능력을 본다. 운영에는 속도 제한이 있다.
 *   - 로그인은 검사 없이 헤더 하나로 통과시킨다. 인증 저장소 비용은 이 표에 없다.
 */

import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryShareRepo } from '../server/testing/memory-share-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryTreeVisibilityRepo } from '../server/testing/memory-tree-visibility-repo.js';
import { createMemoryAccountRepo } from '../server/testing/memory-account-repo.js';
import { createShareHandler, createShareService } from '../server/share-service.js';
import { createCommunityHandler, createCommunityService } from '../server/community-service.js';
import { createAiAssistHandler } from '../server/ai-assist.js';
import { createAccountService } from '../server/account-service.js';
import { createApiHandler, createNodeHandler } from '../server/http.js';
import { handlerForPath } from '../server/route-handler.mjs';
import { ApiError } from '../server/errors.js';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const TOOL_PATH = fileURLToPath(import.meta.url);
const PRODUCT_ID = 'lovetree-load-2196';
const DAY = 24 * 60 * 60 * 1000;

const argOf = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
};
const CUSTOMERS = String(argOf('--customers', '10,50,200')).split(',').map(Number).filter(n => Number.isFinite(n) && n > 0);
const SECONDS = Number(argOf('--seconds', 20));
const WARMUP_SECONDS = Number(argOf('--warmup', 4));
const OWNERS = Number(argOf('--owners', 24));
const MOMENTS_PER_TREE = Number(argOf('--moments', 12));
const OUT_PATH = argOf('--out', null) ? path.resolve(argOf('--out', '')) : null;
// 요청 하나의 기한. 이 안에 끝나지 않으면 실패로 센다.
const REQUEST_TIMEOUT_MS = 10_000;

const KINDS = [
  { key: 'read', label: '읽기(작업공간)' },
  { key: 'save', label: '저장(순간 PUT)' },
  { key: 'discover', label: '둘러보기 목록' },
  { key: 'people', label: '사람 목록' },
  { key: 'assistStatus', label: '도우미 상태' },
  { key: 'visit', label: '방문 화면' },
  { key: 'reaction', label: '공감' }
];

// 이벤트 루프 지연은 자식이 스스로 잰다(0.25초 간격, 밀린 시간을 그대로 센다).
const lagSamples = [];
let nextBeat = Date.now() + 250;
let lagTimerStarted = false;
function startLagTimer() {
  if (lagTimerStarted) return;
  lagTimerStarted = true;
  const timer = setInterval(() => {
    const now = Date.now();
    lagSamples.push(Math.max(0, now - nextBeat));
    nextBeat = Math.max(now, nextBeat) + 250;
  }, 250);
  timer.unref?.();
}

if (process.env.LT_2196_ROLE === 'server') {
  await runChildServer();
} else {
  startLagTimer();
  await main().catch(error => {
    console.error('[2196] 측정 실패:', error?.stack || error);
    process.exitCode = 1;
  });
}

// ---------------------------------------------------------------- 자식 서버(메모리 저장소)

async function runChildServer() {
  const customerCount = Number(process.env.LT_2196_CUSTOMERS || 0);
  const ownerCount = Number(process.env.LT_2196_OWNERS || OWNERS);
  const momentCount = Number(process.env.LT_2196_MOMENTS || MOMENTS_PER_TREE);
  const { apiNode } = await buildMemoryServer({ ownerCount, momentCount });
  const customers = Array.from({ length: customerCount }, (_, i) => `usr_2196_c${String(i + 1).padStart(4, '0')}`);
  await seedCustomers(apiNode.world, customers, momentCount);
  startLagTimer();

  const server = http.createServer((req, res) => {
    const clean = decodeURIComponent((req.url || '/').split('?')[0]);
    if (clean === '/__measure2196') return respondMeasure(req, res);
    if (clean.startsWith('/api/')) return apiNode(req, res);
    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    res.end('{"error":{"code":"not_found","message":"측정 서버는 API만 연다."}}');
  });
  await listen(server, 0);
  // 포트 0 — 남는 포트를 운영체제에서 고른다. 준비되면 부모에게 알린다.
  process.stdout.write(`LOAD_2196_READY ${server.address().port}\n`);
  await new Promise(() => {});
}

async function buildMemoryServer({ ownerCount, momentCount }) {
  const nowMs = () => Date.now();
  const workspaceRepo = createMemoryWorkspaceRepo();
  const shareRepo = createMemoryShareRepo();
  const visibilityRepo = createMemoryTreeVisibilityRepo();
  const accountRepo = createMemoryAccountRepo();
  const handles = new Map();
  const handleRepo = {
    get: async ({ subjectId }) => handles.get(subjectId) || null,
    handlesFor: async ({ subjectIds }) => new Map(subjectIds.filter(id => handles.has(id)).map(id => [id, handles.get(id)]))
  };
  const admin = { roleFor: async () => null, rolesFor: async ({ subjectIds }) => new Map(subjectIds.map(id => [id, null])) };
  const communityRepo = createMemoryCommunityRepo({ now: () => new Date(nowMs()).toISOString(), roleFor: null, isPrivateTree: visibilityRepo.isPrivate });
  const shareService = createShareService({ shareRepo, workspaceRepo, visibilityRepo, communityRepo, productId: PRODUCT_ID, admin, handleRepo });
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT_ID, onCommit: ({ subjectId, changedTreeIds }) => shareService.afterSave(subjectId, changedTreeIds) });
  const accountService = createAccountService({ repo: accountRepo, productId: PRODUCT_ID, admin });
  const authenticate = async request => {
    const subjectId = String(request?.headers?.['x-load-account'] || '');
    if (!subjectId) throw new ApiError(401, 'unauthenticated', '로그인이 필요해요.');
    return { productId: PRODUCT_ID, subjectId };
  };
  const storageHandler = createApiHandler({ authenticate, service: workspace, productId: PRODUCT_ID, admin, account: accountService, handleService: handleRepo, allowedOrigins: [] });
  const shareHandler = createShareHandler({ authenticate, service: shareService, workspace, productId: PRODUCT_ID, visitProxyTrusted: () => true, proxyProofTrusted: () => true });
  const treeService = createCommunityService({
    communityRepo, shareRepo, workspaceRepo, visibilityRepo, productId: PRODUCT_ID, admin, handleRepo,
    // #2196: 속도 제한을 끄고 순수 처리 능력을 본다(공감 분당 40회 같은 계정 제한 없음).
    rateLimiter: { rate() {}, rateWindows: async () => {} },
    signupAtFor: ({ productId, subjectId }) => accountRepo.accountCreatedAt({ productId, subjectId })
  });
  const communityHandler = createCommunityHandler({ authenticate, service: treeService, productId: PRODUCT_ID });
  // 도우미 상태 읽기는 창구를 부르지 않는다. 스위치를 켠 모양만 맞춰 응답 경로를 잰다.
  const aiAssistHandler = createAiAssistHandler({
    authenticate, productId: PRODUCT_ID,
    assistUrl: 'http://127.0.0.1:9/unused', assistKey: 'load-test-placeholder',
    enabled: true, findEnabled: true, reviewEnabled: true, screenContextEnabled: true, toolExecutionEnabled: true
  });
  const handlers = {
    share: request => shareHandler(request),
    community: request => communityHandler(request),
    assist: request => aiAssistHandler(request),
    storage: request => storageHandler(request)
  };
  const requestHandler = async request => {
    const kind = handlerForPath(request.path);
    const handler = handlers[kind];
    if (!handler) return { status: 404, body: { error: { code: 'not_found', message: '측정 서버가 이 길을 열지 않았어요.' } } };
    return handler(request);
  };
  const apiNode = createNodeHandler(requestHandler);
  apiNode.world = { workspace, shareRepo, visibilityRepo, accountRepo, handles };

  // 공개 트리 주인들 — 둘러보기 목록·방문 화면·공감이 이 트리들을 대상으로 한다.
  const shares = [];
  for (let i = 0; i < ownerCount; i += 1) {
    const subjectId = `usr_2196_owner${String(i + 1).padStart(3, '0')}`;
    handles.set(subjectId, { handle: `garden-${i + 1}`, source: 'auto', changedAt: null });
    const tree = seededTree(`주인${i + 1}의 나무`, momentCount);
    await commitSeed(workspace, subjectId, tree, `seed-owner-${i + 1}`);
    const shareId = `loadshare${String(i + 1).padStart(14, '0')}`;
    shares.push(await shareRepo.create({
      productId: PRODUCT_ID, shareId, subjectId, treeId: tree.id,
      entryMomentId: tree.moments[0].id, view: 'tree', momentCount: tree.moments.length
    }));
    await visibilityRepo.set({ productId: PRODUCT_ID, subjectId, treeId: tree.id, visibility: 'public' });
  }
  communityRepo.seedShares(shares);
  return { apiNode };
}

function seededTree(title, momentCount) {
  let tree = createTree({ subject: '윤슬', title, note: '첫 순간의 글', emotion: '설렘', date: '2026-11-01' }, '2026-11-20T00:00:00.000Z');
  while (tree.moments.length < momentCount) {
    tree = addMoment(tree, { type: 'note', note: `순간의 글 ${tree.moments.length + 1}`, title: `순간 ${tree.moments.length + 1}` }, tree.moments[tree.moments.length - 1].id, '2026-11-20T00:00:00.000Z');
  }
  return tree;
}

async function commitSeed(workspace, subjectId, tree, clientKey) {
  await workspace.write({ productId: PRODUCT_ID, subjectId }, { state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey });
}

async function seedCustomers(world, customers, momentCount) {
  for (const [i, subjectId] of customers.entries()) {
    await world.accountRepo.upsertEmail({
      productId: PRODUCT_ID, subjectId,
      email: `customer${i + 1}@example.test`,
      at: new Date(Date.now() - (30 + (i % 300)) * DAY).toISOString()
    });
    await commitSeed(world.workspace, subjectId, seededTree('나의 밤 기록', momentCount), `seed-${subjectId}`);
  }
}

// 이벤트 루프 지연 표집기는 위에서 정의한다.

function respondMeasure(req, res) {
  startLagTimer();
  const cpu = process.cpuUsage();
  const mem = process.memoryUsage();
  const lags = lagSamples.splice(0, lagSamples.length);
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify({
    rssBytes: mem.rss, heapUsedBytes: mem.heapUsed,
    cpuUserMs: cpu.user, cpuSystemMs: cpu.system, at: Date.now(),
    lagSamples: lags
  }));
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    const onError = error => { server.removeListener('listening', onListening); reject(error); };
    const onListening = () => { server.removeListener('error', onError); resolve(); };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, '127.0.0.1');
  });
}

// ---------------------------------------------------------------- 부모(부하 발생기)

async function main() {
  const maxCustomers = Math.max(...CUSTOMERS);
  const child = spawn(process.execPath, [TOOL_PATH], {
    cwd: ROOT,
    env: {
      ...process.env,
      LT_2196_ROLE: 'server',
      LT_2196_CUSTOMERS: String(maxCustomers),
      LT_2196_OWNERS: String(OWNERS),
      LT_2196_MOMENTS: String(MOMENTS_PER_TREE)
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', chunk => process.stderr.write(chunk));
  let port;
  try {
    port = await waitForReady(child);
  } catch (error) {
    child.kill();
    throw error;
  }

  const accounts = Array.from({ length: maxCustomers }, (_, i) => `usr_2196_c${String(i + 1).padStart(4, '0')}`);
  const agent = new http.Agent({ keepAlive: true, maxSockets: maxCustomers, maxFreeSockets: maxCustomers });
  // 저장 키(clientKey)는 달릴 때마다 새로 붙인다 — 같은 키로 다른 내용을 보내면 서버가 409로 막는다.
  const runId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const steps = [];
  try {
    for (const customers of CUSTOMERS) {
      const step = await runStep({ port, agent, accounts: accounts.slice(0, customers), customers, runId });
      steps.push(step);
      printStep(step);
    }
  } finally {
    agent.destroy();
    if (child.exitCode === null) {
      const ended = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await Promise.race([ended, new Promise(resolve => setTimeout(resolve, 5_000))]);
    }
  }

  printSummary(steps);
  const report = {
    generatedAt: new Date().toISOString(), node: process.version, platform: `${os.platform()} ${os.arch()}`,
    owners: OWNERS, momentsPerTree: MOMENTS_PER_TREE, seconds: SECONDS, warmupSeconds: WARMUP_SECONDS,
    note: '메모리 저장소·속도 제한 끔·헤더 인증 대용. 운영 PostgreSQL 수치와 다를 수 있다.',
    steps
  };
  if (OUT_PATH) {
    fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2));
    console.log(`\n[2196] 결과 파일: ${OUT_PATH}`);
  }
}

function waitForReady(child) {
  return new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('측정 서버가 시간 안에 뜨지 않았습니다.')), 60_000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      output += chunk;
      const match = /LOAD_2196_READY (\d+)/.exec(output);
      if (match) { clearTimeout(timer); resolve(Number(match[1])); }
    });
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`측정 서버가 일찍 끝났습니다(${code}).`)); });
  });
}

async function runStep({ port, agent, accounts, customers, runId }) {
  // 1) 몸 풀기 — 기록에 넣지 않는다. 저장 키가 창마다 겹치지 않게 이름을 붙인다.
  await runWindow({ port, agent, accounts, seconds: WARMUP_SECONDS, recorder: null, runId, windowKey: `s${customers}-warmup` });
  // 2) 본 재기
  const recorder = newRecorder();
  const sampler = startSampler(port, agent);
  await runWindow({ port, agent, accounts, seconds: SECONDS, recorder, runId, windowKey: `s${customers}-measure` });
  const server = await sampler.stop();
  return { customers, ...summarize(recorder), server };
}

async function runWindow({ port, agent, accounts, seconds, recorder, runId, windowKey = 'w' }) {
  const stopAt = Date.now() + seconds * 1000;
  const loops = accounts.map((account, i) => customerLoop({ port, agent, account, index: i, stopAt, recorder, runId, windowKey }));
  // 시간이 다 되면 새 바퀴를 멈추고, 끝난 요청만 최대 5초 더 기다린다.
  await Promise.race([Promise.all(loops), new Promise(resolve => setTimeout(resolve, seconds * 1000 + 5_000))]);
}

function newRecorder() {
  const recorder = { counts: {}, fails: {}, samples: {} };
  for (const kind of KINDS) { recorder.counts[kind.key] = 0; recorder.fails[kind.key] = 0; recorder.samples[kind.key] = []; }
  return recorder;
}

async function customerLoop({ port, agent, account, index, stopAt, recorder, runId, windowKey }) {
  let seq = 0;
  let revision = 0;
  let knownShareIds = [];
  const reacted = new Set();
  while (Date.now() < stopAt) {
    seq += 1;
    // 1) 로그인된 작업공간 읽기
    const read = await sendRequest({ port, agent, method: 'GET', path: '/api/workspace?features=bound-writes,delta-writes', account });
    record(recorder, 'read', read);
    let state = null;
    if (read.status === 200 && read.json?.state) { revision = read.json.revision ?? revision; state = read.json.state; }
    // 2) 순간 저장(PUT) — 마지막 순간의 글을 조금 바꿔 전체 문서를 다시 보낸다.
    if (state?.trees?.[0]?.moments?.length) {
      const moments = state.trees[0].moments;
      moments[moments.length - 1].note = `바뀐 글 ${seq}`;
      const save = await sendRequest({
        port, agent, method: 'PUT', path: '/api/workspace', account,
        body: JSON.stringify({ expectedSubject: account, expectedRevision: revision, clientKey: `load-${runId}-${windowKey}-${index}-${seq}`, state })
      });
      record(recorder, 'save', save);
      if (save.status === 200) revision = save.json?.revision ?? revision + 1;
    }
    // 3) 둘러보기 공개 목록
    const discover = await sendRequest({ port, agent, method: 'GET', path: '/api/community/shares?limit=12', account });
    record(recorder, 'discover', discover);
    if (discover.json?.items?.length) knownShareIds = discover.json.items.map(item => item.shareId);
    // 3-1) 사람 목록(#2824) — 같은 손님이 같은 차례에 읽어 트리 목록과 지연을 나란히 견준다.
    const people = await sendRequest({ port, agent, method: 'GET', path: '/api/community/people?limit=12', account });
    record(recorder, 'people', people);
    // 3-2) 도우미 상태 — 화면이 처음 열 때 읽는 가벼운 상태 경로.
    const assist = await sendRequest({ port, agent, method: 'GET', path: '/api/ai-assist/status', account });
    record(recorder, 'assistStatus', assist);
    const shareId = knownShareIds.length ? knownShareIds[seq % knownShareIds.length] : null;
    if (shareId) {
      // 4) 방문 화면 읽기
      const visit = await sendRequest({ port, agent, method: 'GET', path: `/api/public/shares/${shareId}`, account });
      record(recorder, 'visit', visit);
      // 5) 공감 — 공감하지 않았으면 붙이고, 붙였으면 다시 뺀다(상태가 무한히 자라지 않게).
      const on = !reacted.has(shareId);
      const reaction = await sendRequest({
        port, agent, method: on ? 'PUT' : 'DELETE',
        path: `/api/community/shares/${shareId}/reaction${on ? '' : '?kind=heart'}`,
        account, ...(on ? { body: JSON.stringify({ kind: 'heart' }) } : {})
      });
      record(recorder, 'reaction', reaction);
      if (on) reacted.add(shareId); else reacted.delete(shareId);
    }
  }
}

function record(recorder, kind, response) {
  if (!recorder) return;
  if (process.env.LT_2196_DEBUG && response.ok === false && recorder.fails[kind] < 3) {
    console.error(`[2196-debug] ${kind} 실패 status=${response.status} ms=${round(response.ms, 1)} json=${JSON.stringify(response.json).slice(0, 200)}`);
  }
  recorder.counts[kind] += 1;
  if (response.ok === false) recorder.fails[kind] += 1;
  recorder.samples[kind].push(response.ms);
}

function sendRequest({ port, agent, method, path, account, body }) {
  return new Promise(resolve => {
    const started = process.hrtime.bigint();
    const done = (status, json, text) => resolve({
      status,
      ms: Number(process.hrtime.bigint() - started) / 1e6,
      ok: status >= 200 && status < 400,
      json: json ?? null,
      bytes: text ? Buffer.byteLength(text) : 0
    });
    const req = http.request({
      host: '127.0.0.1', port, method, path, agent,
      headers: {
        'x-load-account': account,
        accept: 'application/json',
        ...(body ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(body) } : {})
      },
      timeout: REQUEST_TIMEOUT_MS
    }, res => {
      let text = '';
      res.setEncoding('utf8');
      res.on('data', chunk => { text += chunk; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(text); } catch { /* 모양이 다른 응답은 실패로 센다 */ }
        done(res.statusCode, json, text);
      });
    });
    req.on('timeout', () => { req.destroy(new Error('timeout')); });
    req.on('error', () => done(0, null, ''));
    if (body) req.write(body);
    req.end();
  });
}

// ---------------------------------------------------------------- 서버 상태 표집

function startSampler(port, agent) {
  const rows = [];
  let previous = null;
  let stopped = false;
  async function tick() {
    while (!stopped) {
      const row = await sendRequest({ port, agent, method: 'GET', path: '/__measure2196', account: 'usr_2196_sampler' });
      if (row.status === 200 && row.json) {
        const now = row.json;
        const delta = previous
          ? { wallMs: Math.max(1, now.at - previous.at), cpuMs: (now.cpuUserMs - previous.cpuUserMs) + (now.cpuSystemMs - previous.cpuSystemMs) }
          : null;
        rows.push({
          rssBytes: now.rssBytes, heapUsedBytes: now.heapUsedBytes,
          lagSamples: now.lagSamples || [],
          cores: delta ? delta.cpuMs / 1000 / delta.wallMs : null
        });
        previous = now;
      }
      await new Promise(resolve => setTimeout(resolve, 500));
    }
  }
  void tick();
  return {
    async stop() {
      stopped = true;
      await new Promise(resolve => setTimeout(resolve, 50));
      const lags = rows.flatMap(row => row.lagSamples);
      const rss = rows.map(row => row.rssBytes).filter(Number.isFinite);
      const heap = rows.map(row => row.heapUsedBytes).filter(Number.isFinite);
      const cores = rows.map(row => row.cores).filter(value => value !== null);
      return {
        samples: rows.length,
        rssAvgBytes: avg(rss), rssMaxBytes: rss.length ? Math.max(...rss) : null,
        heapAvgBytes: avg(heap),
        coresAvg: round(avg(cores), 3),
        lagP50Ms: percentile(lags, 50), lagP95Ms: percentile(lags, 95), lagMaxMs: lags.length ? Math.max(...lags) : null
      };
    }
  };
}

// ---------------------------------------------------------------- 요약·출력

function summarize(recorder) {
  const kinds = {};
  let total = 0, fails = 0;
  for (const kind of KINDS) {
    const samples = recorder.samples[kind.key];
    total += recorder.counts[kind.key];
    fails += recorder.fails[kind.key];
    kinds[kind.key] = {
      count: recorder.counts[kind.key],
      failCount: recorder.fails[kind.key],
      p50Ms: percentile(samples, 50), p95Ms: percentile(samples, 95), p99Ms: percentile(samples, 99)
    };
  }
  return { kinds, totalRequests: total, failCount: fails };
}

function printStep(step) {
  console.log(`\n## 손님 ${step.customers}명 — 요청 ${step.totalRequests}건, 실패 ${step.failCount}건`);
  console.log('| 요청 | 건수 | 실패율 | p50 | p95 | p99 |');
  console.log('|---|---:|---:|---:|---:|---:|');
  for (const kind of KINDS) {
    const row = step.kinds[kind.key];
    const failRate = row.count ? `${round(row.failCount / row.count * 100, 2)}%` : '—';
    console.log(`| ${kind.label} | ${row.count} | ${failRate} | ${fmtMs(row.p50Ms)} | ${fmtMs(row.p95Ms)} | ${fmtMs(row.p99Ms)} |`);
  }
  const server = step.server;
  console.log(`\n서버: RSS 평균 ${mb(server.rssAvgBytes)}(최대 ${mb(server.rssMaxBytes)}), 힙 ${mb(server.heapAvgBytes)}, CPU ${server.coresAvg}코어, 이벤트 루프 지연 p50 ${fmtMs(server.lagP50Ms)} · p95 ${fmtMs(server.lagP95Ms)} · 최대 ${fmtMs(server.lagMaxMs)}`);
}

function printSummary(steps) {
  const first = steps[0], last = steps[steps.length - 1];
  if (!first || !last || steps.length < 2) return;
  // 손님을 가장 많이 넣은 단계에서 p95가 가장 큰 요청이 먼저 막히는 자리다.
  let worstKey = null, worstP95 = 0;
  for (const kind of KINDS) {
    const p95 = last.kinds[kind.key].p95Ms;
    if (p95 !== null && p95 > worstP95) { worstP95 = p95; worstKey = kind.key; }
  }
  if (worstKey) {
    const label = KINDS.find(kind => kind.key === worstKey).label;
    const before = first.kinds[worstKey].p95Ms;
    const ratio = before ? round(worstP95 / before, 1) : null;
    console.log(`\n가장 먼저 막히는 요청: ${label} — 손님 ${first.customers}명 p95 ${fmtMs(before)}에서 ${last.customers}명 ${fmtMs(worstP95)}${ratio ? `(${ratio}배)` : ''}`);
  }
}

function percentile(samples, p) {
  if (!samples.length) return null;
  const sorted = [...samples].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p / 100 * sorted.length) - 1));
  return round(sorted[index], 1);
}

function avg(values) { return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null; }
function round(value, digits = 1) { return value === null || !Number.isFinite(value) ? null : Math.round(value * 10 ** digits) / 10 ** digits; }
function fmtMs(value) { return value === null ? '—' : `${value}ms`; }
function mb(bytes) { return bytes === null ? '—' : bytes >= 1024 * 1024 ? `${round(bytes / 1024 / 1024, 1)}MiB` : `${round(bytes / 1024, 1)}KiB`; }
