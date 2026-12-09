import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cp, copyFile, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const preflight = fileURLToPath(new URL('../deploy/host-com2/lovetree-api/preflight_imports.mjs', import.meta.url));
const repoRoot = fileURLToPath(new URL('..', import.meta.url));
const installShPath = fileURLToPath(new URL('../deploy/host-com2/lovetree-api/install.sh', import.meta.url));

// 설치 때와 같은 조건을 만든다: LOVETREE_* 환경값을 모두 비워 index.js가
// 본문(서버 기동)이 아니라 import 해석 단계에서만 평가되게 한다.
function cleanEnv() {
  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (key.startsWith('LOVETREE_')) delete env[key];
  }
  return env;
}

function runPreflight(cwd, entry = './server/index.js') {
  return spawnSync(process.execPath, [preflight, entry], { cwd, env: cleanEnv(), encoding: 'utf8' });
}

test('실제 저장 API 진입점의 import 그래프는 전부 해석된다(회귀 감시)', () => {
  const result = runPreflight(repoRoot);
  assert.equal(result.status, 0, `preflight failed: ${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /LOVETREE_IMPORT_PREFLIGHT=PASS/);
});

test('상대 경로 파일이 사라지면 ERR_MODULE_NOT_FOUND로 설치가 중단된다', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'lovetree-preflight-missing-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'server'));
  await writeFile(join(dir, 'server', 'index.js'), "import './missing.js';\n");
  const result = runPreflight(dir);
  assert.equal(result.status, 1, '누락된 import는 실패로 끝나야 한다');
  assert.match(`${result.stdout}${result.stderr}`, /LOVETREE_IMPORT_PREFLIGHT=FAIL/);
  assert.match(`${result.stdout}${result.stderr}`, /ERR_MODULE_NOT_FOUND/);
});

test('그래프가 완전하면 PASS한다', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'lovetree-preflight-ok-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await mkdir(join(dir, 'server'));
  await writeFile(join(dir, 'server', 'index.js'), "import './dep.js';\n");
  await writeFile(join(dir, 'server', 'dep.js'), 'export const value = 1;\n');
  const result = runPreflight(dir);
  assert.equal(result.status, 0, `${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /LOVETREE_IMPORT_PREFLIGHT=PASS/);
});

test('install.sh는 사전점검을 유닛 설치 이전에 실행하고 실패 시 중단한다', async () => {
  const script = await readFile(installShPath, 'utf8');
  assert.match(script, /install -m 0644 "\$here\/preflight_imports\.mjs" "\$app\/preflight_imports\.mjs"/);
  assert.match(script, /env -i "\$node_bin" preflight_imports\.mjs \.\/server\/index\.js/);
  assert.match(script, /fail IMPORT_PREFLIGHT_FAILED/);
  // 사전점검은 npm ci 뒤, systemd 유닛 설치 전이어야 재시작 루프로 이어지지 않는다.
  assert.ok(script.indexOf('preflight_imports.mjs ./server/index.js') > script.indexOf('npm ci --omit=dev'));
  assert.ok(script.indexOf('preflight_imports.mjs ./server/index.js') < script.indexOf('/etc/systemd/system/$unit'));
  // 과거 사고의 근원: 서버가 읽는 검증 규칙 파일이 원본에 없으면 복사 전에 멈춘다.
  // #1924(2) 이후 정본은 public/v41/domain.mjs이고 src/domain.js는 그 이름을 잇는 다리다.
  assert.match(script, /\[\[ -f "\$source_root\/server\/index\.js" && -f "\$source_root\/public\/v41\/domain\.mjs" && -f "\$source_root\/src\/domain\.js"/);
});

test('server/의 정적 import 그래프는 install.sh가 복사하는 파일 안에서 모두 풀린다(#695)', async (t) => {
  // install.sh가 옮기는 목록을 스크립트에서 그대로 읽는다 — 설치 목록이 늘면 이 시험도 따라간다.
  const script = await readFile(installShPath, 'utf8');
  const singleFiles = [...script.matchAll(/install -m 0644 "\$source_root\/([^"]+)"/g)].map((m) => m[1]);
  assert.ok(/cp -a "\$source_root\/server" "\$app\/server"/.test(script), 'server/ 디렉터리는 통째로 복사된다');
  assert.ok(singleFiles.includes('src/domain.js'), 'src/domain.js는 서버·화면 한 벌로 복사된다');
  assert.ok(singleFiles.includes('public/v41/domain.mjs'), 'public/v41/domain.mjs가 검증 규칙 정본이다(#1924 2번) — 설치 파일에 있어야 한다');
  assert.ok(singleFiles.includes('public/v41/local-date.mjs') && singleFiles.includes('public/v41/local-date.js'), '정본이 읽는 지역 날짜 규칙도 함께 설치된다');
  assert.ok(singleFiles.includes('public/v41/account-email-format.mjs'), '계정 메일 표시 모듈을 설치해야 한다');
  assert.ok(singleFiles.includes('public/v41/i18n/index.mjs') && singleFiles.includes('public/v41/i18n/core.js') && singleFiles.includes('public/v41/i18n/ko.mjs') && singleFiles.includes('public/v41/i18n/en.mjs'), '계정 메일 표시가 읽는 i18n 실행 파일도 함께 설치된다(#790)');
  assert.ok(singleFiles.includes('tools/accounts-recent.mjs'), '계정 최근 목록 도구를 설치해야 한다');
  assert.ok(singleFiles.includes('public/v41/auto-title.mjs'), '정본이 읽는 자동 제목 규칙도 함께 설치된다');
  assert.ok(singleFiles.includes('public/v41/tags.mjs'), 'public/v41/tags.mjs는 태그 판정 한 벌(#695) — 누락되면 운영 설치가 preflight에서 멈춘다');
  assert.ok(singleFiles.includes('public/v41/public-thumbnail.mjs'), 'public/v41/public-thumbnail.mjs는 공개 썸네일 판정 한 벌 — 설치 파일에 있어야 한다');
  assert.ok(singleFiles.includes('public/v41/youtube-id.mjs'), 'public/v41/youtube-id.mjs는 YouTube 표지 URL 판정 한 벌 — 설치 파일에 있어야 한다');

  const dir = await mkdtemp(join(tmpdir(), 'lovetree-install-graph-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  // install.sh의 복사 행을 그대로 옮긴다: server/는 통째로, 나머지는 install 행 경로 그대로.
  await cp(join(repoRoot, 'server'), join(dir, 'server'), { recursive: true });
  for (const file of singleFiles) {
    await mkdir(dirname(join(dir, file)), { recursive: true });
    await copyFile(join(repoRoot, file), join(dir, file));
  }
  // 운영 설치의 npm ci에 해당하는 의존성 — 저장소의 node_modules를 가리킨다.
  await symlink(join(repoRoot, 'node_modules'), join(dir, 'node_modules'), 'junction').catch(async () => {
    await symlink(join(repoRoot, 'node_modules'), join(dir, 'node_modules'), 'dir');
  });
  // check_config·preflight도 설치 때와 같은 자리에 둔다(그래프와 무관하지만 설치 모양을 맞춘다).
  await copyFile(join(dirname(installShPath), 'check_config.mjs'), join(dir, 'check_config.mjs'));
  await copyFile(preflight, join(dir, 'preflight_imports.mjs'));
  const result = runPreflight(dir);
  assert.equal(result.status, 0, `설치 목록대로 옮겼는데 import 그래프가 풀리지 않는다: ${result.stdout}\n${result.stderr}`);
  assert.match(result.stdout, /LOVETREE_IMPORT_PREFLIGHT=PASS/);
  const toolResult = runPreflight(dir, './tools/accounts-recent.mjs');
  assert.equal(toolResult.status, 0, `설치된 계정 최근 목록 도구 import 검사 실패: ${toolResult.stdout}\n${toolResult.stderr}`);
  assert.match(toolResult.stdout, /LOVETREE_IMPORT_PREFLIGHT=PASS/);

});

// #2369: 밤 일괄 처리 타이머(02:30)와 서비스(flock), install.sh 설치 줄이 함께 있다.
test('#2369 밤 자동 태그 타이머와 서비스, 설치 줄이 있다', async () => {
  const script = await readFile(installShPath, 'utf8');
  assert.match(script, /auto_tags_unit=lovetree-video-auto-tags\.service/);
  assert.match(script, /auto_tags_timer=lovetree-video-auto-tags\.timer/);
  assert.match(script, /install -m 0644 "\$here\/\$auto_tags_unit" "\/etc\/systemd\/system\/\$auto_tags_unit"/);
  assert.match(script, /install -m 0644 "\$here\/\$auto_tags_timer" "\/etc\/systemd\/system\/\$auto_tags_timer"/);
  const timer = await readFile(new URL('../deploy/host-com2/lovetree-api/lovetree-video-auto-tags.timer', import.meta.url), 'utf8');
  assert.match(timer, /OnCalendar=\*-\*-\* 02:30:00/);
  assert.match(timer, /Unit=lovetree-video-auto-tags\.service/);
  const service = await readFile(new URL('../deploy/host-com2/lovetree-api/lovetree-video-auto-tags.service', import.meta.url), 'utf8');
  assert.match(service, /ExecStart=\/usr\/bin\/flock -n .*server\/run-video-auto-tags\.js/);
  assert.match(service, /Type=oneshot/);
});
