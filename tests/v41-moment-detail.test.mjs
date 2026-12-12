// #394 1·3번: 순간 상세 창 — 열기 전 목록 순서 그대로 앞·뒤 이동, 자동 기본 문구 숨김.
// 궤도 화면은 DOM 시험이 어려우므로(vite 그림자 루트) 소스 계약으로 고정하고,
// 제목 규칙 계산은 v41/moment-list.js의 순수 시험(v41-moment-list)이 함께 보증한다.
// #2631: 위 줄은 ← N/전체 → 자리 표시로 바뀌고("처음/마지막 순간" 문구 제거), 제목은 두 줄 고정 칸을 쓴다.
// 보이는 동작(재생 요청·앞뒤 이동·마음 한마디 저장·제목 높이 고정)은 v41-moment-detail-2230의 화면 시험이 맡는다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const read = file => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const ORBIT = read('src/views/orbit.js');

test('상세 창에 앞·뒤 화살표가 있고 순서는 열기 전 목록 순서(listRows)를 그대로 쓴다', () => {
  assert.match(ORBIT, /data-do="prev"/);
  assert.match(ORBIT, /data-do="next"/);
  assert.match(ORBIT, /moment\.detail\.prev/);
  assert.match(ORBIT, /moment\.detail\.next/);
  assert.match(ORBIT, /const order=listRows\(\),at=order\.findIndex\(x=>x\.key===c\.key\),hasNav=at>=0&&order\.length>1/);
  assert.match(ORBIT, /function stepDetail\(dir\)\{const order=listRows\(\);const at=order\.findIndex\(x=>x\.key===detailMoment\?\.key\);const next=order\[at\+dir\];if\(!next\)return;renderDetail\(next\)/);
});

test('끝에서는 화살표가 흐려지고 위 줄 자리 표시(N / 전체)를 보인다', () => {
  assert.match(ORBIT, /const atStart=hasNav&&at===0,atEnd=hasNav&&at===order\.length-1/);
  assert.match(ORBIT, /\$\{atStart\?' disabled':''\}/);
  assert.match(ORBIT, /\$\{atEnd\?' disabled':''\}/);
  assert.match(ORBIT, /detail-pos/);
  assert.match(ORBIT, /\$\{at\+1\} \/ \$\{order\.length\}/);
  const detail = ORBIT.slice(ORBIT.indexOf('function renderDetail'), ORBIT.indexOf('function index('));
  assert.doesNotMatch(detail, /detail-nav-note/);
});

test('키보드 화살표와 모바일 옆으로 밀기도 앞·뒤로 옮긴다', () => {
  assert.match(ORBIT, /e\.key==='ArrowLeft'/);
  assert.match(ORBIT, /e\.key==='ArrowRight'/);
  assert.match(ORBIT, /touchstart'.*?passive:true/s);
  assert.match(ORBIT, /Math\.abs\(dx\)>48&&Math\.abs\(dx\)>Math\.abs\(dy\)\*1\.5/);
  assert.match(ORBIT, /stepDetail\(dx<0\?1:-1\)/);
});

test('상세 창 제목은 자동 기본 문구를 표시하지 않는다(정리 화면과 같은 규칙)', () => {
  // 큰 제목은 momentHeadTitle 한 벌로 정한다 — mainOf(자동 문구 대체)를 상세 창에 쓰지 않는다.
  assert.match(ORBIT, /const head=momentHeadTitle\(c,titleMode\);/);
  assert.match(ORBIT, /<h2 class="detail-title" title=/);
  // 마음 한마디가 제목이 된 순간(memoAsMain)은 아래 칸에 같은 글을 되풀이하지 않는다.
  assert.match(ORBIT, /head\.memoAsMain/);
  // 상세 창 안에서는 자동 문구 대체가 없어야 한다(head가 빈 제목이면 비워 둔다).
  const detail = ORBIT.slice(ORBIT.indexOf('function renderDetail'), ORBIT.indexOf('function index('));
  assert.doesNotMatch(detail, /<h2>\$\{esc\(mainOf/);
});

test('상세 창의 작은 영상 제목 줄도 한 벌(head.sub)에서 온다', () => {
  const detail = ORBIT.slice(ORBIT.indexOf('function renderDetail'), ORBIT.indexOf('function index('));
  assert.match(detail, /head\.sub\?`<span class="videoTitle">/);
  assert.doesNotMatch(detail, /\$\{subMarkup\(c\)\}/);
});
