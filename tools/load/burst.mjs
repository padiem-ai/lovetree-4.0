#!/usr/bin/env node
// #3135: 한 자리에서 같은 것을 동시에 부를 때의 시간을 느린 디스크에서 잰다. 여러 작업 폴더를 주면 번갈아 잰다.
//   node tools/load/burst.mjs --db postgres://postgres@127.0.0.1:55439 --members 1000 --disk 90 --at 1,5,20,50 --rounds 6 --times 3 --code <고치기 전 폴더>,<고친 폴더>
import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { createPool } from '../../server/db/postgres.js';
import { databaseUrl, lockToThisComputer } from './local.mjs';
import { PRODUCT_ID, subjectOf } from './data.mjs';
import { checkSlowDisk, slowDisk } from './disk.mjs';
import { freePort, signer, startServer, summary, worldOf } from './run.mjs';

lockToThisComputer();
const arg = (name, fallback) => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : fallback; };
const base = arg('db', ''), members = Number(arg('members', 1000)), disk = Number(arg('disk', 90)), rounds = Number(arg('rounds', 6)), times = Number(arg('times', 3));
const sizes = arg('at', '1,5,20,50').split(',').map(Number), codes = arg('code', '').split(','), wanted = arg('kind', 'moments,browse,open,visit,flow,save').split(',');
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// same: 한 자리(IP 하나). 그 밖은 사람마다 IP 가 다르다. 횟수 한도(10초 60번)에 걸리지 않게 판마다 새 자리를 쓴다.
const KINDS = {
  moments: { label: '공개 순간(한 자리)', same: true, of: () => ({ method: 'GET', path: '/api/public/moments?limit=30' }) },
  browse: { label: '둘러보기(한 자리)', same: true, of: () => ({ method: 'GET', path: '/api/community/shares?sort=popular&limit=24' }) },
  open: { label: '공유 트리 열기(여러 사람)', of: world => ({ method: 'GET', path: '/api/public/shares/' + world.hot }) },
  visit: { label: '방문 화면(여러 사람)', of: world => ({ method: 'GET', path: '/api/public/visits/' + world.hot }) },
  flow: { label: '공유 흐름 세기(여러 사람)', of: world => ({ method: 'POST', path: '/api/share-flow', body: { surface: 'v51', step: 'open', audience: 'guest', shareId: world.hot } }) },
  save: { label: '순간 저장(회원마다 하나)', member: true }
};

async function measure(code) {
  const source = 'lt_load_' + members, copy = source + '_burst' + process.pid, admin = await createPool(databaseUrl(base, 'lt_load_admin'));
  let server = null, pool = null;
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${copy} WITH (FORCE)`);
    await admin.query(`CREATE DATABASE ${copy} TEMPLATE ${source}`);
    if (disk) await slowDisk(admin, copy, disk);
    const db = databaseUrl(base, copy), keys = await signer(), secret = randomBytes(32).toString('hex'), port = await freePort();
    pool = await createPool(db, { max: 1 });
    pool.on('error', () => {});
    const checked = disk ? await checkSlowDisk(pool, disk) : null;
    const world = await worldOf(pool, { members, seed: 'lovetree', baseDate: '2026-12-24', big: false });
    server = await startServer({ db, jwk: keys.jwk, secret, port, extraEnv: code ? { LT_LOAD_CODE: code } : {} });
    await sleep(6000); // 뜨면서 공개 트리를 미리 읽는 일이 끝난 뒤에 잰다.
    // 서버는 5초 쉰 연결을 닫는다. 그보다 먼저 버리고, 그래도 닫히는 순간과 겹치면 새 연결로 한 번 다시 보낸다.
    const agent = new http.Agent({ keepAlive: true, maxSockets: Infinity, timeout: 2500 });
    const send = ({ method, path, body, ip, cookie }, again = true) => new Promise((resolve, reject) => {
      const text = body === undefined ? null : JSON.stringify(body), from = performance.now();
      const req = http.request({ host: '127.0.0.1', port, method, path, agent, timeout: 35_000, headers: { accept: 'application/json', 'x-lovetree-proxy-proof': secret, 'x-lovetree-client-ip': ip, ...(cookie ? { cookie } : {}),
        ...(text === null ? {} : { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) }) } }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => {
          const status = res.statusCode;
          resolve({ ms: performance.now() - from, kind: status === 200 ? 'ok' : status === 429 ? 'limited' : status === 503 ? 'busy' : 'failed', raw: Buffer.concat(chunks) });
        });
      });
      req.on('error', error => {
        if (req.reusedSocket && again && server.child.exitCode === null) return resolve(send({ method, path, body, ip, cookie }, false));
        reject(new Error(`${method} ${path} ${error.code || error.message} · 서버 ${server.child.exitCode === null ? '살아 있음' : '멈춤'} ${server.log().slice(-600)}`));
      });
      req.end(text ?? undefined);
    });
    let spot = 0, person = 2;
    const place = () => { spot += 1; return [10, 200 + (spot >> 16), (spot >> 8) & 255, spot & 255].join('.'); };
    const saver = async () => {
      person += 1;
      const subjectId = subjectOf(person % (members - 3) + 3), cookie = await keys.cookie(subjectId), ip = place();
      const doc = JSON.parse((await send({ method: 'GET', path: '/api/workspace?features=bound-writes,delta-writes', ip, cookie })).raw), tree = doc.state.trees.at(-1), last = tree.moments.at(-1);
      const moments = [...tree.moments.slice(0, 999), { ...last, id: 'burst-' + randomBytes(6).toString('hex'), parentId: tree.moments[0].id, createdAt: new Date().toISOString() }];
      return { method: 'PATCH', path: '/api/workspace', ip, cookie, body: { expectedRevision: doc.revision, clientKey: randomBytes(12).toString('hex'), expectedSubject: subjectId, trees: { upsert: [{ ...tree, moments }], remove: [] } } };
    };
    const out = {};
    for (const name of wanted) {
      const kind = KINDS[name];
      const batch = async size => {
        const ip = place();
        return kind.member ? Promise.all(Array.from({ length: size }, saver)) : Array.from({ length: size }, () => ({ ...kind.of(world), ip: kind.same ? ip : place() }));
      };
      for (const one of await batch(2)) await send(one);
      for (const size of sizes) {
        const rows = [], turns = size === 1 ? rounds * 3 : rounds;
        await sleep(600); // 앞에 보낸 것을 답한 뒤에 마저 세는 시간
        const from = await countsOf(pool, world.hot);
        for (let turn = 0; turn < turns; turn += 1) { rows.push(...await Promise.all((await batch(size)).map(send))); await sleep(150); }
        await sleep(600);
        const to = await countsOf(pool, world.hot);
        out[name + ' ' + size] = { rows: rows.map(({ ms, kind: result }) => ({ ms, kind: result })), sent: size * turns, visits: to.visits - from.visits, flow: to.flow - from.flow };
      }
    }
    agent.destroy();
    return { out, checked };
  } finally {
    await server?.stop();
    await pool?.end().catch(() => {});
    await admin.query(`DROP DATABASE IF EXISTS ${copy} WITH (FORCE)`).catch(() => {});
    await admin.end();
  }
}
// 보낸 만큼 세었는지도 본다.
async function countsOf(pool, shareId) {
  const { rows: [row] } = await pool.query(`SELECT (SELECT COALESCE(sum(visits),0) FROM lovetree_share_visits WHERE product_id=$1 AND share_id=$2)::int AS visits,
    (SELECT COALESCE(sum(count),0) FROM lovetree_share_flow WHERE product_id=$1 AND share_id=$2)::int AS flow`, [PRODUCT_ID, shareId]);
  return row;
}

const all = codes.map(() => ({}));
for (let turn = 1; turn <= times; turn += 1) for (const [at, code] of codes.entries()) {
  const { out, checked } = await measure(code);
  console.log(`#${turn} ${at + 1}번 폴더` + (checked ? ` · 확실한 저장 ${checked.sure.toFixed(0)}ms 이상 · 기다리지 않는 저장 ${checked.quick.toFixed(1)}ms` : ''));
  for (const [key, value] of Object.entries(out)) {
    const sum = all[at][key] ??= { rows: [], sent: 0, visits: 0, flow: 0 };
    sum.rows.push(...value.rows); sum.sent += value.sent; sum.visits += value.visits; sum.flow += value.flow;
  }
}
for (const name of wanted) {
  console.log('\n' + KINDS[name].label + '\n| 동시 | ' + codes.map((_, at) => `${at + 1}번 가운데 | ${at + 1}번 95% | ${at + 1}번 가장 늦음`).join(' | ') + ' | 보낸 수 → 센 수 |\n|---:|' + '---:|---:|---:|'.repeat(codes.length) + '---|');
  for (const size of sizes) {
    const cells = all.map(one => { const got = one[name + ' ' + size], view = summary(got.rows, 1); return { text: `${view.p50}ms | ${view.p95}ms | ${Math.round(Math.max(...got.rows.map(row => row.ms)))}ms`, count: name === 'visit' ? got.visits : name === 'flow' ? got.flow : null, sent: got.sent, bad: got.rows.filter(row => row.kind !== 'ok').length }; });
    console.log(`| ${size} | ` + cells.map(cell => cell.text).join(' | ') + ' | ' + cells.map(cell => cell.sent + (cell.count === null ? '' : ' → ' + cell.count) + (cell.bad ? ' (200 아님 ' + cell.bad + ')' : '')).join(' · ') + ' |');
  }
}
