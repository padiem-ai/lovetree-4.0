#!/usr/bin/env node
// #3135: 저장소 밖에 받아 둔 PostgreSQL 16 을 이 컴퓨터에서만 듣게 켜고 끈다.
//   node tools/load/pg.mjs start --bin <postgres 실행 폴더> --data <자료 폴더> [--port 55439]
//   node tools/load/pg.mjs stop  --bin <postgres 실행 폴더> --data <자료 폴더>
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import pg from 'pg';

const arg = (name, fallback) => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : fallback; };
const [, , action] = process.argv, bin = arg('bin'), data = arg('data'), port = Number(arg('port', 55439));
if (!['start', 'stop'].includes(action) || !bin || !data || !Number.isSafeInteger(port) || port < 1024 || port > 65535) {
  console.error('쓰는 법: pg.mjs start|stop --bin <폴더> --data <폴더> [--port 55439]'); process.exit(2);
}
const run = (name, args) => {
  // DB 가 우리 출력 통로를 물려받으면 명령이 끝나지 않으므로 출력은 받지 않는다.
  const done = spawnSync(path.join(bin, name), args, { stdio: 'ignore', windowsHide: true });
  if (done.status !== 0) { console.error(name + ' 실패'); process.exit(done.status || 1); }
};
if (action === 'stop') run('pg_ctl', ['-D', data, '-m', 'fast', '-w', 'stop']);
else {
  const fresh = !existsSync(path.join(data, 'PG_VERSION'));
  if (fresh) run('initdb', ['-D', data, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8', '--locale=C']);
  // 운영과 같은 값: 연결 100, shared_buffers 512MB. 느린 질의를 세는 pg_stat_statements 를 더 켠다.
  const options = ['listen_addresses=127.0.0.1', 'port=' + port, 'max_connections=100', 'shared_buffers=512MB', 'shared_preload_libraries=pg_stat_statements', 'timezone=UTC'];
  run('pg_ctl', ['-D', data, '-l', data + '.log', '-w', '-o', options.map(value => '-c ' + value).join(' '), 'start']);
  if (fresh) {
    const client = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres' });
    await client.connect();
    try { await client.query('CREATE DATABASE lt_load_admin'); } finally { await client.end(); }
  }
  console.log('postgres://postgres@127.0.0.1:' + port);
}
