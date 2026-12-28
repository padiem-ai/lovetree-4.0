// 따라 하기의 동작 읽기 파일(public/v51/dance/_pose1/)을 만들고 확인한다(#3376 #3404).
//   만들기: node tools/dance-pose-files.mjs <원본 폴더>     원본은 README 의 표에 적은 배포본에서 꺼낸 파일들
//   확인:   node tools/dance-pose-files.mjs --check         나눈 것을 이어 크기와 SHA-256 을 견준다
// 화면 배포는 파일 하나가 25MiB 를 넘지 못한다. 넘는 것은 이름.0, 이름.1 … 로 나누고, 화면(eyes.js)이 받아 이어 붙인 뒤 files.json 의 값과 견준다.
// 폴더 이름이 _ 로 시작해 _headers 의 오래 저장 규칙을 받는다. 파일을 바꿀 때는 _pose2 처럼 새 폴더로 만든다(같은 주소의 내용은 바꾸지 않는다).
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

export const LIMIT = 25 * 1024 * 1024, PART = 14 * 1024 * 1024;
export const HOME = fileURLToPath(new URL('../public/v51/dance/_pose1/', import.meta.url));
// 디자인이 실제로 부르는 것만. 빈 파일(pose_solution_simd_wasm_bin.data)과 SIMD 없는 옛 브라우저용(pose_solution_wasm_bin.*)은 넣지 않는다
export const NAMES = [
  'pose.js', 'pose_web.binarypb', 'pose_solution_packed_assets_loader.js', 'pose_solution_packed_assets.data', 'pose_solution_simd_wasm_bin.js', 'pose_solution_simd_wasm_bin.wasm',
  'pose_landmark_lite.tflite', 'pose_landmark_full.tflite', 'pose_landmark_heavy.tflite',
  'hands.js', 'hands.binarypb', 'hands_solution_packed_assets_loader.js', 'hands_solution_packed_assets.data', 'hands_solution_simd_wasm_bin.js', 'hands_solution_simd_wasm_bin.wasm', 'hand_landmark_full.tflite',
  'ort.js', 'ort-wasm-simd.wasm', 'find.data', 'find-s.data',
  'ortg.js', 'ortg-w.js', 'ortg.wasm', 'many.data', 'many-h.data'
];
const sha = (b) => createHash('sha256').update(b).digest('hex');

export function make(from, home = HOME) {
  const list = {}; mkdirSync(home, { recursive: true });
  for (const name of NAMES) {
    const b = readFileSync(join(from, name)), one = list[name] = { size: b.length, sha256: sha(b) };
    if (b.length <= LIMIT) { writeFileSync(join(home, name), b); continue; }
    one.parts = Math.ceil(b.length / PART);
    for (let i = 0; i < one.parts; i += 1) writeFileSync(join(home, name + '.' + i), b.subarray(i * PART, (i + 1) * PART));
  }
  writeFileSync(join(home, 'files.json'), JSON.stringify(list, null, 1) + '\n');
  return list;
}
export function check(home = HOME) {
  const list = JSON.parse(readFileSync(join(home, 'files.json'), 'utf8')), bad = [], want = new Set(['files.json']);
  for (const [name, one] of Object.entries(list)) {
    const files = one.parts ? Array.from({ length: one.parts }, (_, i) => name + '.' + i) : [name]; files.forEach((f) => want.add(f));
    const l = files.map((f) => readFileSync(join(home, f))), b = Buffer.concat(l);
    if (l.some((x) => x.length > LIMIT)) bad.push(name + ': 25MiB 를 넘는 조각');
    if (b.length !== one.size || sha(b) !== one.sha256) bad.push(name + ': 크기나 해시가 다르다');
  }
  for (const f of readdirSync(home)) if (!want.has(f)) bad.push(f + ': 적어 두지 않은 파일');
  return { list, bad };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const from = process.argv[2];
  if (!from) { console.error('쓰는 법: node tools/dance-pose-files.mjs <원본 폴더> | --check'); process.exit(2); }
  if (from !== '--check') make(from);
  const { list, bad } = check();
  console.log(Object.keys(list).length + '개, ' + Object.values(list).reduce((s, x) => s + x.size, 0) + '바이트' + (bad.length ? '\n' + bad.join('\n') : ', 모두 맞음'));
  if (bad.length) process.exit(1);
}
