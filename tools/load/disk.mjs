// #3135: 느린 디스크 흉내. 잴 때 만든 DB 사본 하나에만 걸고, 정말 저장마다 늦어지는지 확인한 뒤에 잰다.
// PostgreSQL 의 commit_delay 는 함께 일하는 거래가 commit_siblings 개보다 적으면 기다리지 않는다(처음 값 5).
// commit_siblings 를 0 으로 두면 조건 없이 늘 기다린다. 기다리는 자리가 디스크에 쓰는 자리와 같아, 디스크를 기다리지 않는 거래는 늦어지지 않는다.
import { QUICK_COMMIT } from '../../server/db/quick-commit-sql.js';

export async function slowDisk(admin, database, ms) {
  if (!/^lt_load_[a-z0-9_]{1,40}$/.test(database)) throw new Error('DB 이름은 lt_load_ 로 시작해야 해요.');
  if (!Number.isSafeInteger(ms) || ms < 1 || ms > 100) throw new Error('디스크를 기다리는 시간은 1~100ms 로 적어 주세요.');
  await admin.query(`ALTER DATABASE ${database} SET commit_delay = ${ms * 1000}`);
  await admin.query(`ALTER DATABASE ${database} SET commit_siblings = 0`);
}

// 저장 다섯 번이 모두 늦고, 디스크를 기다리지 않는 저장은 늦지 않아야 흉내가 맞다.
export async function checkSlowDisk(pool, ms) {
  const time = async text => { const from = performance.now(); await pool.query(text); return performance.now() - from; };
  await pool.query('CREATE TABLE lt_load_disk (n int)');
  try {
    const sure = [], quick = [];
    for (let i = 0; i < 5; i += 1) {
      sure.push(await time('INSERT INTO lt_load_disk VALUES (1)'));
      quick.push(await time('INSERT INTO lt_load_disk VALUES (1) RETURNING ' + QUICK_COMMIT));
    }
    if (Math.min(...sure) < ms * 0.9) throw new Error('느린 디스크가 흉내 나지 않았어요: ' + sure.map(value => value.toFixed(1)).join(' '));
    return { sure: Math.min(...sure), quick: quick.sort((a, b) => a - b)[2] };
  } finally { await pool.query('DROP TABLE lt_load_disk'); }
}
