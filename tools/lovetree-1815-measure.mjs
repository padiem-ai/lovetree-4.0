#!/usr/bin/env node
/**
 * #1815 1단계 — 순간 수 상한과 저장·조회·공개·화면 비용을 잰다.
 *
 * 이 파일은 측정만 한다. 제품 코드·운영 DB·운영 주소를 건드리지 않는다.
 *
 * 재는 것
 *   1) 작업공간 JSON 바이트(gzip 전후), 서버 도메인 검사 시간
 *   2) 저장(PUT: 문서 전체 / PATCH: 바뀐 트리 하나)과 읽기(GET) 시간·크기
 *   3) 공개 투영 크기·시간, 무대 색인 비용
 *   4) 화면(트리·책·지도·보드) 첫 그리기 시간과 힙(헤드리스 1440×900)
 *
 * 시험용 저장소는 메모리 저장소다. 로컬 PostgreSQL이 없는 곳에서도 돌도록
 * PostgreSQL 수치는 싣지 않고 "미측정"으로 보고한다.
 *
 * 기본 실행은 제품 경로와 순간 상한을 올린 가정 경로를 함께 잰다.
 * --product-only는 현재 상한으로 저장·읽기·화면을 재며, 시험 자료는 결과 파일 옆에 남긴다.
 *
 * 사용
 *   LT_TEST_PORT=8137 node tools/lovetree-1815-measure.mjs [--product-only] [--no-screens] [--out <파일>]
 *   #1870: LT_TEST_PORT=8137 node tools/lovetree-1815-measure.mjs --worst-case --no-screens
 *     → 글자 칸을 길게 채우고 연결 20개와 꼬리표 20개를 넣은 시험 자료를 잰다.
 *       기본 조합은 300×50 이고 작업공간 한도(WORKSPACE_MAX_BODY_BYTES)와 견준다.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { stat } from 'node:fs/promises';

import { validateState as validateStateReal, MAX_MOMENTS, MAX_TREES, MAX_LINKS } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createApiHandler, createNodeHandler, DEFAULT_MAX_BODY_BYTES, WORKSPACE_MAX_BODY_BYTES } from '../server/http.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { projectSharedTreeFromScan } from '../server/share-service.js';
import { stageKeyForMoment } from '../src/stage-key.js';
import {
  DEFAULT_RESPONSE_LIMIT_BYTES, PUBLIC_TREE_RESPONSE_LIMIT_BYTES, WORKSPACE_RESPONSE_LIMIT_BYTES
} from '../server/response-limits.js';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const TOOL_PATH = fileURLToPath(import.meta.url);
const PORT = Number(process.env.LT_TEST_PORT || 8137);
const PRODUCT_ID = 'lovetree-measure-1815';
const ACCOUNT_SCREEN = 'usr_1815_screen';
const RAISED_BODY_BYTES = 512 * 1024 * 1024;
const MOMENT_COUNTS_ENV = process.env.LT_1815_MOMENTS;
// #1871: "300x1,300x50,1000x10,2000x1"처럼 순간×트리 조합을 하나씩 지정한다(곱집합이 아니다).
const COMBOS_ENV = process.env.LT_1815_COMBOS;
const TREE_COUNTS_ENV = process.env.LT_1815_TREES;
const ALL_SCREENS = [
  { file: 'track61-tree.html', name: 'tree', label: '트리', ready: '!!document.querySelector(\'#cards [data-kind="moment"]\')' },
  { file: 'track59-sketchbook.html', name: 'book', label: '책', ready: '!!window.__BOOK_USABILITY__' },
  { file: 'track58-pinboard.html', name: 'board', label: '보드', ready: '!!document.querySelector(\'#cardLayer .card\')' },
  { file: 'track56-network.html', name: 'network', label: '지도', ready: '!!(window.__lt && typeof window.__lt.dots === "function" && window.__lt.dots().length > 0)' }
];

// #1871: LT_1815_SCREENS=tree,board 처럼 재볼 화면만 고를 수 있다(기본은 넷 모두).
const SCREEN_FILTER = (process.env.LT_1815_SCREENS || '').split(',').map(name => name.trim()).filter(Boolean);
const SCREENS = SCREEN_FILTER.length ? ALL_SCREENS.filter(screen => SCREEN_FILTER.includes(screen.name)) : ALL_SCREENS;
const args = new Set(process.argv.slice(2));
const NO_SCREENS = args.has('--no-screens');
const PRODUCT_ONLY = args.has('--product-only');
// #1871: 화면만 빠르게 다시 잴 때(서버 저장·읽기 측정을 건너뛴다).
const SCREENS_ONLY = args.has('--screens-only');
const outArg = process.argv.indexOf('--out');
const WORST_CASE = args.has('--worst-case');
// #1870의 바이트 상한 측정과 비교하기 위해 기본 조합을 트리 50 × 순간 300으로 둔다.
const MOMENT_COUNTS = (MOMENT_COUNTS_ENV || (WORST_CASE ? '300' : '300,600,1000,2000')).split(',').map(Number);
const TREE_COUNTS = (TREE_COUNTS_ENV || (WORST_CASE ? '50' : '1,10,50')).split(',').map(Number);
const COMBO_PAIRS = COMBOS_ENV
  ? COMBOS_ENV.split(',').map(pair => pair.trim().split(/x|×/).map(Number)).filter(pair => pair.length === 2 && pair.every(Number.isFinite))
  : MOMENT_COUNTS.flatMap(moments => TREE_COUNTS.map(trees => [moments, trees]));
const OUT_PATH = outArg > 0 && process.argv[outArg + 1]
  ? path.resolve(process.argv[outArg + 1])
  : path.join(os.tmpdir(), 'lovetree-1815-measure.json');

const cleanupFiles = [];
process.on('exit', () => {
  for (const file of cleanupFiles) { try { fs.rmSync(file, { recursive: true, force: true }); } catch {} }
});

if (process.env.LT_MEASURE_1815_ROLE === 'server') {
  await runChildServer();
} else {
  await main().catch(error => {
    console.error('[1815] 측정 실패:', error?.stack || error);
    process.exitCode = 1;
  });
}

// ---------------------------------------------------------------- 자식 서버

async function runChildServer() {
  const port = Number(process.env.LT_TEST_PORT || 8137);
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: PRODUCT_ID });
  const authenticate = async request => ({
    productId: PRODUCT_ID,
    subjectId: String(request?.headers?.['x-measure-account'] || 'usr_1815_default')
  });
  const normal = createNodeHandler(createApiHandler({ authenticate, service, productId: PRODUCT_ID }));
  const raised = createNodeHandler(
    createApiHandler({ authenticate, service, productId: PRODUCT_ID, maxBodyBytes: RAISED_BODY_BYTES }),
    { maxBodyBytes: RAISED_BODY_BYTES }
  );
  const server = createServer((request, response) => {
    const handler = request.headers['x-measure-raised'] === '1' ? raised : normal;
    handler(request, response).catch(() => { try { response.destroy(); } catch {} });
  });
  await listen(server, port);
  process.stdout.write(`MEASURE_1815_READY ${port}\n`);
  await new Promise(() => {});
}

// ---------------------------------------------------------------- 본체

async function main() {
  const tempRoot = PRODUCT_ONLY ? path.dirname(OUT_PATH) : os.tmpdir();
  const tempDir = fs.mkdtempSync(path.join(tempRoot, 'lt1815-'));
  if (!PRODUCT_ONLY) cleanupFiles.push(tempDir);
  const lifted = PRODUCT_ONLY ? null : await prepareLiftedDomain(tempDir);
  const patchedDomain = lifted?.domain;
  const report = {
    generatedAt: new Date().toISOString(),
    node: process.version,
    port: PORT,
    mode: PRODUCT_ONLY ? 'product' : 'comparison',
    limits: {
      maxMoments: MAX_MOMENTS,
      maxTrees: MAX_TREES,
      maxLinks: MAX_LINKS,
      bodyBytes: DEFAULT_MAX_BODY_BYTES,
      workspaceBodyBytes: WORKSPACE_MAX_BODY_BYTES,
      worstCase: WORST_CASE,
      proxyResponseBytes: DEFAULT_RESPONSE_LIMIT_BYTES,
      publicTreeResponseBytes: PUBLIC_TREE_RESPONSE_LIMIT_BYTES,
      workspaceGetResponseBytes: WORKSPACE_RESPONSE_LIMIT_BYTES
    },
    combos: [],
    screens: [],
    screenError: null
  };

  const stateDir = path.join(tempDir, 'states');
  fs.mkdirSync(stateDir, { recursive: true });

  if (SCREENS_ONLY) {
    for (const [moments, trees] of COMBO_PAIRS) {
      report.combos.push(await measureCombo({ moments, trees, patchedDomain, stateDir }));
    }
    report.screens = await measureScreens(report.combos, stateDir).catch(error => { report.screenError = error?.message || String(error); return []; });
    fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2));
    printScreens(report);
    console.log(`\n[1815] 결과 파일: ${OUT_PATH}`);
    return;
  }

  // 1) 제품 경로와 순수 계산
  const realServer = createServerWithService();
  await listen(realServer, PORT);
  try {
    for (const [moments, trees] of COMBO_PAIRS) {
      const combo = await measureCombo({ moments, trees, patchedDomain, stateDir });
      combo.real = await measureRealPath(combo, stateDir);
      report.combos.push(combo);
      const patch = PRODUCT_ONLY ? combo.real.storedPatch : combo.real.patch;
      console.log(`[1815] 제품 경로 ${moments}×${trees} — JSON ${mb(combo.jsonBytes)}, PUT ${combo.real.put.status}, PATCH ${patch?.status ?? '없음'}`);
    }
  } finally {
    await closeServer(realServer);
  }

  // 2) 상한을 올린 가정 경로(메모리 저장소)
  if (lifted) {
    const child = await startChildServer(lifted.loaderPath, lifted.patchedServerDomain);
    try {
      for (const combo of report.combos) {
        await measureLiftedPath(combo, stateDir);
        console.log(`[1815] 가정 경로 ${combo.moments}×${combo.trees} — GET ${combo.lifted.get ? mb(combo.lifted.get.bytes) + '/' + combo.lifted.get.ms + 'ms' : '없음'}`);
      }
    } finally {
      await stopChild(child);
    }
  }

  // 3) 화면
  if (!NO_SCREENS) {
    try {
      report.screens = await measureScreens(report.combos, stateDir);
    } catch (error) {
      report.screenError = error?.message || String(error);
      console.error('[1815] 화면 측정 실패:', report.screenError);
    }
  }

  fs.writeFileSync(OUT_PATH, JSON.stringify(report, null, 2));
  printSummary(report);
  console.log(`\n[1815] 결과 파일: ${OUT_PATH}`);
}

async function prepareLiftedDomain(tempDir) {
  const patchedServerDomain = path.join(ROOT, 'src', `domain.measure-1815.${process.pid}.tmp.mjs`);
  const loaderPath = path.join(tempDir, 'domain-loader.mjs');
  cleanupFiles.push(patchedServerDomain, loaderPath);

  const source = fs.readFileSync(path.join(ROOT, 'src', 'domain.js'), 'utf8');
  fs.writeFileSync(patchedServerDomain, liftMomentLimit(source, '서버 도메인'));
  fs.writeFileSync(loaderPath, [
    "import { pathToFileURL } from 'node:url';",
    "const patched = pathToFileURL(process.env.LT_MEASURE_1815_PATCHED_DOMAIN).href;",
    'export async function resolve(specifier, context, next) {',
    '  const result = await next(specifier, context);',
    '  try { if (new URL(result.url).pathname.endsWith("/src/domain.js")) return { ...result, url: patched, shortCircuit: true }; } catch {}',
    '  return result;',
    '}'
  ].join('\n'));

  const domain = await import(pathToFileURL(patchedServerDomain).href + '?t=' + Date.now());
  return { domain, loaderPath, patchedServerDomain };
}

function liftMomentLimit(source, label) {
  const declaration = /^export const MAX_MOMENTS = (?:DEFAULT_TREE_MOMENT_LIMIT|[0-9_]+);$/m;
  if (!declaration.test(source)) throw new Error(`${label}의 MAX_MOMENTS 선언을 찾지 못했습니다.`);
  return source.replace(declaration, 'export const MAX_MOMENTS = 1000000;');
}

function createServerWithService() {
  const repo = createMemoryWorkspaceRepo();
  const service = createWorkspaceService({ repo, productId: PRODUCT_ID });
  const authenticate = async request => ({
    productId: PRODUCT_ID,
    subjectId: String(request?.headers?.['x-measure-account'] || 'usr_1815_default')
  });
  const handler = createNodeHandler(createApiHandler({ authenticate, service, productId: PRODUCT_ID }));
  return createServer((request, response) => {
    handler(request, response).catch(() => { try { response.destroy(); } catch {} });
  });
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

function closeServer(server) {
  return new Promise(resolve => { try { server.close(() => resolve()); } catch { resolve(); } });
}

async function startChildServer(loaderPath, patchedServerDomain) {
  const child = spawn(process.execPath, ['--experimental-loader', pathToFileURL(loaderPath).href, TOOL_PATH], {
    cwd: ROOT,
    env: {
      ...process.env,
      LT_MEASURE_1815_ROLE: 'server',
      LT_MEASURE_1815_PATCHED_DOMAIN: patchedServerDomain,
      LT_TEST_PORT: String(PORT)
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  await new Promise((resolve, reject) => {
    let output = '';
    const timer = setTimeout(() => reject(new Error('측정용 서버가 시간 안에 뜨지 않았습니다.')), 60_000);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      output += chunk;
      if (output.includes('MEASURE_1815_READY')) { clearTimeout(timer); resolve(); }
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', chunk => { if (process.env.LT_MEASURE_1815_DEBUG) process.stderr.write(chunk); });
    child.once('exit', code => { clearTimeout(timer); reject(new Error(`측정용 서버가 일찍 끝났습니다(${code}).`)); });
  });
  return child;
}

async function stopChild(child) {
  if (!child || child.exitCode !== null) return;
  const ended = new Promise(resolve => child.once('exit', resolve));
  child.kill();
  await Promise.race([ended, new Promise(resolve => setTimeout(resolve, 5_000))]);
}

// ---------------------------------------------------------------- 조합 재기

function comboKey(moments, trees) { return `m${moments}-t${trees}`; }
function statePath(stateDir, moments, trees) { return path.join(stateDir, comboKey(moments, trees) + '.json'); }

// #1870: 허용 범위 안 계정의 최악 모양 — 모든 글자 칸을 상한까지 채우고, 순간마다 연결 20·꼬리표 20(서로 다른 값).
// 기본 모양(위 buildRawState)은 실제 화면이 만드는 보통 기록이다. 이 모양은 '지금 규칙으로 저장할 수 있는 가장 큰 기록'을 잰다.
function buildWorstCaseState(moments, trees) {
  const ko = n => '가'.repeat(n);
  const day = i => new Date(Date.UTC(2026, 0, 1) + (i % 364) * 86_400_000).toISOString().slice(0, 10);
  const treeList = [];
  let counter = 0;
  for (let t = 0; t < trees; t += 1) {
    const ids = Array.from({ length: moments }, () => `m${String(counter++).padStart(8, '0')}-aaaa-bbbb-cccc-dddddddddddd`);
    const list = ids.map((id, i) => {
      const moment = {
        id,
        parentId: i === 0 ? null : ids[i - 1],
        relation: i === 0 ? '' : ko(100),
        title: ko(80),
        note: ko(500),
        emotion: ko(12),
        date: day(i),
        url: '',
        createdAt: `${day(i)}T00:00:00.000Z`,
        keywords: Array.from({ length: 20 }, (_, k) => ko(22) + String(k).padStart(2, '0')),
        links: Array.from({ length: 20 }, (_, k) => ids[(i + 1 + k) % moments]),
        // 보드에서 카드를 옮기면 남는 자리·기울기·핀/종이 모양·색도 앱에서 만들 수 있는 값이다.
        x: (i % 10) * 300, y: Math.floor(i / 10) * 424, rot: (i % 7) - 3,
        pinStyle: 'pin', cardStyle: 'paper', color: 'rose'
      };
      if (i % 3 === 0) {
        moment.url = `https://www.youtube.com/watch?v=${String(counter).padStart(22, 'v')}`;
        moment.mediaMetadata = {
          title: ko(240), channel: ko(160), source: 'www.youtube.com',
          thumbnail: `https://i.ytimg.com/vi/${String(counter).padStart(11, 'x')}/hqdefault.jpg`,
          vertical: false, width: 1280, height: 720
        };
        moment.startSeconds = 30; moment.endSeconds = 90;
      }
      return moment;
    });
    treeList.push({
      id: `tree-${t}`, subject: ko(60), title: ko(80), openView: 'tree',
      coverMomentId: ids[0], coverDesign: '', inbox: false,
      createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z',
      moments: list,
      paths: Array.from({ length: 5 }, (_, p) => ({
        id: `p${p}`, title: ko(100), reflection: ko(500), momentIds: ids.slice(),
        createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-12-01T00:00:00.000Z'
      }))
    });
  }
  return { version: 1, trees: treeList, prefs: { theme: 'garden' } };
}

function buildRawState(moments, trees) {
  if (WORST_CASE) return buildWorstCaseState(moments, trees);
  const treeList = [];
  for (let t = 0; t < trees; t += 1) {
    const list = [];
    for (let i = 0; i < moments; i += 1) {
      const id = `m${t}_${i}`;
      const url = i % 3 === 0 ? `https://www.youtube.com/watch?v=${videoIdFor(t, i)}` : '';
      const moment = {
        id,
        parentId: i === 0 ? null : `m${t}_${i - 1}`,
        relation: i === 0 ? '' : '이어서 보고 싶어서',
        title: `무대 뒤에서 들은 노래 ${i + 1}`,
        note: i % 5 === 0
          ? '오래 기억하고 싶은 마음이 남아서 몇 번이고 다시 들었다. 그날의 공기가 아직도 생각난다.'
          : '오래 기억하고 싶은 마음이 남아서 다시 들었다.',
        emotion: ['설렘', '위로', '벅참', '그리움', '고마움', '즐거움'][i % 6],
        date: dateAt(i),
        url,
        links: i % 10 === 9 ? [`m${t}_${i - 1}`] : [],
        createdAt: `${dateAt(i)}T00:00:00.000Z`
      };
      if (url) {
        moment.mediaMetadata = {
          title: `라이브 무대 영상 ${i + 1}`,
          channel: '무대 채널',
          thumbnail: `https://i.ytimg.com/vi/${videoIdFor(t, i)}/hqdefault.jpg`,
          vertical: false,
          width: 1280,
          height: 720
        };
        if (i % 6 === 0) { moment.startSeconds = 30; moment.endSeconds = 90; }
      }
      if (i % 5 === 0) {
        moment.x = (i % 10) * 300;
        moment.y = Math.floor(i / 10) * 424;
        moment.rot = (i % 7) - 3;
        moment.pinStyle = 'pin';
        moment.cardStyle = 'paper';
        moment.color = 'rose';
        moment.keywords = ['라이브', '무대', '기억'];
      }
      list.push(moment);
    }
    treeList.push({
      id: `t${t}`,
      subject: `측정 대상 ${t + 1}`,
      title: `측정 트리 ${t + 1}`,
      openView: 'tree',
      coverMomentId: '',
      coverDesign: '',
      inbox: false,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      moments: list
    });
  }
  return { version: 1, trees: treeList, prefs: { theme: 'garden' } };
}

function dateAt(i) {
  return new Date(Date.UTC(2026, 0, 1) + (i % 364) * 86_400_000).toISOString().slice(0, 10);
}

function videoIdFor(t, i) {
  return `vid${String(t).padStart(2, '0')}${String(i).padStart(6, '0')}`;
}

async function measureCombo({ moments, trees, patchedDomain, stateDir }) {
  const key = comboKey(moments, trees);
  const raw = buildRawState(moments, trees);

  const realValidateStarted = process.hrtime.bigint();
  let realValidate = { ok: false, error: null, ms: 0 };
  let state;
  try {
    state = validateStateReal(raw);
    realValidate = { ok: true, error: null, ms: msSince(realValidateStarted) };
  } catch (error) {
    if (PRODUCT_ONLY) throw error;
    realValidate = { ok: false, error: String(error?.message || error), ms: msSince(realValidateStarted) };
  }

  const liftedStarted = process.hrtime.bigint();
  if (patchedDomain) state = patchedDomain.validateState(raw);
  const liftedValidateMs = patchedDomain ? msSince(liftedStarted) : null;

  const json = JSON.stringify(state);
  const jsonBytes = Buffer.byteLength(json, 'utf8');
  const gzipBytes = zlib.gzipSync(Buffer.from(json, 'utf8'), { level: 6 }).length;

  const scan = { state, quarantined: [], originals: new Map() };
  const projectStarted = process.hrtime.bigint();
  const projected = projectSharedTreeFromScan(scan, state.trees[0].id);
  const projectMs = msSince(projectStarted);
  const publicTreeJson = JSON.stringify(projected.tree);
  const publicTreeBytes = Buffer.byteLength(publicTreeJson, 'utf8');
  const publicEnvelopeBytes = Buffer.byteLength(JSON.stringify({
    visit: { shareId: 'x'.repeat(24), treeId: projected.tree.id, view: 'book' },
    tree: projected.tree,
    shelf: []
  }), 'utf8');

  const stageStarted = process.hrtime.bigint();
  let indexed = 0;
  for (const moment of state.trees[0].moments) if (stageKeyForMoment(moment)) indexed += 1;
  const stageMs = msSince(stageStarted);

  const patchTreeJson = JSON.stringify(state.trees[0]);
  const patchBodyBytes = Buffer.byteLength(patchTreeJson, 'utf8');
  fs.writeFileSync(statePath(stateDir, moments, trees), json);

  return {
    moments,
    trees,
    totalMoments: moments * trees,
    jsonBytes,
    gzipBytes,
    gzipRatio: round(gzipBytes / jsonBytes, 3),
    realValidate,
    liftedValidateMs,
    public: { treeBytes: publicTreeBytes, envelopeBytes: publicEnvelopeBytes, projectMs },
    stage: { indexed, ms: stageMs },
    putBodyBytes: jsonBytes,
    patchBodyBytes,
    flags: {
      // #1870: 작업공간 경로는 작업공간 한도(WORKSPACE_MAX_BODY_BYTES), 그 밖의 API는 기본 한도와 견준다.
      putOverBodyLimit: jsonBytes + 220 > WORKSPACE_MAX_BODY_BYTES,
      patchOverBodyLimit: patchBodyBytes + 220 > WORKSPACE_MAX_BODY_BYTES,
      readOverWorkspaceLimit: jsonBytes + 220 > WORKSPACE_RESPONSE_LIMIT_BYTES,
      publicOverProxyLimit: publicTreeBytes + 220 > PUBLIC_TREE_RESPONSE_LIMIT_BYTES
    },
    real: null,
    lifted: null
  };
}

async function measureRealPath(combo, stateDir) {
  const { moments, trees } = combo;
  const base = `http://127.0.0.1:${PORT}`;
  const json = fs.readFileSync(statePath(stateDir, moments, trees), 'utf8');

  const putAccount = `usr_1815_put_m${moments}_t${trees}`;
  const putBody = wrapPut(putAccount, `measure-put-m${moments}-t${trees}`, json);
  const put = await sendJson(`${base}/api/workspace`, 'PUT', putBody, putAccount);
  let get = null;
  if (put.status === 200) {
    get = await sendJson(`${base}/api/workspace?features=bound-writes,delta-writes`, 'GET', null, putAccount);
  }

  if (PRODUCT_ONLY) {
    const stored = get?.status === 200
      ? await measureStoredRequests(base, putAccount, JSON.parse(json).trees[0], `measure-product-m${moments}-t${trees}`)
      : {};
    return { put, get, putBodyBytes: Buffer.byteLength(putBody, 'utf8'), ...stored };
  }

  const patchAccount = `usr_1815_patch_m${moments}_t${trees}`;
  const treeJson = oneTreeJson(json);
  const patchBody = `{"expectedSubject":${JSON.stringify(patchAccount)},"expectedRevision":0,`
    + `"clientKey":${JSON.stringify(`measure-patch-m${moments}-t${trees}`)},"trees":{"upsert":[${treeJson}],"remove":[]}}`;
  const patch = await sendJson(`${base}/api/workspace`, 'PATCH', patchBody, patchAccount);

  return { put, patch, get };
}

async function measureLiftedPath(combo, stateDir) {
  const { moments, trees } = combo;
  const base = `http://127.0.0.1:${PORT}`;
  const jsonPath = statePath(stateDir, moments, trees);
  const json = fs.readFileSync(jsonPath, 'utf8');

  const putAccount = `usr_1815_liftput_m${moments}_t${trees}`;
  const putBody = wrapPut(putAccount, `measure-liftput-m${moments}-t${trees}`, json);
  const defaultPut = await sendJson(`${base}/api/workspace`, 'PUT', putBody, putAccount);
  let raisedPut = null;
  if (defaultPut.status === 413) {
    raisedPut = await sendJson(`${base}/api/workspace`, 'PUT', putBody, putAccount, { 'x-measure-raised': '1' });
  }
  const saved = defaultPut.status === 200 || raisedPut?.status === 200;
  const get = saved
    ? await sendJson(`${base}/api/workspace?features=bound-writes,delta-writes`, 'GET', null, putAccount)
    : null;

  const patchAccount = `usr_1815_liftpatch_m${moments}_t${trees}`;
  const state = JSON.parse(json);
  const treeJson = JSON.stringify(state.trees[0]);
  const patchBody = `{"expectedSubject":${JSON.stringify(patchAccount)},"expectedRevision":0,`
    + `"clientKey":${JSON.stringify(`measure-liftpatch-m${moments}-t${trees}`)},"trees":{"upsert":[${treeJson}],"remove":[]}}`;
  const patch = await sendJson(`${base}/api/workspace`, 'PATCH', patchBody, patchAccount, { 'x-measure-raised': '1' });

  const stored = saved
    ? await measureStoredRequests(base, putAccount, state.trees[0], `measure-storedpatch-m${moments}-t${trees}`)
    : { storedPatch: null, summary: null, treeRead: null };

  combo.putBodyBytes = Buffer.byteLength(putBody, 'utf8');
  combo.patchBodyBytes = Buffer.byteLength(patchBody, 'utf8');
  combo.lifted = { defaultPut, raisedPut, get, patch, ...stored };
  combo.flags = {
    putOverBodyLimit: combo.putBodyBytes > WORKSPACE_MAX_BODY_BYTES,
    patchOverBodyLimit: combo.patchBodyBytes > WORKSPACE_MAX_BODY_BYTES,
    readOverWorkspaceLimit: (get?.bytes || 0) > WORKSPACE_RESPONSE_LIMIT_BYTES,
    publicOverProxyLimit: combo.public.treeBytes + 220 > PUBLIC_TREE_RESPONSE_LIMIT_BYTES
  };
  return combo;
}

async function measureStoredRequests(base, account, tree, clientKey) {
  const changed = { ...tree, title: `${tree.title} 고침` };
  const body = JSON.stringify({ expectedSubject: account, expectedRevision: 1, clientKey, trees: { upsert: [changed], remove: [] } });
  const storedPatch = await sendJson(`${base}/api/workspace`, 'PATCH', body, account);
  const summary = await sendJson(`${base}/api/workspace?view=summary&features=bound-writes,delta-writes`, 'GET', null, account);
  const treeRead = await sendJson(`${base}/api/workspace?tree=${encodeURIComponent(tree.id)}`, 'GET', null, account);
  return { storedPatch, storedPatchBodyBytes: Buffer.byteLength(body, 'utf8'), summary, treeRead };
}

function wrapPut(account, clientKey, json) {
  return `{"expectedSubject":${JSON.stringify(account)},"expectedRevision":0,`
    + `"clientKey":${JSON.stringify(clientKey)},"state":${json}}`;
}

function oneTreeJson(json) {
  const state = JSON.parse(json);
  return JSON.stringify(state.trees[0]);
}

async function sendJson(url, method, body, account, extraHeaders = {}) {
  const started = process.hrtime.bigint();
  let response = null;
  let text = '';
  let error = null;
  try {
    response = await fetch(url, {
      method,
      headers: {
        accept: 'application/json',
        'x-measure-account': account,
        ...(body ? { 'content-type': 'application/json' } : {}),
        ...extraHeaders
      },
      ...(body ? { body } : {}),
      signal: AbortSignal.timeout(180_000)
    });
    text = await response.text();
  } catch (caught) {
    error = caught?.name || String(caught);
  }
  const ms = msSince(started);
  let code = null;
  let jsonMs = null;
  if (text) {
    const parseStarted = process.hrtime.bigint();
    try { const parsed = JSON.parse(text); code = parsed?.error?.code ?? null; } catch {}
    jsonMs = msSince(parseStarted);
  }
  return { status: response?.status ?? 0, ms, bytes: Buffer.byteLength(text, 'utf8'), code, parseMs: jsonMs, error };
}

// ---------------------------------------------------------------- 화면

async function measureScreens(combos, stateDir) {
  const { chromium } = await import('playwright');
  if (!fs.existsSync(chromium.executablePath())) throw new Error('헤드리스 크롬 실행 파일을 찾지 못했습니다.');

  const staticDomain = PRODUCT_ONLY ? null
    : liftMomentLimit(fs.readFileSync(path.join(ROOT, 'public', 'v41', 'domain.mjs'), 'utf8'), '화면 도메인');
  const staticServer = await startStaticServer(staticDomain);
  const base = `http://127.0.0.1:${PORT}`;
  const results = [];
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    for (const combo of combos) {
      const jsonPath = statePath(stateDir, combo.moments, combo.trees);
      const stateJson = fs.readFileSync(jsonPath, 'utf8');
      const body = `{"revision":1,"savedAt":"2026-12-01T00:00:00.000Z","subject":${JSON.stringify(ACCOUNT_SCREEN)},`
        + `"writeSubjectBound":true,"deltaWrites":true,"state":${stateJson}}`;
      const startedAt = Date.now();
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
      const pageErrors = [];
      let page = null;
      try {
        await context.addInitScript(() => {
          try {
            localStorage.setItem('lt41.theme', 'garden');
            localStorage.setItem('lt41.tips.firstTree', '1');
          } catch {}
        });
        await context.route('**/api/**', route => {
          const url = new URL(route.request().url());
          if (url.pathname === '/api/workspace') {
            return route.fulfill({ status: 200, contentType: 'application/json', body });
          }
          if (url.pathname === '/api/account') {
            return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ subject: ACCOUNT_SCREEN }) });
          }
          return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ ok: true, items: [], shares: [], moments: [], total: 0 }) });
        });
        await context.route('**/*', route => {
          if (new URL(route.request().url()).origin === base) return route.fallback();
          return route.abort();
        });

        page = await context.newPage();
        page.on('pageerror', error => pageErrors.push(String(error?.message || error).slice(0, 160)));
        const cdp = await context.newCDPSession(page);
        await cdp.send('Performance.enable');

        const bootStarted = Date.now();
        await page.goto(`${base}/v41/?account=1`, { waitUntil: 'load', timeout: 120_000 });
        await page.waitForFunction(({ moments, trees }) =>
          document.body.dataset.member === 'in' && window.LT41?.tree?.id === 't0' &&
          window.LT41.tree.moments.length === moments && window.LT41.trees?.length === trees,
        { moments: combo.moments, trees: combo.trees }, { timeout: 120_000 });
        const bootMs = Date.now() - bootStarted;
        const bootHeap = await heapOf(cdp);

        const screens = {};
        let previousHeap = bootHeap;
        for (const screen of SCREENS) {
          const paintStarted = Date.now();
          await page.evaluate(file => {
            const button = [...document.querySelectorAll('[data-view]')].find(node => node.dataset.view === file);
            if (button) button.click();
          }, screen.file);
          await page.waitForFunction(
            name => document.querySelector('#view')?.contentDocument?.documentElement?.dataset?.v41Screen === name,
            screen.name,
            { timeout: 120_000 }
          );
          const frame = lastFrameFor(page, screen.file);
          if (!frame) throw new Error(`${screen.label} 화면 틀이 없습니다.`);
          await frame.waitForFunction(screen.ready, null, { timeout: 120_000 });
          const paintMs = Date.now() - paintStarted;
          await page.waitForTimeout(500);
          const heap = await heapOf(cdp);
          const stats = await frame.evaluate(() => ({
            nodes: document.querySelectorAll('*').length,
            cards: document.querySelectorAll('#cards [data-kind="moment"], #cardLayer .card').length,
            moments: (window.LTDEMO && Array.isArray(window.LTDEMO.moments) ? window.LTDEMO.moments.length : 0)
              || (window.parent && window.parent.LT41 && window.parent.LT41.tree && Array.isArray(window.parent.LT41.tree.moments) ? window.parent.LT41.tree.moments.length : 0)
          }));
          if (stats.moments !== combo.moments) throw new Error(`${screen.label}에서 시험 트리를 열지 못했어요.`);
          screens[screen.name] = {
            paintMs,
            heapBytes: heap,
            heapDeltaBytes: heap !== null && previousHeap !== null ? heap - previousHeap : null,
            ...stats
          };
          previousHeap = heap;
        }

        results.push({
          moments: combo.moments,
          trees: combo.trees,
          bootMs,
          bootHeapBytes: bootHeap,
          screens,
          pageErrorCount: pageErrors.length,
          wallMs: Date.now() - startedAt
        });
        console.log(`[1815] 화면 ${combo.moments}×${combo.trees} — 시작 ${bootMs}ms, 트리 ${screens.tree?.paintMs}ms, 보드 ${screens.board?.paintMs}ms`);
      } catch (error) {
        results.push({
          moments: combo.moments,
          trees: combo.trees,
          bootMs: null,
          screens: {},
          error: String(error?.message || error).slice(0, 240),
          pageErrorCount: pageErrors.length,
          wallMs: Date.now() - startedAt
        });
        console.log(`[1815] 화면 ${combo.moments}×${combo.trees} — 실패: ${String(error?.message || error).slice(0, 120)}`);
      } finally {
        try { await context.close(); } catch {}
      }
    }
  } finally {
    try { await browser?.close(); } catch {}
    await closeServer(staticServer);
  }
  return results;
}

function lastFrameFor(page, file) {
  const frames = page.frames().filter(frame => frame.url().includes(file));
  return frames.length ? frames[frames.length - 1] : null;
}

async function heapOf(cdp) {
  try {
    const { metrics } = await cdp.send('Performance.getMetrics');
    const value = metrics.find(metric => metric.name === 'JSHeapUsedSize')?.value;
    return typeof value === 'number' ? value : null;
  } catch {
    return null;
  }
}

function startStaticServer(patchedClientDomain) {
  const publicRoot = path.join(ROOT, 'public');
  const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.webp': 'image/webp',
    '.woff2': 'font/woff2',
    '.ico': 'image/x-icon'
  };
  const server = createServer(async (request, response) => {
    const clean = decodeURIComponent((request.url || '/').split('?')[0]);
    if (clean === '/v41/domain.mjs' && patchedClientDomain) {
      response.writeHead(200, { 'content-type': MIME['.mjs'], 'cache-control': 'no-store' });
      response.end(patchedClientDomain);
      return;
    }
    const file = await resolveStatic(publicRoot, clean);
    if (!file) { response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); response.end('not found'); return; }
    response.writeHead(200, {
      'content-type': MIME[path.extname(file)] || 'application/octet-stream',
      'cache-control': 'no-store'
    });
    fs.createReadStream(file).pipe(response);
  });
  return listen(server, PORT).then(() => server);
}

async function resolveStatic(root, clean) {
  let target = path.resolve(root, `.${clean}`);
  if (target !== root && !target.startsWith(root + path.sep)) return null;
  try {
    if ((await stat(target)).isDirectory()) target = path.join(target, 'index.html');
  } catch { return null; }
  try {
    return (await stat(target)).isFile() ? target : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- 출력

function msSince(started) { return round(Number(process.hrtime.bigint() - started) / 1e6); }
function round(value, digits = 1) { return Math.round(value * 10 ** digits) / 10 ** digits; }
function mb(bytes) { return bytes >= 1024 * 1024 ? `${round(bytes / 1024 / 1024, 2)}MiB` : `${round(bytes / 1024, 1)}KiB`; }

function printSummary(report) {
  if (PRODUCT_ONLY) {
    console.log('\n| 순간×트리 | 전체 저장 요청 · 응답 | 변경 저장 요청 · 응답 | 전체 GET | 요약 GET | 트리 GET |');
    console.log('|---|---|---|---|---|---|');
    const saveCell = (bytes, response) => response ? `${mb(bytes)} → ${cellOf(response)} (${response.status})` : '—';
    for (const { moments, trees, real } of report.combos) {
      console.log(`| ${moments}×${trees} | ${saveCell(real.putBodyBytes, real.put)} | ${saveCell(real.storedPatchBodyBytes, real.storedPatch)} | ${cellOf(real.get)} | ${cellOf(real.summary)} | ${cellOf(real.treeRead)} |`);
    }
    printScreens(report);
    return;
  }
  console.log('\n## 조합별 측정\n');
  console.log('| 순간×트리 | 전체 | JSON | gzip | 도메인(가정) | 공개 투영 | PUT(제품) | PUT(가정) | PATCH(제품) | PATCH(기존 문서) | GET(가정) | 요약 GET | 트리 GET |');
  console.log('|---|---:|---:|---:|---:|---:|---|---|---|---|---|---|---|');
  for (const combo of report.combos) {
    const realPut = `${combo.real.put.status} ${combo.real.put.ms}ms`;
    const liftedPut = combo.lifted.raisedPut
      ? `${combo.lifted.defaultPut.status}→${combo.lifted.raisedPut.status} ${combo.lifted.raisedPut.ms}ms`
      : `${combo.lifted.defaultPut.status} ${combo.lifted.defaultPut.ms}ms`;
    const realPatch = `${combo.real.patch.status} ${combo.real.patch.ms}ms`;
    const storedPatch = combo.lifted.storedPatch ? `${combo.lifted.storedPatch.status} ${combo.lifted.storedPatch.ms}ms` : '—';
    const get = combo.lifted.get
      ? `${combo.lifted.get.bytes > WORKSPACE_RESPONSE_LIMIT_BYTES ? '!' : ''}${mb(combo.lifted.get.bytes)} ${combo.lifted.get.ms}ms`
      : '—';
    console.log(`| ${combo.moments}×${combo.trees} | ${combo.totalMoments} | ${mb(combo.jsonBytes)} | ${mb(combo.gzipBytes)} | ${combo.liftedValidateMs}ms | ${combo.public.projectMs}ms/${mb(combo.public.treeBytes)} | ${realPut} | ${liftedPut} | ${realPatch} | ${storedPatch} | ${get} | ${cellOf(combo.lifted.summary)} | ${cellOf(combo.lifted.treeRead)} |`);
  }
  printScreens(report);
}

function cellOf(row) { return row ? `${mb(row.bytes)} ${row.ms}ms` : '—'; }

function printScreens(report) {
  if (report.screens.length) {
    console.log('\n## 화면\n');
    console.log('| 순간×트리 | 시작 | 트리 | 책 | 보드 | 지도 | 힙 |');
    console.log('|---|---:|---:|---:|---:|---:|---:|');
    for (const row of report.screens) {
      const cell = name => row.screens[name]?.paintMs !== undefined ? `${row.screens[name].paintMs}ms` : (row.error ? '실패' : '—');
      console.log(`| ${row.moments}×${row.trees} | ${row.bootMs ?? '—'}ms | ${cell('tree')} | ${cell('book')} | ${cell('board')} | ${cell('network')} | ${row.bootHeapBytes ? mb(row.bootHeapBytes) : '—'} |`);
    }
  }
}
