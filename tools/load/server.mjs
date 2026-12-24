// #3135: 운영과 같은 서버(server/index.js)를 이 컴퓨터에서만 띄우고 안쪽 숫자를 잰다. run.mjs 가 자식으로 부른다.
// 바꾼 것은 로그인 공개 열쇠를 받는 자리 하나뿐이다. 밖에서 받는 대신 run.mjs 가 만든 이 컴퓨터용 열쇠를 돌려준다.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { createRequire } from 'node:module';
import { localDatabaseUrl, lockToThisComputer } from './local.mjs';

localDatabaseUrl(process.env.LOVETREE_DATABASE_URL);
lockToThisComputer();
const jwk = JSON.parse(process.env.LT_LOAD_PUBLIC_KEY || 'null');
if (!jwk || !process.send) throw new Error('run.mjs 로만 띄워요.');
globalThis.fetch = async url => {
  if (String(url) === 'https://auth.padiem.net/.well-known/jwks.json') return new Response(JSON.stringify({ keys: [jwk] }));
  throw new Error('부하 도구는 이 컴퓨터 밖으로 연결하지 않아요.');
};

// 띄울 서버가 쓰는 바로 그 pg 를 감싼다.
const pg = createRequire(path.resolve(process.env.LT_LOAD_CODE || fileURLToPath(new URL('../..', import.meta.url)), 'server/index.js'))('pg');
// 연결 풀이 마르는지: 연결을 기다린 시간과 가장 길었던 줄.
const pools = new Set(), connect = pg.Pool.prototype.connect;
let waits = [];
pg.Pool.prototype.connect = function measuredConnect(callback) {
  pools.add(this);
  const started = performance.now(), note = () => { waits.push(performance.now() - started); };
  if (typeof callback === 'function') return connect.call(this, (...args) => { note(); callback(...args); });
  return connect.call(this).then(client => { note(); return client; });
};

const lag = monitorEventLoopDelay({ resolution: 10 });
let cpu = process.cpuUsage(), at = performance.now(), peak = {};
const sample = () => {
  const memory = process.memoryUsage();
  let open = 0, waiting = 0;
  for (const pool of pools) { open += pool.totalCount; waiting += pool.waitingCount; }
  peak.rss = Math.max(peak.rss || 0, memory.rss); peak.heap = Math.max(peak.heap || 0, memory.heapUsed);
  peak.open = Math.max(peak.open || 0, open); peak.waiting = Math.max(peak.waiting || 0, waiting);
};
setInterval(sample, 100).unref();
const at95 = list => list.length ? [...list].sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * 0.95))] : 0;

process.on('message', message => {
  if (message === 'reset') {
    lag.reset(); lag.enable(); waits = []; peak = {}; cpu = process.cpuUsage(); at = performance.now();
    process.send({ kind: 'reset' });
  } else if (message === 'report') {
    sample();
    const used = process.cpuUsage(cpu), wall = (performance.now() - at) * 1000;
    process.send({ kind: 'report', cpuCores: (used.user + used.system) / wall, rssMb: peak.rss / 1048576, heapMb: peak.heap / 1048576,
      lagP50: lag.percentile(50) / 1e6, lagP99: lag.percentile(99) / 1e6, lagMax: lag.max / 1e6,
      connections: peak.open, waiting: peak.waiting, waitP95: at95(waits), queries: waits.length });
  } else if (message === 'stop') process.exit(0); // 정상으로 끝나야 --profile 의 기록이 남는다.
});
process.on('disconnect', () => process.exit(0));

// 고치기 전과 후를 같은 도구로 재도록 다른 작업 폴더의 서버도 띄울 수 있다.
// server/index.js 는 직접 실행했을 때만 듣기를 시작한다.
const entry = path.resolve(process.env.LT_LOAD_CODE || fileURLToPath(new URL('../..', import.meta.url)), 'server/index.js');
process.argv[1] = entry;
await import(pathToFileURL(entry).href);
process.send({ kind: 'ready' });
