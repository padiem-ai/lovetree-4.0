// 러브트리 5 서버 연결 화면 시험(tests/v5-server-browser-2840*.test.mjs)을 묶음으로 나눈다.
// 워크플로(.github/workflows/v5-server-2840.yml)는 시험 파일 이름을 적지 않고 묶음 번호만 넘긴다.
// 그래서 새 시험 파일을 더하는 PR 은 워크플로도 아래 표도 고치지 않는다(여러 PR 이 같은 줄을 고쳐 겹치지 않게 한다).
//   node tools/ci/v5-batches.mjs <번호>            그 묶음이 돌릴 시험 파일(한 줄, 띄어 적음)
//   node tools/ci/v5-batches.mjs took <번호> <초>   걸린 시간을 검사 요약에 적는다. 4분을 넘으면 알린다(한도 5분은 워크플로에 그대로 있다)
//   node tools/ci/v5-batches.mjs list              묶음마다 파일과 둘씩 돌릴 때의 어림 초(표를 손볼 때 본다)
// 표(tools/ci/v5-batches.json): 파일마다 한 줄, 이름순. batch 는 묶음 번호, seconds 는 CI 에서 하나씩 돌려 잰 그 파일의 시험 시간(초).
//   · 표에 있는 파일은 적힌 묶음에서 돈다. 묶음 안에서는 파일 둘이 동시에 돌고, 시작하는 차례는 이름순이다
//     (node --test 는 넘긴 차례와 상관없이 이름순으로 돈다).
//   · 표에 없는 파일(새 시험)은 이름순으로 하나씩, 그때 가장 가벼운 묶음에 넣는다.
//     묶음의 무게 = 표의 초를 더한 값 + 이미 넣은 새 파일마다 NEW_FILE_SECONDS. 무게가 같으면 번호가 작은 묶음이다.
//   · 입력은 표와 시험 폴더의 파일 이름뿐이라, 같은 커밋에서는 어느 잡이 계산해도 같은 답이 나온다.
import { readFileSync, readdirSync, appendFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const TABLE_PATH = 'tools/ci/v5-batches.json';
// 워크플로 paths 의 'tests/v5-server-browser-2840*.test.mjs' 와 같은 무늬다.
export const TEST_NAME = /^v5-server-browser-2840.*\.test\.mjs$/;
// 아직 재지 않은 새 시험 파일의 어림 시간(초). 최근에 더해진 여덟 파일이 14~124초였다 —
// 작게 잡으면 긴 새 파일 둘이 한 묶음에 몰려 5분 한도에 끊긴다. 재고 나면 표에 잰 초를 적는다.
export const NEW_FILE_SECONDS = 120;
// 두 파일이 함께 도는 동안 한 파일이 느려지는 배수(CI 에서 잰 값의 어림).
export const PAIR_SLOWDOWN = 1.4;
// 이 시간을 넘으면 검사 요약에 알린다. 단계의 한도(5분)는 워크플로가 정한다.
export const WARN_SECONDS = 240;

export function readTable(root = ROOT) {
  return JSON.parse(readFileSync(resolve(root, TABLE_PATH), 'utf8'));
}
/** 지금 저장소에 있는 5 화면 시험 파일(이름순). */
export function testFiles(root = ROOT) {
  return readdirSync(resolve(root, 'tests')).filter(name => TEST_NAME.test(name)).map(name => 'tests/' + name).sort();
}

/**
 * 표와 지금 있는 시험 파일로 묶음을 정한다.
 * batches: 묶음마다의 파일(이름순), loads: 묶음마다의 무게(하나씩 돌릴 때의 초를 더한 값), fresh: 표에 없는 파일, stale: 표에만 있고 저장소에 없는 파일.
 */
export function planBatches(table, files) {
  const count = table?.batches;
  if (!Number.isInteger(count) || count < 1) throw new Error('묶음 수(batches)를 읽지 못했다');
  const rows = table.files ?? {};
  const batches = Array.from({ length: count }, () => []);
  const loads = new Array(count).fill(0);
  const present = [...new Set(files)].sort();
  const fresh = [];
  for (const file of present) {
    const row = rows[file];
    if (!row) { fresh.push(file); continue; }
    if (!Number.isInteger(row.batch) || row.batch < 1 || row.batch > count || !(row.seconds >= 0))
      throw new Error('표의 줄을 읽지 못했다: ' + file);
    batches[row.batch - 1].push(file);
    loads[row.batch - 1] += row.seconds;
  }
  // 새 파일은 이름순으로 하나씩, 그때 가장 가벼운 묶음에 넣는다.
  for (const file of fresh) {
    let pick = 0;
    for (let index = 1; index < count; index += 1) if (loads[index] < loads[pick]) pick = index;
    batches[pick].push(file);
    loads[pick] += NEW_FILE_SECONDS;
  }
  for (const list of batches) list.sort();
  const here = new Set(present);
  return { batches, loads, fresh, stale: Object.keys(rows).filter(file => !here.has(file)).sort() };
}

/** 파일 둘을 동시에 돌릴 때 묶음이 걸릴 어림 초. seconds: 파일마다 하나씩 돌릴 때의 초(도는 차례 = 이름순). */
export function pairSeconds(seconds) {
  const waiting = seconds.filter(value => value > 0);
  let running = [], total = 0;
  while (waiting.length || running.length) {
    while (running.length < 2 && waiting.length) running.push(waiting.shift());
    const step = Math.min(...running);
    total += step * (running.length === 2 ? PAIR_SLOWDOWN : 1);
    running = running.map(value => value - step).filter(value => value > 0);
  }
  return Math.round(total);
}

/** 그 번호의 묶음이 돌릴 시험 파일. */
export function batchFiles(number, root = ROOT) {
  const plan = planBatches(readTable(root), testFiles(root));
  if (!Number.isInteger(number) || number < 1 || number > plan.batches.length)
    throw new Error('묶음 번호는 1부터 ' + plan.batches.length + '까지다: ' + number);
  return plan.batches[number - 1];
}

/** 검사 요약에 적을 줄. 4분을 넘으면 warning 에 알릴 글이 든다. */
export function tookReport(number, seconds, files = []) {
  const line = '러브트리 5 서버 연결 화면 시험 묶음 ' + number + ': ' + seconds + '초(시험 파일 ' + files.length + '개)';
  if (!(seconds > WARN_SECONDS)) return { line, warning: '' };
  const names = files.map(file => file.replace(/^tests\//, '')).join(', ');
  return {
    line,
    warning: '묶음 ' + number + ': ' + seconds + '초로 4분(' + WARN_SECONDS + '초)을 넘었다. 한도는 5분이다 — ' + TABLE_PATH
      + ' 에서 시험 파일을 가벼운 묶음으로 옮긴다(지금 이 묶음: ' + names + ')'
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [command, ...rest] = process.argv.slice(2);
  if (command === 'took') {
    // 시간 적기는 시험 결과를 바꾸지 않는다 — 여기서 틀려도 잡을 실패시키지 않는다.
    try {
      const number = Number(rest[0]), seconds = Number(rest[1]);
      const { line, warning } = tookReport(number, seconds, batchFiles(number));
      console.log(line);
      if (warning) console.log('::warning title=러브트리 5 화면 시험 묶음 ' + number + '::' + warning);
      if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, line + '\n' + (warning ? '\n> ' + warning + '\n' : ''));
    } catch (error) {
      console.error('걸린 시간을 적지 못했다: ' + String(error?.message ?? error));
    }
  } else if (command === 'list') {
    const table = readTable(), plan = planBatches(table, testFiles());
    const guess = files => pairSeconds(files.map(file => table.files[file]?.seconds ?? NEW_FILE_SECONDS));
    plan.batches.forEach((files, index) => console.log(String(index + 1).padStart(2) + '  ' + String(guess(files)).padStart(3) + '초(하나씩 ' + plan.loads[index] + ')  ' + files.map(file => file.replace(/^tests\/v5-server-browser-2840-?/, '').replace(/\.test\.mjs$/, '') || '(기본)').join(' ')));
    if (plan.fresh.length) console.log('표에 없는 파일(가벼운 묶음에 넣음): ' + plan.fresh.join(' '));
    if (plan.stale.length) console.log('표에만 있는 파일(저장소에 없음): ' + plan.stale.join(' '));
  } else if (/^\d+$/.test(command ?? '')) {
    try {
      const files = batchFiles(Number(command));
      // 파일이 하나도 없으면 node --test 가 저장소의 모든 시험을 돌리게 된다 — 그 전에 멈춘다.
      if (!files.length) throw new Error('묶음 ' + command + ' 에 돌릴 시험 파일이 없다');
      process.stdout.write(files.join(' ') + '\n');
    } catch (error) {
      console.error(String(error?.message ?? error));
      process.exitCode = 1;
    }
  } else {
    console.error('사용법: node tools/ci/v5-batches.mjs <번호> | took <번호> <초> | list');
    process.exitCode = 2;
  }
}
