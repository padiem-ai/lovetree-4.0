// 1.5단계 ④: 내 책장(track32-bookshelf) 두 벌 합치기(#231). 예시 분기 0곳.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = (file) => fs.readFileSync(new URL(`../public/v41/${file}`, import.meta.url), 'utf8');
// 2026-11-09 #231 후속: 스타일·스크립트를 views/shelf/로 나눴다. 화면 한 벌을 확인하도록
// 마크업(HTML)과 옮긴 파일을 합쳐서 본다(검사 강도는 그대로).
const SERVER = [
  read('views/track32-bookshelf.html'),
  read('views/shelf/shelf.css'),
  read('views/shelf/shelf-reader.css'),
  read('views/shelf/shelf-extra.css'),
  read('views/shelf/shelf.js'),
  read('views/shelf/shelf-reader.js'),
  read('views/shelf/shelf-model.mjs')
].join('\n');

test('design/views/에 화면 사본이 없다(한 벌만 남았다)', () => {
  assert.equal(fs.existsSync(new URL(`../public/v41/design/views/track32-bookshelf.html`, import.meta.url)), false);
});

test('런타임 한 벌만 부르고 자원 경로는 /v41/ 절대 경로', () => {
  assert.match(SERVER, /src="\/v41\/runtime\.js"/);
  assert.match(SERVER, /src="\/v41\/media-preview\.js"/);
  assert.match(SERVER, /src="\/v41\/view-navigation\.js"/);
  assert.doesNotMatch(SERVER, /shared\.js/);
  const refs = SERVER.match(/(?:src|href)="[^"]+"/g) || [];
  for (const ref of refs) assert.ok(!ref.includes('"../'), ref);
});

test('예시 분기를 남기지 않는다(문구·표시는 실제 기록 판본 하나로 통일)', () => {
  assert.equal((SERVER.match(/LTDEMO\.example/g) || []).length, 0);
  assert.doesNotMatch(SERVER, /source===['"]example['"]/);
});

test('책 목록은 런타임 데이터에서 만들고 표지 이름은 표시 규칙 하나를 쓴다', () => {
  // 2026-11-09: 계산은 shelf-model.mjs로 옮겼다(같은 규칙을 함수에서 확인한다).
  // #327 2부: 책장 순서는 inbox-model.mjs의 shelfOrder(모아둔 순간 맨 앞 고정)를 거친다.
  // #2017: buildShelf 호출 글자 검사 두 줄은 지웠다(시험 보기 옵션을 더하는 리팩터링으로 깨짐 — 소스 글자 검사는 고쳐 맞추지 않는다).
  // 책 목록·표지 계산은 tests/v41-shelf-flow.test.mjs 가 함수 입출력으로 확인한다.
  assert.match(SERVER, /LTTreeName\.displayTreeTitle/);
  assert.match(SERVER, /--lt-cover-1/);
});

test('#212 개선(표지 사진·줄임)이 두 모드 공통 코드로 남는다', () => {
  assert.match(SERVER, /book-cover-media/);
  assert.match(SERVER, /-webkit-line-clamp: 3/);
  assert.match(SERVER, /absolute === 0 \? 1\.06/);
  // 261118: 옆 책 축소 폭지 리팩터링으로 'y: absolute === 0 ? 6 :' 글자 검사는 지웠다(#839 — y 오프셋은 없어졌고 배치는 v41-shelf-flow 실측 표가 잠근다).
});

test('셸 연결(lt41-* 메시지·DOM id)은 그대로다', () => {
  // #1468: 숨겨진 '새 책 만들기' 창(newBookModal)은 지웠다. 셸이 서재를 여는 데 쓰는 나머지 id는 그대로다.
  for (const id of ['shelfRail', 'shelfViewport', 'readerTitle', 'coverTitle']) {
    assert.ok(SERVER.includes(`id="${id}"`), id);
  }
  assert.match(SERVER, /parent\.LT41|LTDEMO\.select/);
});
