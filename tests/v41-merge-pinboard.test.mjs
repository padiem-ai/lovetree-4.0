// 1.5단계 ③: 기억 보드(track58-pinboard) 두 벌 합치기(#231). 예시 분기는 2곳만 남긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(`../public/v41/${file}`, import.meta.url), 'utf8');
// #231 3단계: 화면 고유 스타일·스크립트는 views/board/ 아래 파일이다. 화면+파일을 한 소스로 본다.
const page = read('views/track58-pinboard.html');
const boardFiles = new Set([...page.matchAll(/\b(?:src|href)="\/v41\/(views\/board\/[\w.-]+\.(?:m?js|css))"/g)]
  .map(([, file]) => file));
const SERVER = [page, ...Array.from(boardFiles, read)].join('\n');

test('design/views/에 화면 사본이 없다(한 벌만 남았다)', () => {
  assert.equal(fs.existsSync(new URL(`../public/v41/design/views/track58-pinboard.html`, import.meta.url)), false);
});

test('런타임 한 벌만 부르고 자원 경로는 /v41/ 절대 경로', () => {
  assert.match(SERVER, /src="\/v41\/runtime\.js"/);
  assert.doesNotMatch(SERVER, /shared\.js/);
  const refs = SERVER.match(/(?:src|href)="[^"]+"/g) || [];
  for (const ref of refs) assert.ok(!ref.includes('"../'), ref);
});

test('연결은 데이터(LTDEMO.edges)에서 만들고 실제 기록 문구를 기준으로 쓴다', () => {
  assert.match(SERVER, /function\s+projectBoardConnections\(\)\s*\{\s*return\s+LTDEMO\.edges\.map\(/);
  assert.match(SERVER, /let\s+connections\s*=\s*projectBoardConnections\(\);/);
  assert.ok(!SERVER.includes('감상 예시'));
  assert.ok(!SERVER.includes('부모·자식 연결'));
  assert.ok(!SERVER.includes('공개 예시'));
});

test('예시 판본 판단은 한 곳에만 둔다(연결 색이 같은 값을 본다)', () => {
  // #582: 보드에서 줄을 만들거나 지우지 않으므로 지우기 동작·말풍선 단추는 함께 거뒀다.
  const branches = SERVER.match(/LTDEMO\.example/g) || [];
  assert.equal(branches.length, 1);
  // #619-6: 판단은 exampleBoard 한 곳에 두고, 연결 색과 꾸밈 카드 스타일이 같은 값을 본다.
  assert.match(SERVER, /const\s+exampleBoard\s*=\s*LTDEMO\.example;/);
  assert.match(SERVER, /let\s+canEditBoard\s*=\s*exampleBoard\s*\|\|\s*boardSaveEnabled\(\);/);
  assert.match(SERVER, /'cyan'\s*:\s*canEditBoard\s*\?\s*\[\s*'rose',\s*'violet',\s*'cyan',\s*'amber'\s*\]\s*\[\s*Math\.max\(\s*0,\s*moments\.findIndex/);
  assert.doesNotMatch(SERVER, /source\s*===\s*['"]example['"]/);
  assert.ok(!SERVER.includes('deleteConnBubble'), '연결 말풍선 단추는 없다');
});

test('읽기 전용에서는 바꾸지 않는다(정렬 되돌리기도 같은 문구를 쓴다)', () => {
  // 안내 문구는 계산 한 벌(board-model.js)이 갖고, 화면은 그 문구를 그대로 띄운다.
  // #582: 줄 지우기는 사라졌지만 판 자리 바꾸기(끌어 꽂기·정렬 되돌리기)는 같은 가드를 쓴다.
  const MODEL = fs.readFileSync(new URL('../public/v41/views/board/board-model.js', import.meta.url), 'utf8');
  // #790: 문구는 사전(ko)으로 옮겼다 — 키를 쓰고 한국어 값이 그대로인지 본다.
  assert.match(MODEL, /window\.LT41_I18N\?\.t\('board\.readOnlyConnection'\)/);
  const KO = fs.readFileSync(new URL('../public/v41/i18n/ko.mjs', import.meta.url), 'utf8');
  assert.match(KO, /'board\.readOnlyConnection':\s*'읽기 전용에서는 연결을 변경할 수 없어요\.'/);
  assert.match(SERVER, /if\s*\(guard\.blocked\)\s*\{\s*toast\(guard\.message\);/);
  assert.match(SERVER, /LT58Model\.editGuard\(canEditBoard\)/);
  assert.doesNotMatch(SERVER, /LT58Model\.removeConnection/);
});
