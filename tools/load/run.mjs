#!/usr/bin/env node
// #3135: 여러 사람이 한꺼번에 들어올 때를 흉내 내고 잰다. 이 컴퓨터의 서버와 DB 만 쓴다.
//   node tools/load/run.mjs --db postgres://postgres@127.0.0.1:55439 --members 1000 --scenario mixed --people 10,50,200,500 --times 3 --out <폴더> [--code <다른 작업 폴더>]
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import { mkdirSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { randomBytes, webcrypto } from 'node:crypto';
import { createPool } from '../../server/db/postgres.js';
import { V5_PLAY_PACKS } from '../../server/v5-play-packs.js';
import { databaseUrl, lockToThisComputer } from './local.mjs';
import { PRODUCT_ID, memberOf, subjectOf } from './data.mjs';
import { SCENARIOS, person } from './people.mjs';
import { checkSlowDisk, slowDisk } from './disk.mjs';

const REQUEST_LIMIT_MS = 35_000; // 앞단 프록시가 기다리는 시간과 같다.
const round = (value, digits = 0) => Number(Number(value || 0).toFixed(digits));
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
export function summary(rows, seconds) {
  const sorted = rows.map(row => row.ms).sort((a, b) => a - b), at = p => round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))]);
  const count = kind => rows.filter(row => row.kind === kind).length;
  return { count: rows.length, p50: at(0.5), p95: at(0.95), p99: at(0.99), failed: count('failed') + count('late'), late: count('late'), busy: count('busy'), limited: count('limited'), odd: count('odd'), perSecond: round(count('ok') / seconds, 1) };
}
// 이 컴퓨터 전체가 바쁜 정도(%). 다른 창의 일이 섞인 값인지 알아보려고 함께 적는다.
function machineLoad() {
  const read = () => os.cpus().reduce((sum, { times }) => { const all = Object.values(times).reduce((a, b) => a + b); return { idle: sum.idle + times.idle, all: sum.all + all }; }, { idle: 0, all: 0 });
  const from = read();
  return () => { const to = read(); return round(100 - (to.idle - from.idle) / Math.max(1, to.all - from.all) * 100); };
}
export async function waitForQuiet(limit, log = console.log) {
  for (let turn = 0; ; turn += 1) {
    const load = machineLoad();
    await sleep(5000);
    const busy = load();
    if (busy <= limit) return busy;
    if (turn % 12 === 0) log('컴퓨터가 ' + busy + '% 바빠서 기다려요.');
    if (turn >= 720) throw new Error('한 시간을 기다려도 조용해지지 않았어요.');
  }
}
export async function freePort() {
  const server = net.createServer();
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  await new Promise(resolve => server.close(resolve));
  return port;
}
export async function signer() {
  const { publicKey, privateKey } = await webcrypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url'), kid = 'load';
  return {
    jwk: { ...await webcrypto.subtle.exportKey('jwk', publicKey), kid, alg: 'ES256', use: 'sig' },
    async cookie(subjectId) {
      const now = Math.floor(Date.now() / 1000);
      const text = part({ alg: 'ES256', typ: 'JWT', kid }) + '.' + part({ iss: 'https://auth.padiem.net', aud: PRODUCT_ID, token_use: 'access', iat: now - 5, exp: now + 800, sub: subjectId, account_id: subjectId, sid: 'load' });
      return '__Host-lovetree-access=' + text + '.' + Buffer.from(await webcrypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, Buffer.from(text))).toString('base64url');
    }
  };
}

export async function startServer({ db, jwk, secret, port, extraEnv, profile = '' }) {
  // 지금 창의 환경값(운영 주소나 키가 있을 수 있다)은 넘기지 않는다.
  const keep = Object.fromEntries(['PATH', 'Path', 'SystemRoot', 'TEMP', 'TMP', 'HOME'].filter(key => process.env[key]).map(key => [key, process.env[key]]));
  const child = spawn(process.execPath, [...(profile ? ['--cpu-prof', '--cpu-prof-dir=' + profile] : []), fileURLToPath(new URL('./server.mjs', import.meta.url))], {
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'], windowsHide: true,
    env: { ...keep, LOVETREE_DATABASE_URL: db, LOVETREE_PRODUCT_ID: PRODUCT_ID, LOVETREE_PROXY_SECRET: secret, LOVETREE_PROXY_ENFORCE: '1', PORT: String(port), LT_LOAD_PUBLIC_KEY: JSON.stringify(jwk), ...extraEnv }
  });
  let text = '';
  const keepText = chunk => { text = (text + chunk).slice(-4000); };
  child.stdout.on('data', keepText); child.stderr.on('data', keepText);
  const answer = kind => new Promise((resolve, reject) => {
    const done = () => { clearTimeout(timer); child.off('message', hear); child.off('exit', gone); };
    const hear = message => { if (message?.kind === kind) { done(); resolve(message); } };
    const gone = code => { done(); reject(new Error('서버가 멈췄어요(' + code + '): ' + text)); };
    const timer = setTimeout(() => { done(); reject(new Error('서버가 대답하지 않아요: ' + text)); }, 60_000);
    child.on('message', hear); child.on('exit', gone);
  });
  await answer('ready');
  return { child, log: () => text, ask: async (message, kind = message) => { const wait = answer(kind); child.send(message); return wait; },
    async stop() { if (child.exitCode !== null) return; const gone = new Promise(resolve => child.once('exit', resolve)); if (profile) child.send('stop'); else child.kill(); await gone; } };
}

export async function worldOf(pool, { members, seed, baseDate, big }) {
  const owner = memberOf(big ? 0 : 1, { seed, baseDate }), hot = owner.shares[0];
  const { rows } = await pool.query(`SELECT r.share_id, r.moment_id FROM lovetree_community_reactions r
    JOIN lovetree_shares s USING (product_id,share_id)
    WHERE r.product_id=$1 AND NOT EXISTS (SELECT 1 FROM lovetree_community_hidden_shares h WHERE h.product_id=r.product_id AND h.share_id=r.share_id)
    GROUP BY 1,2 ORDER BY count(*) DESC, 1, 2 LIMIT 200`, [PRODUCT_ID]);
  return { hot: hot.shareId, hotMoment: owner.trees[0].moments[0].id, targets: rows.map(row => ({ shareId: row.share_id, momentId: row.moment_id })), pack: Object.keys(V5_PLAY_PACKS)[0], members };
}

export async function runOnce({ base, members, scenario, people, seconds = 15, drain = 20, seed = 'lovetree', baseDate, extraEnv = {}, profile = '', idle = 0, disk = 0 }) {
  const plan = SCENARIOS[scenario];
  if (!plan) throw new Error('없는 흐름이에요: ' + scenario);
  if (seconds + drain > 50) throw new Error('한 번은 60초 안쪽으로 재요.');
  // 잴 때마다 씨앗 자료의 새 사본을 쓴다. 앞에 잰 저장과 횟수 제한이 섞이지 않는다.
  const source = 'lt_load_' + members, copy = source + '_run' + process.pid;
  const admin = await createPool(databaseUrl(base, 'lt_load_admin'));
  let server = null, pool = null;
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${copy} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${copy} TEMPLATE ${source}`);
    if (disk) await slowDisk(admin, copy, disk);
    const db = databaseUrl(base, copy), keys = await signer(), secret = randomBytes(32).toString('hex'), port = await freePort();
    pool = await createPool(db, { max: 1 });
    pool.on('error', () => {});
    if (disk) await checkSlowDisk(pool, disk);
    const world = await worldOf(pool, { members, seed, baseDate, big: plan.big });
    server = await startServer({ db, jwk: keys.jwk, secret, port, extraEnv, profile });
    const who = new Map();
    // 0~2번(가장 큰 회원 · 링크 주인 · 관리자)은 빼고 골고루 고른다. 사람 수가 회원보다 많으면 같은 회원이 여러 기기로 들어온 셈이다.
    for (let i = 0; i < people; i += 1) {
      const index = 3 + (i * 7919) % (members - 3), subjectId = subjectOf(index);
      let serial = 0;
      who.set(i, { subjectId, cookie: await keys.cookie(subjectId), key: () => 'load-' + i + '-' + (serial += 1) + '-' + randomBytes(4).toString('hex') });
    }
    // 서버는 5초 쉰 연결을 닫는다. 그보다 먼저 우리가 버려, 닫히는 중인 연결을 다시 쓰지 않는다.
    const agent = new http.Agent({ keepAlive: true, maxSockets: Infinity, timeout: 2500 }), rows = [], odd = new Map(), open = new Set();
    let measuring = false, ended = false;
    const strange = text => odd.set(text, (odd.get(text) || 0) + 1);
    const request = ({ label, method, path, body, ip, who: me, headers = {}, expect = 200, may = [] }) => new Promise(resolve => {
      let again = true;
      const started = performance.now(), counted = measuring;
      const entry = { label, started, counted };
      open.add(entry);
      const finish = (kind, value = null, note = '') => {
        if (!open.delete(entry)) return;
        if (counted) rows.push({ label, kind, ms: performance.now() - started });
        if (note) strange(note);
        resolve(value);
      };
      entry.late = () => { finish('late'); req.destroy(); };
      const text = body === undefined ? null : JSON.stringify(body);
      let req;
      const send = () => { req = http.request({ host: '127.0.0.1', port, method, path, agent, timeout: REQUEST_LIMIT_MS, headers: { accept: 'application/json', 'x-lovetree-proxy-proof': secret, 'x-lovetree-client-ip': ip,
        ...(me ? { cookie: me.cookie } : {}), ...(text === null ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) }), ...headers } }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('error', () => finish('failed'));
        res.on('end', () => {
          const status = res.statusCode, raw = Buffer.concat(chunks).toString('utf8');
          let json = null;
          try { json = JSON.parse(raw); } catch { return finish('failed', null, label + ' 답을 읽지 못함'); }
          if (raw.includes('비밀메모') && !path.startsWith('/api/workspace')) strange('메모가 새어 나감: ' + label);
          if (status === 429) return finish('limited');
          if (status === 503 && json?.error?.code === 'server_busy') return finish('busy');
          if (status >= 500) return finish('failed', null, label + ' ' + status + ' ' + (json?.error?.code || ''));
          if (status === expect || (expect === 200 && status < 300) || may.includes(status)) return finish('ok', json);
          return finish('odd', null, label + ' ' + status + ' ' + (json?.error?.code || ''));
        });
      });
      req.on('timeout', () => req.destroy());
      // 쉬던 연결이 보내는 순간 닫혔으면 서버가 받지 못한 것이라 새 연결로 한 번 다시 보낸다.
      req.on('error', error => { 
        if (req.reusedSocket && again && open.has(entry)) { again = false; send(); }
        // 한꺼번에 몰려 연결 줄이 넘치면 1초 뒤 다시 건다(운영체제가 연결을 다시 청하는 간격). 기다린 시간은 그 사람의 시간에 그대로 든다.
        else if (error.code === 'ECONNREFUSED' && open.has(entry)) setTimeout(() => { if (open.has(entry)) send(); }, 1000);
        else finish('failed', null, label + ' 연결이 끊김(' + (error.code || error.message) + ')'); });
      req.end(text ?? undefined); };
      send();
    });
    // 서버가 뜨고 나서 사람들이 들어오기까지의 시간. 0 이면 막 뜬 서버에 바로 몰린다.
    await sleep(idle * 1000);
    const crowd = Array.from({ length: people }, (_, i) => person(i, { scenario, request, world, memberFor: at => who.get(at), stopped: () => ended, sleep, seed, wrong: strange }));
    await sleep(3000); // 모두 들어올 때까지는 세지 않는다.
    await pool.query('SELECT pg_stat_statements_reset()');
    await server.ask('reset');
    measuring = true;
    const from = performance.now(), load = machineLoad();
    await sleep(seconds * 1000);
    ended = true; measuring = false;
    const wall = (performance.now() - from) / 1000, machine = load(), inside = await server.ask('report');
    const until = performance.now() + drain * 1000;
    while (open.size && performance.now() < until) await sleep(100);
    for (const entry of [...open]) entry.late();
    await Promise.race([Promise.all(crowd), sleep(5000)]);
    const slow = await pool.query(`SELECT calls::int, total_exec_time::float AS total, mean_exec_time::float AS mean, max_exec_time::float AS max, rows::int, regexp_replace(left(query,400),'\\s+',' ','g') AS query
      FROM pg_stat_statements WHERE dbid=(SELECT oid FROM pg_database WHERE datname=current_database()) AND query NOT LIKE '%pg_stat_statements%' ORDER BY total_exec_time DESC LIMIT 10`);
    agent.destroy();
    const labels = [...new Set(rows.map(row => row.label))].sort();
    return { scenario, members, people, seconds: round(wall, 1), machine, all: summary(rows, wall), server: { ...Object.fromEntries(Object.entries(inside).filter(([key]) => key !== 'kind').map(([key, value]) => [key, round(value, 2)])), dbCores: round(slow.rows.reduce((sum, row) => sum + row.total, 0) / wall / 1000, 2) },
      steps: Object.fromEntries(labels.map(label => [label, summary(rows.filter(row => row.label === label), wall)])),
      odd: Object.fromEntries(odd), slow: slow.rows.map(row => ({ ...row, total: round(row.total), mean: round(row.mean, 1), max: round(row.max) })), log: server.log().split('\n').slice(-3).join(' ').slice(0, 300) };
  } finally {
    await server?.stop();
    await pool?.end().catch(() => {});
    await admin.query(`DROP DATABASE IF EXISTS ${copy} WITH (FORCE)`).catch(() => {});
    await admin.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  lockToThisComputer();
  const arg = (name, fallback) => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : fallback; };
  const quiet = Number(arg('quiet', 0)), out = arg('out', ''), times = Number(arg('times', 3));
  if (out) mkdirSync(out, { recursive: true });
  for (const scenario of arg('scenario', 'mixed').split(',')) for (const people of arg('people', '10,50,200,500').split(',').map(Number)) for (let turn = 1; turn <= times; turn += 1) {
    const before = quiet ? await waitForQuiet(quiet) : null;
    const one = await runOnce({ base: arg('db', ''), members: Number(arg('members', 1000)), scenario, people, seconds: Number(arg('seconds', 15)), drain: Number(arg('drain', 20)), seed: arg('seed', 'lovetree'), baseDate: arg('base', new Date().toISOString().slice(0, 10)), extraEnv: arg('code', '') ? { LT_LOAD_CODE: arg('code') } : {}, profile: arg('profile', ''), idle: Number(arg('idle', 0)), disk: Number(arg('disk', 0)) });
    one.quietBefore = before;
    if (out) writeFileSync(`${out}/${one.members}-${scenario}-${people}-${turn}.json`, JSON.stringify(one, null, 1));
    const { all, server } = one;
    console.log(`${one.members}명 ${scenario} 동시 ${people} #${turn} | ${all.p50}/${all.p95}/${all.p99}ms 실패 ${all.failed} 바쁨 ${all.busy} 제한 ${all.limited} 기타 ${all.odd} · ${all.perSecond}/초 | CPU ${server.cpuCores} DB ${server.dbCores} 메모리 ${round(server.rssMb)}MB 루프 ${round(server.lagP99)}/${round(server.lagMax)}ms 연결 ${server.connections} 줄 ${server.waiting} 대기 ${round(server.waitP95)}ms 컴퓨터 ${one.machine}% ${Object.keys(one.odd).length ? JSON.stringify(one.odd) : ''}`);
  }
}
