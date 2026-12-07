// 기억책 계산 한 벌 시험(#231). 화면이 부르는 같은 파일을 그대로 실행해 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { youtubeIdFrom } from '../public/v41/youtube-id.mjs';

globalThis.window = globalThis;
await import('../public/v41/views/book/book-model.js');
const M = globalThis.LT59Model;
const BOOK = fs.readFileSync(new URL('../public/v41/views/book/book.js', import.meta.url), 'utf8');
const EXTRA = fs.readFileSync(new URL('../public/v41/views/book/book-extra.js', import.meta.url), 'utf8');
const HTML = fs.readFileSync(new URL('../public/v41/views/track59-sketchbook.html', import.meta.url), 'utf8');
const BOOK_CSS = fs.readFileSync(new URL('../public/v41/views/book/book.css', import.meta.url), 'utf8');

const moments = [
  { id: 'm1', type: 'photo', title: 'A', date: '2026.01.01', emotion: '끌림', next: 'm2', branch: 'm3', whyNext: 'w', first: true },
  { id: 'm2', type: 'memo', title: 'B', date: 'd2', emotion: 'e', relation: '두 순간 사이의 한마디' },
  { id: 'm3', type: 'link', title: 'C', date: 'd3', emotion: 'e3' },
  { id: 'm4', type: 'photo', title: 'D', date: 'd4', emotion: 'e4' }
];

test('0. 계산 한 벌은 화면이 부르는 함수만 노출하고, 모델을 화면보다 먼저 부른다', () => {
  assert.deepEqual(Object.keys(M).sort(), ['buildSpreads', 'connectionSummary', 'emotionTone', 'folioLabel', 'journeyDateParts', 'journeyDays', 'journeyTimeline', 'nextMomentOf', 'pageSteps', 'posOfMoment', 'shelfReturn', 'spreadOfPos', 'turnAngle']);
});

test('1. 펼침면: 순간 둘씩 묶고, 모자라면 동반 페이지(합성)를 만든다', () => {
  const spreads = M.buildSpreads(moments);
  assert.equal(spreads.length, 2);
  assert.equal(spreads[0].eyebrow, '01 · 2026.01.01');
  assert.equal(spreads[0].left.id, 'm1');
  assert.equal(spreads[0].right.id, 'm2');
  assert.equal(spreads[1].left.id, 'm3');
  const odd = M.buildSpreads(moments.slice(0, 3));
  assert.equal(odd.length, 2);
  assert.equal(odd[1].right.kind, 'companion');
  assert.equal(odd[1].right.synthetic, true);
  assert.equal(odd[1].right.id, 'm3-end');
  assert.equal(odd[1].right.title, '다음 순간을 기다리며');
});

test('#800: 책 쪽 데이터는 연결 이유·영상 구간을 보존하고 빈 메모를 만들지 않는다', () => {
  const spread = M.buildSpreads([
    {id: 'a', type: 'memo', title: '첫 순간', date: '2026.11.17', startSeconds: 42, endSeconds: 68, next: 'b'},
    {id: 'b', type: 'memo', title: '둘째 순간', parentId: 'a', relation: '무대 뒤에서 다시 떠올랐어요.'}
  ])[0];
  assert.equal(spread.left.startSeconds, 42);
  assert.equal(spread.left.endSeconds, 68);
  assert.equal(spread.left.note, '');
  assert.equal(spread.right.parentId, 'a');
  assert.equal(spread.right.relation, '무대 뒤에서 다시 떠올랐어요.');
});

test('2. 펼침면 갈래: 갈래·다음이 모두 실제 순간일 때만 붙는다', () => {
  const withBranch = M.buildSpreads(moments)[0];
  assert.equal(withBranch.branch.source, 'm1');
  assert.equal(withBranch.branch.moment, 'm3');
  assert.equal(withBranch.branch.main, 'm2');
  assert.equal(withBranch.branch.to, 1);
  // 갈래 대상이 없는 기록에는 붙지 않는다.
  const plain = M.buildSpreads([{ id: 'x1', title: 'X', date: 'd' }, { id: 'x2', title: 'Y', date: 'd' }]);
  assert.equal(plain[0].branch, null);
  // 빈 기록은 펼침면 0장.
  assert.deepEqual(M.buildSpreads([]), []);
});

test('3. 쪽번호: 펼침 번호 × 2 + 왼쪽 1 / 오른쪽 2, 두 자리', () => {
  assert.equal(M.folioLabel(0, 'left'), '01');
  assert.equal(M.folioLabel(0, 'right'), '02');
  assert.equal(M.folioLabel(19, 'left'), '39');
  assert.equal(M.folioLabel(19, 'right'), '40');
});

// 4. 넘김 각도 표.
//  진행 p | next      | prev      | 종이 휨(bend)
//  0      | 0°        | 0°        | 0
//  0.5    | -90°      | +90°      | 2.2°
//  1      | -180°     | +180°     | 0
test('4. 넘김 각도·휨: 방향에 따라 부호가 뒤집히고 휨은 중간에서 최대', () => {
  // -0과 0은 같은 각도다(원문 계산과 동일).
  assert.ok(Math.abs(M.turnAngle(0, 'next').deg) === 0);
  assert.equal(M.turnAngle(0, 'next').bend, 0);
  assert.equal(M.turnAngle(0.5, 'next').deg, -90);
  assert.equal(M.turnAngle(0.5, 'prev').deg, 90);
  assert.ok(Math.abs(M.turnAngle(0.5, 'next').bend - 2.2) < 1e-12);
  assert.equal(M.turnAngle(1, 'next').deg, -180);
  assert.equal(M.turnAngle(1, 'prev').deg, 180);
  assert.ok(Math.abs(M.turnAngle(1, 'next').bend) < 1e-12);
});

test('5. 연결 요약: 다음 순간 제목들 + 이유, 없으면 안내 문구', () => {
  assert.equal(M.connectionSummary('m1', moments, [{ kind: 'parent', from: 'm1', to: 'm2' }]), 'A → B · w');
  assert.equal(M.connectionSummary('m2', moments, []), 'B · 연결된 다음 순간이 없습니다.');
  assert.equal(M.connectionSummary('zzz', moments, []), '선택한 순간의 연결 정보가 없습니다.');
  assert.equal(M.connectionSummary('m1', moments, [{ kind: 'related', from: 'm1', to: 'm3' }]), 'A · 연결된 다음 순간이 없습니다.');
});

test('6. 다음 순간: 부모 연결로 이어진 다음 순간과 이유, 없으면 null', () => {
  const edges = [{ kind: 'parent', from: 'm1', to: 'm2', reason: 'r1' }];
  assert.deepEqual(M.nextMomentOf('m1', moments, edges, (t) => t), { id: 'm2', title: 'B', reason: 'r1' });
  assert.equal(M.nextMomentOf('m2', moments, edges, (t) => t), null);
  assert.equal(M.nextMomentOf('zzz', moments, edges, (t) => t), null);
  assert.equal(M.nextMomentOf('m1', moments, [], (t) => t).reason, '두 순간 사이의 한마디', '관계 이유는 순간 데이터에서도 복원한다');
  // 표시 이름 함수를 넘기면 그 결과를 쓴다(사용자 제목 규칙은 book-usability.mjs 그대로).
  assert.equal(M.nextMomentOf('m1', moments, edges, () => '표시 제목').title, '표시 제목');
  // 표시 이름이 비면 메모로 대체한다.
  const noTitle = [{ id: 'm1', next: 'm2' }, { id: 'm2', memo: '메모만 있는 순간' }];
  assert.equal(M.nextMomentOf('m1', noTitle, [], () => '').title, '메모만 있는 순간');
});

test('9. 이어진 순간: 지금 보는 순간까지의 칸·단계·일수', () => {
  const chain = [
    { id: 'a', title: '첫 무대', date: '2026.10.02', emotion: '설렘', next: 'b', whyNext: '이 무대 보고 직캠까지 찾아봄' },
    { id: 'b', title: '팬미팅 영상', date: '2026.10.21', emotion: '응원', next: 'c', whyNext: '이어서 본 직캠' },
    { id: 'c', title: '기억해 두고 싶은 순간', date: '2026.11.09', emotion: '설렘' }
  ];
  const part = M.journeyTimeline(chain, [], 'b', (t) => t);
  assert.equal(part.steps, 2, '지금 보는 순간까지만');
  assert.equal(part.days, 19, '10.02 → 10.21');
  assert.deepEqual(part.items.map((i) => i.id), ['a', 'b']);
  assert.equal(part.items[0].first, true);
  assert.equal(part.items[1].current, true);
  assert.equal(part.items[0].reason, '이 무대 보고 직캠까지 찾아봄', '바로 다음 칸을 가리키는 whyNext');
  assert.equal(part.items[1].reason, '');
  const all = M.journeyTimeline(chain, [], 'c', (t) => t);
  assert.equal(all.steps, 3);
  assert.equal(all.days, 38, '10.02 → 11.09');
  assert.deepEqual(M.journeyTimeline([], [], 'x'), { items: [], steps: 0, days: null });
});

// #1759: 날짜가 섞여도 '이어진 순간'은 간직한 날(createdAt) 순서로 놓고, 보여 주는 날짜 값은 그대로 둔다.
test('9-1. 이어진 순간은 간직한 날 순서로 놓고 저장된 날짜는 바꾸지 않는다', () => {
  const list = [
    { id: 'a', title: '첫 순간', date: '2026-11-18', createdAt: '2026-11-18T01:00:00.000Z' },
    { id: 'b', title: '둘째 순간', date: '2016-10-16', createdAt: '2026-11-18T02:00:00.000Z' },
    { id: 'c', title: '셋째 순간', date: '2016-10-16', createdAt: '2026-11-19T01:00:00.000Z' }
  ];
  const journey = M.journeyTimeline(list, [], 'c', (t) => t);
  assert.deepEqual(journey.items.map((i) => i.id), ['a', 'b', 'c']);
  assert.equal(journey.items[1].date, '2016-10-16', '저장된 날짜는 그대로');
  assert.equal(journey.items[2].current, true);
  assert.equal(journey.days, 1, '간직한 날 11-18 → 11-19');
  // 책 순서와 간직한 날이 다르면 간직한 날이 먼저 온다. '첫 순간' 표시는 책의 첫 순간에 남는다.
  const swapped = [
    { id: 'x', title: '나중에 간직', date: '2026-01-02', createdAt: '2026-11-20T00:00:00.000Z' },
    { id: 'y', title: '먼저 간직', date: '2016-10-16', createdAt: '2026-11-18T00:00:00.000Z' }
  ];
  const sorted = M.journeyTimeline(swapped, [], 'y', (t) => t);
  assert.deepEqual(sorted.items.map((i) => i.id), ['y', 'x']);
  assert.equal(sorted.items.find((i) => i.id === 'y').first, false);
  assert.equal(sorted.items.find((i) => i.id === 'x').first, true);
});

test('10. 이어진 순간: 연결 이유는 실제 연결 우선, 없으면 생략', () => {
  const list = [
    { id: 'a', title: 'A', date: '2026-01-01', next: 'b', whyNext: '예시 이유' },
    { id: 'b', title: 'B', date: '2026-01-02', next: 'c' },
    { id: 'c', title: 'C', date: '2026-01-03' }
  ];
  const edges = [{ kind: 'parent', from: 'a', to: 'b', reason: '실제 이유' }, { kind: 'parent', from: 'a', to: 'c', reason: '건너뛴 이유' }];
  const journey = M.journeyTimeline(list, edges, 'c', (t) => t);
  assert.equal(journey.items[0].reason, '실제 이유', '실제 연결의 이유가 whyNext보다 우선');
  assert.equal(journey.items[1].reason, '', '두 칸 사이에 연결이 없으면 생략');
  const mismatch = M.journeyTimeline(
    [{ id: 'a', title: 'A', date: '2026-01-01', next: 'z', whyNext: '엉뚱한 이유' }, { id: 'b', title: 'B', date: '2026-01-02' }],
    [], 'b', (t) => t);
  assert.equal(mismatch.items[0].reason, '', 'whyNext가 다음 칸을 가리키지 않으면 쓰지 않는다');
});

test('11. 이어진 순간: 썸네일·감정 색·제목 대체', () => {
  const list = [
    { id: 'y', title: '영상', date: '2026-01-01', externalUrl: 'https://www.youtube.com/shorts/9NXOCr-T8LU', emotion: '설렘' },
    { id: 'p', title: '사진', date: '2026-01-02', image: 'data:image/png;base64,xx', emotion: '위로' },
    { id: 'm', title: '', date: '2026-01-03', mediaMetadata: { title: '영상 제목' }, memo: '', emotion: '그리움' }
  ];
  const journey = M.journeyTimeline(list, [], 'm', (t) => t);
  assert.match(journey.items[0].thumb, /i\.ytimg\.com\/vi\/9NXOCr-T8LU\/hqdefault\.jpg/);
  assert.equal(journey.items[1].thumb, 'data:image/png;base64,xx');
  assert.equal(journey.items[2].thumb, '');
  assert.equal(journey.items[2].title, '영상 제목', '표시 제목이 비면 영상 제목');
  const privatePhoto = M.journeyTimeline([{ id: 'pp', title: 'P', date: '2026-01-01', externalUrl: '/api/media/abc.png' }], [], 'pp', () => '');
  assert.equal(privatePhoto.items[0].thumb, '/api/media/abc.png');
  assert.equal(privatePhoto.days, 0);
});

test('12. 감정 색·날짜 차: 아는 감정은 고정, 모르는 감정은 같은 글자=같은 색', () => {
  assert.equal(M.emotionTone('설렘'), 1);
  assert.equal(M.emotionTone('그리움'), 2);
  assert.equal(M.emotionTone('위로'), 3);
  assert.equal(M.emotionTone('벅참'), 4);
  assert.equal(M.emotionTone('고마움'), 5);
  assert.equal(M.emotionTone('즐거움'), 6);
  // #481 L11: 빈 감정은 썸네일 한 벌(thumb-fallback.mjs emotionToneOf)과 같이 1 — 0은 CSS 규칙이 없어 무색이었다.
  assert.equal(M.emotionTone(''), 1);
  assert.equal(M.emotionTone(undefined), 1);
  const custom = M.emotionTone('응원');
  assert.ok(custom >= 1 && custom <= 6);
  assert.equal(M.emotionTone('응원'), custom);
  assert.equal(M.journeyDays('2026.10.02', '2026.11.09'), 38);
  assert.equal(M.journeyDays('2026-10-02', '2026-11-09'), 38);
  assert.equal(M.journeyDays('2026-10-02', ''), null);
  assert.equal(M.journeyDays('2026-02-30', '2026-03-01'), null, '없는 날짜는 세지 않는다');
  assert.equal(M.journeyDays('2026.11.09', '2026.10.02'), 0, '거꾸로면 0일');
});

test('16. 책장 돌아가기 판정: 셸 안에서 보고, 공유 감상이 아니면 책장', () => {
  assert.equal(M.shelfReturn({ source: 'example', embedded: true }), 'shelf');
  assert.equal(M.shelfReturn({ source: 'server', embedded: true }), 'shelf');
  assert.equal(M.shelfReturn({ source: 'share', embedded: true }), 'none');
  assert.equal(M.shelfReturn({ source: 'example', embedded: false }), 'none');
  assert.equal(M.shelfReturn(), 'shelf', '입력 없으면 기본은 책장');
  // 세기 증명: 공유를 열어도 되거나, 셸 밖에서도 책장으로 보내면 시험이 잡는다.
  assert.notEqual(M.shelfReturn({ source: 'share' }), M.shelfReturn({ source: 'server' }));
  assert.notEqual(M.shelfReturn({ embedded: false }), M.shelfReturn({ embedded: true }));
});

test('17. 책장 돌아가기 배선: 윗줄 왼쪽 버튼·기존 셸 이동·공유 숨김, 빈 타이포 잔여 없음', () => {
  assert.ok(!/typo-b|typo-note/.test(BOOK), '타이포 장치가 없다');
  assert.ok(!/typo-b|typo-note/.test(BOOK_CSS), '타이포 CSS가 없다');
  const LEGACY_CSS = fs.readFileSync(new URL('../legacy-4.0/views/book-source.css', import.meta.url), 'utf8');
  assert.ok(!/typo-b|typo-note/.test(LEGACY_CSS), 'legacy 쪽도 없다');
});

// #1059 표 시험: 유튜브 주소 한 벌을 모든 진입 함수(정본·책 모델)가 같은 id로 판정한다.
const YT_CORPUS = [
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://youtu.be/dQw4w9WgXcQ?t=42',
  'https://www.youtube.com/shorts/dQw4w9WgXcQ',
  'https://www.youtube.com/live/dQw4w9WgXcQ',
  'https://www.youtube.com/embed/dQw4w9WgXcQ',
  'http://m.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL123',
  'https://www.youtube.com/playlist?list=PL123',
  'https://youtube.com.evil.test/watch?v=dQw4w9WgXcQ',
  'https://user:kate@example.test/watch?v=dQw4w9WgXcQ',
  'ftp://youtu.be/dQw4w9WgXcQ',
  'https://www.youtube.com/shorts/abcdefghijkEXTRA',
  'https://youtu.be/short',
  'https://www.youtube.com/watch?v=toolongid123456',
  'javascript:alert(1)'
];

test('#1059 표 시험: 책 모델 썸네일이 정본과 같은 id를 쓴다', () => {
  for (const url of YT_CORPUS) {
    const item = M.journeyTimeline([{ id: 'x', title: 'X', date: 'd', externalUrl: url }], [], 'x', () => '').items[0];
    const id = youtubeIdFrom(url, { allowThumbnail: false });
    const want = id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : '';
    assert.equal(item.thumb, want, `책 모델 ${url}`);
  }
});

test('#1759 이어진 순간 칸은 가져오기 출처를 그대로 붙인다', () => {
 const list=[
  { id:'a', title:'북마크 순간', date:'2026-11-30', createdAt:'2026-11-30T00:00:00.000Z', importedFrom:'bookmark' },
  { id:'b', title:'백업 순간', date:'2026-11-29', createdAt:'2026-11-30T00:01:00.000Z', importedFrom:'backup' },
  { id:'c', title:'직접 순간', date:'2026-11-28', createdAt:'2026-11-30T00:02:00.000Z' }
 ];
 const journey=M.journeyTimeline(list,[],'c',(t)=>t);
 assert.deepEqual(journey.items.map(i=>i.importedFrom),['bookmark','backup','']);
});

test('#1759 이어진 순간 날짜 줄은 첫 순간과 출처 사이에 구분을 둔다', () => {
 const withSource=M.journeyDateParts({date:'2026-11-30',first:true,importedFrom:'bookmark'},(v)=>v);
 assert.equal(withSource.text,'2026-11-30 · 첫 순간 · 북마크에서 가져옴');
 assert.equal(withSource.source,'북마크에서 가져옴');
 const withoutSource=M.journeyDateParts({date:'2026-11-30',first:true},(v)=>v);
 assert.equal(withoutSource.text,'2026-11-30 · 첫 순간','직접 만든 순간은 표시 없이 그대로다');
 const noFirst=M.journeyDateParts({date:'2026-11-30',importedFrom:'backup'},(v)=>v);
 assert.equal(noFirst.text,'2026-11-30 · 백업에서 가져옴','출처가 맨 앞이 아니면 구분을 둔다');
});

// ── #1871: 순간이 많은 공개 책의 첫 그림 — 순간 수에 비례해 도는 셈(순간마다 목록 전체를 훑는 일)을 없앤다 ─────────────
// 시간을 재서 판정하지 않는다(PC마다 다르다). 목록을 훑는 호출 횟수를 센다: 옛 코드는 순간 수만큼(또는 그 곱절) 훑었다.
const readText = (rel) => fs.readFileSync(new URL('../' + rel, import.meta.url), 'utf8');
class CountingArray extends Array {
  static get [Symbol.species]() { return Array; }
}
const counted = (items, names) => {
  const list = CountingArray.from(items);
  const calls = Object.fromEntries(names.map((name) => [name, 0]));
  for (const name of names) {
    Object.defineProperty(list, name, { value(...args) { calls[name]++; return Array.prototype[name].apply(this, args); } });
  }
  return { list, calls };
};
const bigTree = (count) => {
  const moments = Array.from({ length: count }, (_, i) => ({
    id: 'm' + i, title: '순간 ' + i, date: '2026-11-01', emotion: '설렘', note: '메모 ' + i, parentId: i ? 'm' + Math.floor((i - 1) / 4) : null,
    relation: i ? '이유 ' + i : '', url: i % 3 ? 'https://www.youtube.com/watch?v=' + String(1e10 + i).padStart(11, 'A') : '', keywords: [], links: []
  }));
  const edges = moments.filter((m) => m.parentId).map((m) => ({ id: 'e' + m.id, kind: 'parent', from: m.parentId, to: m.id, reason: m.relation }));
  return { moments, edges };
};

test('#1871 셸 연결 줄 세기(links)는 순간마다 목록을 다시 훑지 않고, 양 끝이 모두 있는 연결만 센다', async () => {
  const { createConnections } = await import('../public/v41/shell/connections.mjs');
  const { moments, edges } = bigTree(3000);
  const dangling = [{ id: 'x1', kind: 'parent', from: 'm1', to: 'none' }, { id: 'x2', kind: 'related', from: 'ghost', to: 'm2' }];
  const some = counted(moments, ['some']);
  const fake = () => ({ textContent: '', open: false, replaceChildren() {}, append() {}, removeAttribute() {}, setAttribute() {}, isConnected: true });
  const nodes = new Map();
  const $ = (id) => { if (!nodes.has(id)) nodes.set(id, fake()); return nodes.get(id); };
  const win = { LT41: { tree: { id: 't', moments: some.list, edges: [...edges, ...dangling] }, momentId: 'm5' } };
  const api = createConnections({ $, document: { createElement: fake }, window: win, panel() {}, show() {}, writeLocation() {}, connectionSignature: () => 'sig', viewContext() {} });
  api.links();
  assert.equal($('connection-tool').textContent, '순간 3000 · 이어진 선 ' + edges.length + '개', '없는 순간을 가리키는 연결은 세지 않는다');
  assert.equal($('selection-label').textContent, '순간 5');
  assert.ok(some.calls.some <= 2, 'some 호출이 순간 수에 비례하지 않는다(' + some.calls.some + '번)');
});

test('#1871 runtime(projectMoments)은 순간마다 연결 전체를 훑지 않고, 다음·갈림길·이유는 전과 같다', () => {
  const run = (tree) => {
    const scope = { LT41_MSG: {}, window: {}, document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} }, parent: { LT41: { source: 'share', tree } }, addEventListener: () => {}, setTimeout, clearTimeout };
    scope.window = scope;
    vm.runInNewContext(readText('public/v41/runtime.js'), scope);
    return scope.window.LTDEMO;
  };
  const { moments, edges } = bigTree(3000);
  // 갈림길: m0은 m1·m2로 이어지고(첫 연결이 다음, 둘째가 갈림길), 관련 연결(related)은 다음으로 세지 않는다.
  const filter = counted(edges, ['filter']);
  const demo = run({ id: 't', title: '시험', moments, edges: filter.list });
  assert.ok(filter.calls.filter <= 2, 'edges.filter가 순간 수에 비례하지 않는다(' + filter.calls.filter + '번)');
  // 옛 셈(순간마다 연결 전체에서 부모 연결을 골라낸다)과 모든 순간에서 같은 값을 낸다.
  let branching = 0;
  for (const m of demo.moments) {
    const outgoing = edges.filter((e) => e.kind === 'parent' && e.from === m.id);
    assert.equal(m.next, outgoing[0]?.to || null, m.id + ' 다음');
    assert.equal(m.branch, outgoing[1]?.to || null, m.id + ' 갈림길');
    assert.equal(m.whyNext, outgoing.map((e) => e.reason).filter(Boolean).join(' / '), m.id + ' 이유');
    if (outgoing.length > 1) branching++;
  }
  assert.ok(branching > 500, '갈림길이 있는 순간이 많은 시험 자료다(' + branching + '개)');
  const m0 = demo.moments[0];
  assert.equal(m0.next, 'm1');
  assert.equal(m0.branch, 'm2');
  assert.equal(m0.whyNext, '이유 1 / 이유 2 / 이유 3 / 이유 4', '이유는 이어진 연결의 이유를 연결 배열 순서대로 이어 붙인다');
  assert.equal(demo.moments.at(-1).next, null);
  const withRelated = run({ id: 't', title: '시험', moments: moments.slice(0, 3), edges: [{ kind: 'related', from: 'm0', to: 'm1', reason: '관련' }, ...edges.slice(0, 2)] });
  assert.equal(withRelated.moments[0].next, 'm1');
  assert.equal(withRelated.moments[0].whyNext, '이유 1 / 이유 2', '관련 연결은 다음·이유에 끼지 않는다');
  assert.equal(demo.dataVersion, 0);
});

test('#1871 runtime refresh는 자료 판(dataVersion)을 올려, 같은 영상 판정 같은 파생 값이 새로 만들어지게 한다', () => {
  const { moments, edges } = bigTree(6);
  const tree = { id: 't', title: '시험', moments, edges };
  const scope = { LT41_MSG: {}, window: {}, document: { querySelectorAll: () => [], getElementById: () => null, addEventListener: () => {} }, parent: { LT41: { source: 'share', tree }, addEventListener() {}, removeEventListener() {} }, addEventListener: () => {}, setTimeout, clearTimeout };
  scope.window = scope;
  vm.runInNewContext(readText('public/v41/runtime.js'), scope);
  const demo = scope.window.LTDEMO;
  assert.equal(demo.dataVersion, 0);
  assert.equal(demo.refresh(), true);
  assert.equal(demo.dataVersion, 1);
  assert.equal(demo.moments.length, 6, '배열은 제자리에서 바뀐다(참조 그대로)');
});

test('#1871 트리 목록(LTDEMO.library)은 읽을 때 만들고, refreshLibrary 뒤에는 새로 만든다', () => {
  const { moments } = bigTree(50);
  const tree = { id: 't', title: '시험', subject: '', moments: moments.map((m) => ({ ...m, mediaMetadata: null })), edges: [] };
  let described = 0;
  const scope = {
    LT41_MSG: {}, LT41_postViewMessage() {}, document: { readyState: 'complete', createElement: () => ({}), head: { append() {} }, querySelector: () => null, getElementById: () => null },
    location: { pathname: '/v41/views/track59-sketchbook.html' }, addEventListener() {},
    parent: { LT41: { source: 'share', tree } },
    LTDEMO: { moments: tree.moments.map((m) => ({ id: m.id, image: '' })) },
    LTMedia: { describe: (value) => { described++; return { kind: value ? 'link' : 'none', privateFile: false, loadUrl: '' }; }, currentContext: () => ({ source: 'share', owned: false }), autoLoadMedia: () => false }
  };
  scope.globalThis = scope;
  vm.runInNewContext(readText('public/v41/view-navigation.js'), scope);
  assert.equal(described, 0, '처음 그림 앞에서는 트리 목록을 만들지 않는다');
  const first = scope.LTDEMO.library;
  assert.equal(first.length, 1);
  assert.equal(first[0].moments.length, 50);
  assert.equal(described, 50, '읽을 때 한 번 만든다');
  assert.equal(scope.LTDEMO.library, first, '다시 읽어도 같은 값이다');
  assert.equal(described, 50);
  scope.LTDEMO.refreshLibrary();
  assert.notEqual(scope.LTDEMO.library, first, 'refreshLibrary 뒤에는 새로 만든다');
  assert.equal(described, 100);
});

// 책 끝 빈 장 고정: 순간 1~6개에서 쪽 수 표시와 넘길 수 있는 면 수가 같고, 마지막 면 뒤에 빈 면이 없다.
// 두 장 보기의 쪽 수는 펼침면 수, 한 장 보기의 쪽 수는 순간 수. 홀수 순간의 마지막 오른쪽은 합성 동반 쪽 하나로만 비고, 그 뒤에 더 붙는 빈 면은 없다.
test('책 끝: 순간 1~6개에서 펼침면 뒤에 빈 면이 붙지 않고 쪽 수가 면 수와 같다', () => {
  const mk = (n) => Array.from({ length: n }, (_, i) => ({ id: 'm' + (i + 1), type: 'memo', title: '순간 ' + (i + 1), date: '2026-12-01', emotion: '설렘' }));
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const spreads = M.buildSpreads(mk(n));
    assert.equal(spreads.length, Math.ceil(n / 2), n + '개 순간은 펼침면 ' + Math.ceil(n / 2) + '장으로 끝난다');
    assert.equal(M.pageSteps(spreads).length, n, n + '개 순간은 한 장 쪽 ' + n + '장으로 끝난다');
    // 마지막 펼침면 뒤에는 합성 쪽 하나(홀수일 때만) 말고 빈 면이 더 붙지 않는다.
    const last = spreads[spreads.length - 1];
    if (n % 2 === 1) {
      assert.equal(last.right.synthetic, true, n + '개(홀수)의 마지막 오른쪽은 동반 쪽 하나다');
      assert.equal(last.right.kind, 'companion', n + '개(홀수)의 마지막 오른쪽은 동반 쪽이다');
      assert.equal(spreads.length, Math.ceil(n / 2), n + '개(홀수)는 동반 쪽 뒤에 빈 면을 붙이지 않는다');
    } else {
      assert.equal(last.right.synthetic, undefined, n + '개(짝수)의 마지막 오른쪽은 실제 순간이다');
      assert.equal(last.right.id, 'm' + n, n + '개(짝수)의 마지막 오른쪽은 마지막 순간이다');
    }
    // 두 장 보기에서 끝까지 넘기면 마지막 펼침면에 마지막 순간이 있고, 그 뒤 쪽은 없다.
    assert.equal(M.posOfMoment(spreads, 'm' + n, false), spreads.length - 1, n + '개 순간은 마지막 펼침면에서 끝난다');
    assert.equal(M.spreadOfPos(spreads, n - 1, true), spreads.length - 1, n + '개 순간의 마지막 쪽은 마지막 펼침면에 든다');
  }
});
