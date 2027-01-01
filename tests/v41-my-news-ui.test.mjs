import test from 'node:test';
import assert from 'node:assert/strict';
import {
  newsLineLabel,
  newsAiLabel,
  newsTargetLabel,
  newsDayLabel,
  renderMyNews,
  mountMyNews,
  MY_NEWS_NOT_READY_TEXT,
  MY_NEWS_PANEL_ID,
  discoverLineText,
  memoryNewsLine
} from '../public/v41/my-news.mjs';

// #1098 3단계 — 내 소식 창의 줄 모양·문구·점 숫자 규칙(순수 한 벌). 실제 창 동작은 화면 시험(브라우저)이 잡는다.
// 서버는 줄을 하루(한국 날짜)·종류·대상으로 묶어 최신순으로 내려 준다(#1159) — 화면은 그 순서를 그대로 그린다.

const TREES = [
  { id: 't1', title: '첫 무대', moments: [{ id: 'm1', title: '이어지는 순간' }, { id: 'm2', note: '제목 없는 기록' }] },
  { id: 't2', title: '', subject: '다른 트리', moments: [] }
];

test('줄 이름표 — 같은 순간의 ♡ 5개는 한 줄(♡ 5), 댓글·담기도 같은 모양이다', () => {
  assert.equal(newsLineLabel({ kind: 'heart', count: 5 }), '♡ 5');
  assert.equal(newsLineLabel({ kind: 'comment', count: 2 }), '댓글 2');
  assert.equal(newsLineLabel({ kind: 'favorite', count: 3 }), '담기 3');
  assert.equal(newsLineLabel({ kind: 'heart', count: 1 }), '♡ 1');
});

test('줄 이름표 — 모르는 종류·개수 0은 빈 값(그리지 않는다)', () => {
  assert.equal(newsLineLabel({ kind: 'wow', count: 3 }), '');
  assert.equal(newsLineLabel({ kind: 'heart', count: 0 }), '');
  assert.equal(newsLineLabel({ count: 4 }), '');
  assert.equal(newsLineLabel(null), '');
});

test('AI 명예회원 몫은 구분 이름표로, 0이면 표시하지 않는다(계정 정보는 어디에도 없다)', () => {
  assert.equal(newsAiLabel({ aiCount: 2 }), 'AI 명예회원 2');
  assert.equal(newsAiLabel({ aiCount: 0 }), '');
  assert.equal(newsAiLabel({}), '');
});

test('대상 이름표 — 내 기록에서 트리·순간을 찾아 붙인다. 못 찾으면 빈 값', () => {
  assert.equal(newsTargetLabel({ treeId: 't1' }, TREES), '첫 무대');
  assert.equal(newsTargetLabel({ treeId: 't1', momentId: 'm1' }, TREES), '첫 무대 · 이어지는 순간');
  assert.equal(newsTargetLabel({ treeId: 't1', momentId: 'm2' }, TREES), '첫 무대 · 제목 없는 기록', '제목이 없으면 마음 한마디를 쓴다');
  assert.equal(newsTargetLabel({ treeId: 't1', momentId: '없는 순간' }, TREES), '첫 무대', '지워진 순간은 트리 이름만');
  assert.equal(newsTargetLabel({ treeId: 't2' }, TREES), '다른 트리', '빈 제목은 기록한 대상 이름으로');
  assert.equal(newsTargetLabel({ treeId: '없는 트리' }, TREES), '');
  assert.equal(newsTargetLabel({ treeId: 't1' }, []), '');
});

test('날짜 줄 — 서버의 한국 날짜를 M월 D일로. 올해가 아니면 연도를 앞에 붙인다', () => {
  assert.equal(newsDayLabel('2026-11-22', 2026), '11월 22일');
  assert.equal(newsDayLabel('2026-01-05', 2026), '1월 5일');
  assert.equal(newsDayLabel('2025-12-03', 2026), '2025년 12월 3일');
  assert.equal(newsDayLabel(''), '');
  assert.equal(newsDayLabel('2026-13-40'), '');
  assert.equal(newsDayLabel('11월 22일'), '');
});

test('목록 그리기 — 서버 순서(최신순) 그대로, 하루가 바뀌는 자리에 날짜 줄이 하나씩', () => {
  const year = new Date().getFullYear();      // 해가 바뀌어도 올해의 소식으로 본다
  const html = renderMyNews([
    { day: `${year}-11-22`, kind: 'heart', count: 3, treeId: 't1' },
    { day: `${year}-11-22`, kind: 'comment', count: 1, treeId: 't1', momentId: 'm1', lastBody: '소식이 될 댓글' },
    { day: `${year}-11-21`, kind: 'favorite', count: 2, treeId: 't1' }
  ], { trees: TREES });
  const labels = [...html.matchAll(/class="my-news-label">([^<]+)</g)].map(match => match[1]);
  assert.deepEqual(labels, ['♡ 3', '댓글 1', '담기 2'], '서버가 준 최신순을 그대로 그린다');
  const days = [...html.matchAll(/class="my-news-day">([^<]+)</g)].map(match => match[1]);
  assert.deepEqual(days, ['11월 22일', '11월 21일'], '하루가 바뀌는 자리에만 날짜 줄');
  assert.ok(html.includes('소식이 될 댓글'), '댓글 줄에는 가장 최근 본문이 함께 온다');
  assert.ok(html.includes('첫 무대 · 이어지는 순간'), '대상 이름표');
  assert.ok(html.includes('role="listitem"'), '줄은 목록 항목이다');
});

test('#2547: 소식 줄은 공개 아이디와 남은 사람 수를 쓰고 댓글 목적지를 유지한다', () => {
  const html = renderMyNews([{ kind:'comment', count:6, treeId:'t1', momentId:'m1', shareId:'s1',
    actorHandles:['fan_one','fan_two','fan_three'], otherActorCount:3 }], {trees:TREES});
  assert.match(html, /@fan_one, @fan_two 외 4명/);
  assert.doesNotMatch(html, /@fan_three/);
  assert.match(html, /data-news-comments="s1"/);
  assert.equal((html.match(/<a /g)||[]).length,0,'아이디 목록도 기존 소식 줄 목적지에 속한다');
});

test('#2547 AI 명예회원 표시는 출처와 한 줄에, 공개 아이디 세 개 중 남은 한 명은 인원으로 표시한다', () => {
  const html = renderMyNews([{kind:'comment',count:3,aiCount:1,treeId:'t1',momentId:'m1',lastBody:'본문',
    actorHandles:['fan_one','fan_two','fan_three']}], {trees:TREES});
  assert.match(html,/댓글 3<\/span><span class="my-news-actors">@fan_one, @fan_two 외 1명/);
  assert.match(html,/class="my-news-source">.*이어지는 순간.*class="my-news-ai"/);
  const two = renderMyNews([{kind:'favorite',count:2,treeId:'t1',actorHandles:['fan_one','fan_two']}],{trees:TREES});
  assert.match(two, /@fan_one, @fan_two<\/span>/);
});

test('목록 그리기 — 빈 목록은 안내 한 줄, 알 수 없는 줄은 빠뜨리지 않고 거른다', () => {
  const empty = renderMyNews([]);
  assert.ok(empty.includes('아직 새 소식이 없어요'));
  const html = renderMyNews([
    { day: '2026-11-22', kind: 'like', count: 4, treeId: 't1' },
    { day: '2026-11-22', kind: 'heart', count: 1, aiCount: 1, treeId: 't1' }
  ], { trees: TREES });
  assert.ok(html.includes('♡ 1'));
  assert.ok(html.includes('AI 명예회원 1'), '명예회원 몫은 구분 이름표로');
  assert.ok(!html.includes('like'), '모르는 반응 종류는 소식 줄이 아니다');
});

test('목록 그리기 — 본문·이름표의 특수 문자는 그대로 보이게(스크립트가 아니라 글자로)', () => {
  const html = renderMyNews([{ day: '2026-11-22', kind: 'comment', count: 1, treeId: 't1', lastBody: '<img src=x onerror=alert(1)>안녕' }], { trees: TREES });
  assert.ok(!html.includes('<img src=x'));
  assert.ok(html.includes('&lt;img src=x'));
});

test('창 열기 — 성공하면 목록을 채우고 읽음 표시가 서버에 남았으므로 점을 바로 지운다(0)', async () => {
  const elements = {};
  const $ = id => elements[id] || (elements[id] = { id, innerHTML: '', hidden: true, textContent: '' });
  const panels = [];
  let asked = 0;
  const mount = mountMyNews({
    $,
    showPanel: id => panels.push(id),
    fetchNews: async () => { asked += 1; return { ok: true, lines: [{ day: '2026-11-22', kind: 'heart', count: 5, treeId: 't1' }], lastReadAt: '2026-11-22T09:00:00.000Z' }; },
    fetchCount: async () => 3,
    getTrees: () => TREES,
    onCount: value => { $('account-dot-count').textContent = String(value); }
  });
  assert.equal(await mount.refreshCount(), 3, '점용 숫자 — 안 읽은 줄 수');
  assert.equal($('account-dot-count').textContent, '3');
  const lines = await mount.open();
  assert.deepEqual(lines, [{ day: '2026-11-22', kind: 'heart', count: 5, treeId: 't1' }]);
  assert.equal(asked, 1, '목록 한 번 — 읽음 표시는 이 한 번의 읽기에 서버가 남긴다(#1159)');
  assert.deepEqual(panels, [MY_NEWS_PANEL_ID]);
  assert.ok($('my-news-list').innerHTML.includes('♡ 5'));
  assert.equal($('my-news-error').hidden, true, '성공했으면 안내 줄은 숨는다');
  assert.equal($('account-dot-count').textContent, '0', '창을 열었으므로 점은 바로 사라진다');
  assert.equal(mount.lastCount(), 0);
});

test('#2711 트리 거름 — open({treeId})는 그 트리 줄만 그리고 전체 보기로 되돌린다', async () => {
  const elements = {};
  const $ = id => elements[id] || (elements[id] = { id, innerHTML: '', hidden: true, textContent: '', addEventListener(type, fn) { this['on' + type] = fn; } });
  const lines = [
    { day: '2026-11-22', kind: 'heart', count: 3, treeId: 't1' },
    { day: '2026-11-22', kind: 'comment', count: 1, treeId: 't2', lastBody: '다른 트리 댓글' }
  ];
  const mount = mountMyNews({
    $,
    showPanel: () => {},
    fetchNews: async () => ({ ok: true, lines, lastReadAt: '2026-11-22T09:00:00.000Z' }),
    fetchCount: async () => 2,
    getTrees: () => TREES,
    onCount: () => {}
  });
  await mount.open({ treeId: 't1' });
  assert.ok($('my-news-list').innerHTML.includes('♡ 3'), '고른 트리 줄만 보인다');
  assert.ok(!$('my-news-list').innerHTML.includes('다른 트리 댓글'), '다른 트리 줄은 거른다');
  assert.equal($('my-news-filter').hidden, false, '거름 안내 띠가 보인다');
  assert.equal(typeof elements['my-news-filter-clear'].onclick, 'function', '전체 보기 단추가 배선된다');
  elements['my-news-filter-clear'].onclick();
  assert.ok($('my-news-list').innerHTML.includes('다른 트리 댓글'), '전체 보기로 되돌리면 다른 트리 줄도 보인다');
  assert.equal($('my-news-filter').hidden, true, '거름 안내 띠가 숨는다');
});

test('창 열기 — 실패하면 창 안에 짧은 안내 한 줄만 남기고, 점은 지우지 않는다', async () => {
  const elements = {};
  const $ = id => elements[id] || (elements[id] = { id, innerHTML: '', hidden: true, textContent: '' });
  const panels = [];
  const painted = [];
  const mount = mountMyNews({
    $,
    showPanel: id => panels.push(id),
    fetchNews: async () => ({ ok: false, status: 500 }),
    fetchCount: async () => 2,
    getTrees: () => TREES,
    onCount: value => painted.push(value)
  });
  await mount.refreshCount();
  assert.deepEqual(painted, [2]);
  const lines = await mount.open();
  assert.equal(lines, null);
  assert.deepEqual(panels, [MY_NEWS_PANEL_ID], '실패해도 창은 같은 틀로 열린다(빈 화면·깨진 화면 없음)');
  assert.equal($('my-news-error').hidden, false);
  assert.equal($('my-news-error').textContent, MY_NEWS_NOT_READY_TEXT);
  assert.equal($('my-news-list').innerHTML, '', '실패한 목록 내용은 남기지 않는다');
  assert.deepEqual(painted, [2], '읽음 표시가 서버에 남지 않았으므로 점 숫자는 그대로다');
});

test('창 열기 — 연결이 끊겨도(예외) 같은 안내 한 줄', async () => {
  const elements = {};
  const $ = id => elements[id] || (elements[id] = { id, innerHTML: '', hidden: true, textContent: '' });
  const mount = mountMyNews({ $, showPanel: () => {}, fetchNews: async () => { throw new Error('offline'); }, fetchCount: async () => null, getTrees: () => TREES, onCount: () => {} });
  await mount.open();
  assert.equal($('my-news-error').hidden, false);
  assert.equal($('my-news-error').textContent, MY_NEWS_NOT_READY_TEXT);
});

test('점용 숫자 — 실패하면 지금 점을 바꾸지 않는다(모른다고 0으로 두지 않는다)', async () => {
  const elements = {};
  const $ = id => elements[id] || (elements[id] = { id, innerHTML: '', hidden: true, textContent: '' });
  const painted = [];
  const mount = mountMyNews({ $, showPanel: () => {}, fetchNews: async () => null, fetchCount: async () => { throw new Error('offline'); }, getTrees: () => [], onCount: value => painted.push(value) });
  assert.equal(await mount.refreshCount(), null);
  assert.deepEqual(painted, []);
  assert.equal(await mount.refreshCount(), null);
  assert.deepEqual(painted, []);
});

test('점용 숫자 — community-api의 실제 응답 모양({ok, unreadCount})도 같은 길로 점이 된다', async () => {
  const elements = {};
  const $ = id => elements[id] || (elements[id] = { id, innerHTML: '', hidden: true, textContent: '' });
  const painted = [];
  const mount = mountMyNews({ $, showPanel: () => {}, fetchNews: async () => null, fetchCount: async () => ({ ok: true, status: 200, unreadCount: 3 }), getTrees: () => [], onCount: value => painted.push(value) });
  assert.equal(await mount.refreshCount(), 3, '두 경로 응답의 unreadCount가 점용 숫자가 된다');
  assert.deepEqual(painted, [3]);
  const failed = mountMyNews({ $, showPanel: () => {}, fetchNews: async () => null, fetchCount: async () => ({ ok: false, status: 503, code: 'unavailable' }), getTrees: () => [], onCount: value => painted.push(value) });
  assert.equal(await failed.refreshCount(), null, '실패 응답({ok:false})은 점을 바꾸지 않는다');
  assert.deepEqual(painted, [3]);
});

test('빈 목록을 열어도 점은 0으로 지워진다(읽음 표시는 서버에 남았다)', async () => {
  const elements = {};
  const $ = id => elements[id] || (elements[id] = { id, innerHTML: '', hidden: true, textContent: '' });
  const painted = [];
  const mount = mountMyNews({ $, showPanel: () => {}, fetchNews: async () => ({ ok: true, lines: [] }), fetchCount: async () => 0, getTrees: () => TREES, onCount: value => painted.push(value) });
  await mount.refreshCount();
  await mount.open();
  assert.ok($('my-news-list').innerHTML.includes('아직 새 소식이 없어요'));
  assert.deepEqual(painted, [0, 0]);
});


// #1495: 소개 물음 창 대신 내 소식에 남기는 한 줄(화면 쪽 줄, 서버 소식과 함께 그린다).
test('#1495 소개 줄 문구는 대표 확인 문구 그대로다', () => {
  assert.equal(discoverLineText('여름 무대'), "'여름 무대'에 순간이 3개 모였어요. 둘러보기에 소개할 수 있어요.");
});

test('#1495 소개 줄은 [소개하기] 단추와 함께 그리고, 서버 소식이 없어도 빈 안내 대신 보인다', () => {
  const html = renderMyNews([], { trees: TREES, local: [{ treeId: 't1', day: '2026-11-27', done: false }] });
  assert.ok(html.replaceAll('&#39;', "'").includes(discoverLineText('첫 무대')), html);
  assert.match(html, /<button[^>]*data-discover-tree="t1"[^>]*>소개하기<\/button>/);
  assert.ok(!html.includes('아직 새 소식이 없어요'), '줄이 있으면 빈 안내를 쓰지 않는다');
});

test('#1495 소개한 뒤의 줄은 다시 누를 수 없다(단추 없이 소개했다는 표시)', () => {
  const html = renderMyNews([], { trees: TREES, local: [{ treeId: 't1', day: '2026-11-27', done: true }] });
  assert.ok(!/data-discover-tree=/.test(html), '단추가 없다');
  assert.ok(html.includes('둘러보기에 소개했어요'), html);
});

test('#1495 소개 줄과 서버 소식은 날짜 최신순으로 함께 그린다', () => {
  const html = renderMyNews([{ day: '2026-11-26', kind: 'heart', count: 2, treeId: 't1' }], { trees: TREES, local: [{ treeId: 't1', day: '2026-11-27', done: false }] });
  assert.ok(html.indexOf('data-discover-line="t1"') < html.indexOf('♡ 2'), '오늘 줄이 어제 줄보다 앞이다');
  assert.equal((html.match(/class="my-news-day"/g) || []).length, 2, '날짜 줄이 둘');
});

test('#1495 지워진 트리의 소개 줄은 그리지 않는다', () => {
  const html = renderMyNews([], { trees: TREES, local: [{ treeId: 'gone', day: '2026-11-27', done: false }] });
  assert.ok(html.includes('아직 새 소식이 없어요'));
});

test('#2554 내 소식에는 다시 꺼낼 순간 한 줄만 넣고 누르면 그 순간을 연다', async () => {
  const trees = [
    {id: 't-old', title: '작년 트리', moments: [{id: 'year', title: '작년 오늘의 무대', date: '2025-11-16', note: '그날의 마음'}]},
    {id: 't-month', title: '달 트리', moments: [{id: 'month', title: '한 달 전의 무대', date: '2026-10-16'}]}
  ];
  const now = new Date('2026-11-16T12:00:00');
  assert.deepEqual(memoryNewsLine(trees, {now}), {treeId: 't-old', id: 'year', kind: 'year', day: '2026-11-16'});
  const html = renderMyNews([], {trees, memoryNow: now});
  assert.equal((html.match(/1년 전 오늘 담은 순간이 있어요/g) || []).length, 1, '같은 날 한 줄만 넣는다');
  assert.ok(html.includes('작년 트리 · 작년 오늘의 무대'));
  assert.match(html, /data-news-tree="t-old"[^>]*data-news-moment="year"/);
  const monthHtml = renderMyNews([], {trees: [trees[1]], memoryNow: now});
  assert.ok(monthHtml.includes('한 달 전 오늘 담은 순간이 있어요'), '1년 전이 없으면 한 달 전 한 줄을 넣는다');
  assert.ok(renderMyNews([], {trees: TREES, memoryNow: now}).includes('아직 새 소식이 없어요'), '후보가 없으면 지금처럼 빈 안내다');
  const handlers = {};
  const els = {
    'my-news-list': {innerHTML: '', addEventListener: (type, fn) => { handlers[type] = fn; }},
    'my-news-error': {hidden: true, textContent: ''}
  };
  const opened = [];
  const mount = mountMyNews({
    $: id => els[id], showPanel: () => {}, fetchNews: async () => ({ok: true, lines: []}), fetchCount: async () => 0,
    getTrees: () => trees, now: () => now, onOpenLine: args => opened.push(args)
  });
  await mount.open();
  handlers.click({target: {closest: selector => selector === '[data-news-tree]' ? {dataset: {newsTree: 't-old', newsMoment: 'year'}} : null}});
  assert.deepEqual(opened, [{treeId: 't-old', momentId: 'year'}]);
});

test('#1495 점 숫자는 서버 안 읽은 수에 읽지 않은 소개 줄을 더한다', async () => {
  const seen = [];
  const ok = mountMyNews({ fetchCount: async () => ({ ok: true, unreadCount: 2 }), localUnread: () => 1, onCount: n => seen.push(n), document: null });
  assert.equal(await ok.refreshCount(), 3);
  const failed = mountMyNews({ fetchCount: async () => { throw new Error('끊김'); }, localUnread: () => 1, onCount: n => seen.push(n), document: null });
  assert.equal(await failed.refreshCount(), 1, '서버 수를 몰라도 소개 줄은 센다');
  const none = mountMyNews({ fetchCount: async () => null, localUnread: () => 0, onCount: n => seen.push(n), document: null });
  assert.equal(await none.refreshCount(), null, '둘 다 없으면 지금처럼 점을 바꾸지 않는다');
  assert.deepEqual(seen, [3, 1]);
});

test('#1495 창을 열면 서버 소식을 못 받아도 소개 줄을 보이고, 소개 줄을 읽은 것으로 바꾼다', async () => {
  const els = { 'my-news-list': { innerHTML: '' }, 'my-news-error': { hidden: true, textContent: '' } };
  let seenCalls = 0;
  const mount = mountMyNews({ $: id => els[id], showPanel: () => {}, fetchNews: async () => { throw new Error('끊김'); }, getTrees: () => TREES, getLocalLines: () => [{ treeId: 't1', day: '2026-11-27', done: false }], onLocalSeen: () => { seenCalls += 1; } });
  await mount.open();
  assert.match(els['my-news-list'].innerHTML, /data-discover-tree="t1"/);
  assert.equal(els['my-news-error'].hidden, false, '서버 소식 실패 안내는 그대로 남긴다');
  assert.equal(seenCalls, 1);
});

test('#1846 내 소식: 새 답글은 본문을 안전하게 표시하고 계정 알림 항목으로 셈한다',()=>{
 assert.equal(newsLineLabel({kind:'reply',count:2}),'새 답글 2');
 const html=renderMyNews([{day:'2026-12-01',kind:'reply',count:1,treeId:'unknown',shareId:'s'.repeat(24),lastBody:'<script>알림</script>'}],{trees:TREES});
 assert.match(html,/새 답글 1/);
 assert.match(html,/내 댓글/);
 assert.ok(html.includes('data-news-share="'+'s'.repeat(24)+'"'));
 assert.match(html,/&lt;script&gt;알림&lt;\/script&gt;/);
 assert.doesNotMatch(html,/<script>/);
});

test('#1443 남의 트리 답글 줄에만 그 트리 주인 @아이디 연결이 붙는다(누른 줄 열기와 따로)', () => {
  const html = renderMyNews([
    { id: 'r1', day: '2026-11-22', kind: 'reply', targetKind: 'tree', shareId: 's'.repeat(24), treeId: 'other', momentId: '', count: 1, aiCount: 0, lastBody: '답글', owner: { handle: 'alice_tree' } },
    { id: 'r2', day: '2026-11-22', kind: 'reply', targetKind: 'tree', shareId: 'x'.repeat(24), treeId: 't1', momentId: '', count: 1, aiCount: 0, lastBody: '내 트리 답글' },
    { id: 'c1', day: '2026-11-22', kind: 'comment', targetKind: 'tree', shareId: 'y'.repeat(24), treeId: 't1', momentId: '', count: 1, aiCount: 0, lastBody: '댓글', owner: { handle: 'not_shown' } },
    { id: 'r3', day: '2026-11-22', kind: 'reply', targetKind: 'tree', shareId: 'z'.repeat(24), treeId: 'other', momentId: '', count: 1, aiCount: 0, lastBody: '형식', owner: { handle: 'bad"><script>' } }
  ], { trees: TREES });
  assert.equal((html.match(/class="my-news-owner"/g) || []).length, 1);
  assert.match(html, /<a class="my-news-owner" href="#u\/alice_tree" data-news-owner="alice_tree">@alice_tree의 트리<\/a>/);
  assert.ok(!html.includes('not_shown') && !html.includes('<script>'));
});

test('#1443 답글 줄의 @아이디를 누르면 줄 열기가 아니라 개인 페이지로 간다', () => {
  const listeners = {};
  const list = { innerHTML: '', addEventListener(type, fn) { listeners[type] = fn; } };
  const opened = [], owners = [];
  mountMyNews({ $: id => (id === 'my-news-list' ? list : null), fetchNews: async () => null, fetchCount: async () => null,
    onOpenLine: args => opened.push(args), onOpenOwner: handle => owners.push(handle) });
  const owner = { dataset: { newsOwner: 'alice_tree' } };
  const line = { dataset: { newsTree: 'other', newsShare: 's'.repeat(24) } };
  const target = sel => ({ closest: q => (q === '[data-news-owner]' ? (sel === 'owner' ? owner : null) : q === '[data-news-tree]' ? line : null) });
  let prevented = 0;
  listeners.click({ target: target('owner'), preventDefault: () => { prevented += 1; } });
  listeners.keydown({ key: 'Enter', target: target('owner'), preventDefault: () => { prevented += 1; } });
  assert.deepEqual(owners, ['alice_tree']);
  assert.deepEqual(opened, []);
  assert.equal(prevented, 1, '클릭만 앱 안 이동으로 바꾸고 Enter는 연결의 기본 동작에 맡긴다');
  listeners.click({ target: target('line'), preventDefault() {} });
  assert.equal(opened.length, 1);
});

// #2840: 팔로우 줄 — 한/영 사전 문구, 공개 아이디만, 누르면 그 사람의 사람 페이지(#u/<아이디>)로.
test('#2840 팔로우 줄 — 한/영 이름표와 공개 아이디 사람 페이지 연결, 공개 아이디만 보인다', () => {
  setLang('ko');
  try {
    assert.equal(newsLineLabel({ kind: 'follow', count: 1 }), '새 팔로워 1');
    const line = { id: 'follow|7c1d', day: '2026-11-22', kind: 'follow', targetKind: 'member', shareId: '', treeId: '', momentId: '', count: 1, aiCount: 0, actorHandles: ['bob_fan'], otherActorCount: 0 };
    const ko = renderMyNews([line], { trees: TREES });
    assert.match(ko, /새 팔로워 1/);
    assert.match(ko, /<a class="my-news-owner my-news-follow-handle" href="#u\/bob_fan" data-news-owner="bob_fan">@bob_fan<\/a>/);
    assert.match(ko, /class="my-news-line my-news-follow" role="listitem" data-news-follow="bob_fan" data-news-owner="bob_fan"/);
    assert.ok(!/data-news-tree=/.test(ko), '트리 줄 열기가 아니라 사람 페이지 연결이다');
    assert.ok(!/data-news-moment=|data-news-share=/.test(ko));
    setLang('en');
    assert.equal(newsLineLabel({ kind: 'follow', count: 1 }), 'New followers 1');
    const en = renderMyNews([line], { trees: TREES });
    assert.match(en, /New followers 1/);
    assert.match(en, /href="#u\/bob_fan"[^>]*data-news-owner="bob_fan"/);
    // AI 명예회원 팔로우도 다른 줄과 같은 구분 이름표로 보인다.
    assert.match(renderMyNews([{ ...line, aiCount: 1 }]), /AI members 1/);
    // 공개 아이디가 없으면 연결하지 않고 떠난 회원으로 센다.
    const gone = renderMyNews([{ ...line, actorHandles: [], otherActorCount: 1 }]);
    assert.match(gone, /1 former members/);
    assert.ok(!/href=|data-news-owner/.test(gone));
    // 위험한 아이디는 연결하지 않는다.
    const bad = renderMyNews([{ ...line, actorHandles: ['bad"><script>'] }]);
    assert.ok(!/href=|data-news-owner/.test(bad) && !bad.includes('<script>'));
  } finally { setLang('ko'); }
});

test('#2840 팔로우 줄을 누르면 줄 열기가 아니라 사람 페이지 연결로 간다', () => {
  const listeners = {};
  const list = { innerHTML: '', addEventListener(type, fn) { listeners[type] = fn; } };
  const opened = [], owners = [];
  mountMyNews({ $: id => (id === 'my-news-list' ? list : null), fetchNews: async () => null, fetchCount: async () => null,
    onOpenLine: args => opened.push(args), onOpenOwner: handle => owners.push(handle) });
  const follow = { dataset: { newsOwner: 'bob_fan', newsFollow: 'bob_fan' } };
  const target = { closest: selector => selector === '[data-news-owner]' ? follow : null };
  let prevented = 0;
  listeners.click({ target, preventDefault: () => { prevented += 1; } });
  assert.deepEqual(owners, ['bob_fan']);
  assert.deepEqual(opened, []);
  assert.equal(prevented, 1, '앱 안 사람 페이지 이동으로 바꾼다');
});

// #2351 3단계: 제재 줄 문구(사전)·이의 신청 단추 자리·제재 안내 창(쓰기 제한·정지 안내 화면)의 모양과 여는 규칙.
import { sanctionAppealStateText, sanctionNewsText, sanctionLineCanAppeal, sanctionNoticeModel, sanctionUntil } from '../public/v41/sanction-text.mjs';
import { mountSanctionNotice, sanctionNoticeHtml, SANCTION_SEEN_KEY } from '../public/v41/sanction-notice.mjs';
import { announceWriteRestricted, noticeIfWriteRestricted } from '../public/v41/write-restricted.mjs';
import { setLang } from '../public/v41/i18n/index.mjs';

const SANCTION_LINE = (phase, kind, extra = {}) => ({ id: 'sanction|' + phase, day: '2026-12-10', kind: 'sanction', targetKind: 'member', count: 1, aiCount: 0, lastBody: '옛 한 줄', sanction: { phase, kind, endsAt: null, reason: null, ...extra } });

test('#2351 내 소식 제재 줄 — 시작·끝·풀림·이의 결과를 사전 문구로, 이의 신청 단추는 시작 줄에만', () => {
  setLang('ko');
  try {
    const start = SANCTION_LINE('start', 'restrict_write', { endsAt: '2026-12-17T09:00:00.000Z', reason: '스팸 댓글' });
    assert.match(sanctionNewsText(start), /^쓰기 제한 제재를 받았어요 \(.+까지\)\. 사유: 스팸 댓글$/);
    assert.equal(sanctionNewsText(SANCTION_LINE('start', 'suspend_permanent')), '영구 정지 제재를 받았어요 (끝나는 날 없음).');
    assert.equal(sanctionNewsText(SANCTION_LINE('start', 'warn', { reason: '주의' })), '경고를 받았어요. 사유: 주의');
    assert.equal(sanctionNewsText(SANCTION_LINE('end', 'restrict_write')), '쓰기 제한 기간이 끝났어요.');
    assert.equal(sanctionNewsText(SANCTION_LINE('lift', 'lift')), '제재가 풀렸어요.');
    assert.equal(sanctionNewsText(SANCTION_LINE('appeal', 'rejected', { reason: '신고 여러 건' })), '이의 신청을 받아들이지 않았어요. 사유: 신고 여러 건');
    assert.equal(sanctionNewsText(SANCTION_LINE('appeal', 'accepted')), '이의 신청을 받아들였어요. 제재가 풀렸어요.');
    assert.equal(sanctionNewsText({ kind: 'sanction', lastBody: '옛 줄' }), '옛 줄', '재료가 없는 옛 줄은 서버 한 줄');
    assert.equal(sanctionLineCanAppeal(start), true);
    // #2351 대표 결정 D6(12-13): 이미 낸 제재 시작 줄에는 이의 신청 단추를 달지 않는다.
    assert.equal(sanctionLineCanAppeal(SANCTION_LINE('start', 'restrict_write', { sanctionId: 9, appealUsed: true })), false, '이미 낸 제재에는 단추 없음');
    assert.equal(sanctionLineCanAppeal(SANCTION_LINE('end', 'restrict_write')), false);
    assert.equal(sanctionLineCanAppeal(SANCTION_LINE('appeal', 'rejected')), false);
    const html = renderMyNews([start, SANCTION_LINE('end', 'suspend')]);
    assert.equal((html.match(/data-news-appeal/g) || []).length, 1, '이의 신청 단추는 시작 줄 하나에만');
    assert.match(html, /정지 기간이 끝났어요/);
    setLang('en');
    assert.equal(sanctionNewsText(SANCTION_LINE('end', 'suspend')), 'Suspension has ended.');
    assert.equal(sanctionUntil(null), 'No end date');
  } finally { setLang('ko'); }
});

// #2351 후속: 이미 낸 이의 신청의 상태 줄 — 세 상태 모두 내 소식 줄과 안내 창에 같은 한 줄로 보인다.
test('#2351 후속: 이의 신청 상태 줄 — 검토 중·받아들여짐·거절됨(사유 앞 80자)과 안내 창 공유', () => {
  setLang('ko');
  try {
    assert.equal(sanctionAppealStateText({ appealStatus: 'open' }), '이의 신청함 · 검토 중');
    assert.equal(sanctionAppealStateText({ appealStatus: 'accepted' }), '이의 받아들여짐');
    assert.equal(sanctionAppealStateText({ appealStatus: 'rejected', appealReason: '신고가 여러 건 확인됨' }), '이의 거절됨 · 사유: 신고가 여러 건 확인됨');
    assert.equal(sanctionAppealStateText({ appealStatus: 'rejected' }), '이의 거절됨');
    assert.equal(sanctionAppealStateText({ appealStatus: 'rejected', appealReason: '가'.repeat(100) }), '이의 거절됨 · 사유: ' + '가'.repeat(80), '거절 사유는 앞 80자까지만');
    // #2351 후속: 자르기는 글자(코드 포인트) 단위 — 이모지가 반으로 잘리지 않고 홀로 남은 서러게이트가 없다.
    const emoji = '😀';
    const boundary = sanctionAppealStateText({ appealStatus: 'rejected', appealReason: '가'.repeat(79) + emoji + '나머지' });
    assert.equal(boundary, '이의 거절됨 · 사유: ' + '가'.repeat(79) + emoji, '79자 뒤 이모지는 온전히 남는다');
    assert.ok(boundary.isWellFormed(), '홀로 남은 서러게이트 없음(79자+이모지)');
    const manyEmoji = sanctionAppealStateText({ appealStatus: 'rejected', appealReason: emoji.repeat(81) });
    assert.equal(manyEmoji, '이의 거절됨 · 사유: ' + emoji.repeat(80), '이모지 81개는 80개까지만');
    assert.ok(manyEmoji.isWellFormed(), '홀로 남은 서러게이트 없음(이모지 81개)');
    assert.equal(sanctionAppealStateText({ appealStatus: 'rejected', appealReason: '짧은 사유' }), '이의 거절됨 · 사유: 짧은 사유', '80자 이하는 그대로');
    assert.equal(sanctionAppealStateText({ appealStatus: 'rejected', appealReason: emoji + '가'.repeat(79) }), '이의 거절됨 · 사유: ' + emoji + '가'.repeat(79), '이모지 포함 80자는 그대로');
    assert.equal(sanctionAppealStateText({}), '');
    assert.equal(sanctionAppealStateText(null), '');
    // 내 소식 시작 줄: 상태가 있으면 단추 대신 상태 줄이 보인다.
    const base = { phase: 'start', kind: 'restrict_write', endsAt: '2026-12-20T09:00:00.000Z', reason: '스팸 댓글', sanctionId: 9 };
    const openHtml = renderMyNews([SANCTION_LINE('start', 'restrict_write', { ...base, appealUsed: true, appealStatus: 'open' })]);
    assert.match(openHtml, /이의 신청함 · 검토 중/, '검토 중 상태 줄');
    assert.ok(!/data-news-appeal/.test(openHtml), '상태 줄이 있을 때는 단추 없음');
    const acceptedHtml = renderMyNews([SANCTION_LINE('start', 'restrict_write', { ...base, appealUsed: true, appealStatus: 'accepted' })]);
    assert.match(acceptedHtml, /이의 받아들여짐/, '받아들여짐 상태 줄');
    const rejectedHtml = renderMyNews([SANCTION_LINE('start', 'restrict_write', { ...base, appealUsed: true, appealStatus: 'rejected', appealReason: '확인 결과 위반이 맞음' })]);
    assert.match(rejectedHtml, /이의 거절됨 · 사유: 확인 결과 위반이 맞음/, '거절됨 상태 줄과 사유');
    const freshHtml = renderMyNews([SANCTION_LINE('start', 'restrict_write', { ...base, appealUsed: false })]);
    assert.match(freshHtml, /data-news-appeal/, '아직 안 낸 줄에는 단추가 그대로');
    assert.ok(!/my-news-appeal-state/.test(freshHtml), '아직 안 낸 줄에는 상태 줄 없음');
    // 제재 안내 창도 같은 상태 줄을 쓴다(칸 대신).
    const noticeOpen = sanctionNoticeModel({ id: 8, kind: 'restrict_write', reason: '스팸 댓글', endsAt: '2026-12-20T09:00:00.000Z', appeal: { status: 'open' } });
    assert.equal(noticeOpen.appealText, '이의 신청함 · 검토 중');
    assert.match(sanctionNoticeHtml(noticeOpen), /이의 신청함 · 검토 중/);
    assert.ok(!/data-sanction-appeal-send/.test(sanctionNoticeHtml(noticeOpen)), '안내 창에도 보내기 칸 없음');
    const noticeAccepted = sanctionNoticeModel({ id: 9, kind: 'restrict_write', reason: '스팸 댓글', appeal: { status: 'accepted' } });
    assert.equal(noticeAccepted.appealText, '이의 받아들여짐');
    setLang('en');
    assert.equal(sanctionAppealStateText({ appealStatus: 'open' }), 'Appeal sent · under review');
    assert.equal(sanctionAppealStateText({ appealStatus: 'rejected', appealReason: 'Confirmed' }), 'Appeal rejected · Reason: Confirmed');
  } finally { setLang('ko'); }
});

test('#2351 제재 안내 모양 — 쓰기 제한은 무엇·왜·언제까지, 정지·영구 정지·강제 탈퇴는 안내 화면, 경고·없음은 창 없음', () => {
  setLang('ko');
  const restrict = sanctionNoticeModel({ id: 4, kind: 'restrict_write', reason: '스팸 댓글', endsAt: '2026-12-17T09:00:00.000Z', canAppeal: true });
  assert.equal(restrict.mode, 'restrict');
  assert.deepEqual(restrict.rows.map(row => row.key), ['what', 'why', 'until', 'allowed']);
  assert.match(restrict.rows[2].value, /까지$/);
  assert.equal(restrict.appealState, 'can');
  const suspend = sanctionNoticeModel({ id: 5, kind: 'suspend', reason: '', endsAt: '2027-01-09T09:00:00.000Z', appeal: { status: 'open' } });
  assert.equal(suspend.mode, 'screen');
  assert.equal(suspend.title, '계정이 정지되어 있어요');
  assert.equal(suspend.rows[0].value, '운영 정책 위반', '사유가 없으면 기본 문구');
  assert.equal(suspend.appealState, 'open');
  const forced = sanctionNoticeModel({ id: 6, kind: 'force_withdraw', reason: '심각한 위반', retainedUntil: '2027-03-10T09:00:00.000Z', appeal: { status: 'rejected', decisionReason: '확인됨' } });
  assert.equal(forced.mode, 'screen');
  assert.match(forced.lead, /2027/);
  assert.equal(forced.appealText, '이의 거절됨 · 사유: 확인됨');
  assert.equal(sanctionNoticeModel({ id: 7, kind: 'warn' }), null);
  assert.equal(sanctionNoticeModel({ id: 7, kind: 'warn' }, { includeWarn: true }).mode, 'warn');
  assert.equal(sanctionNoticeModel(null), null);
  const html = sanctionNoticeHtml(restrict);
  assert.match(html, /data-sanction-appeal-send/);
  assert.match(html, /data-sanction-close/);
  assert.ok(!/data-sanction-logout/.test(html), '쓰기 제한 창에는 로그아웃 단추가 없다');
  const screenHtml = sanctionNoticeHtml(suspend);
  assert.match(screenHtml, /data-sanction-logout/);
  assert.ok(!/data-sanction-close/.test(screenHtml), '정지 안내 화면은 닫는 단추가 없다');
  assert.ok(!/data-sanction-appeal-send/.test(screenHtml), '이미 이의 신청을 보냈으면 보내기 칸이 없다');
  assert.ok(!/undefined|null|NaN/.test(html + screenHtml), '화면 글자에 undefined·null·NaN이 없다');
});

function fakeNoticeDom() {
  const make = tag => ({
    tagName: tag, dataset: {}, attrs: {}, children: [], innerHTML: '', open: false, listeners: {}, modal: 0,
    setAttribute(key, value) { this.attrs[key] = value; }, removeAttribute(key) { delete this.attrs[key]; },
    addEventListener(type, fn) { this.listeners[type] = fn; }, showModal() { this.open = true; this.modal += 1; },
    close() { this.open = false; this.listeners.close?.(); }, querySelector() { return null; }, append(child) { this.children.push(child); }
  });
  return { head: make('head'), body: make('body'), documentElement: make('html'), createElement: make, getElementById: () => null };
}
const jsonResponse = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

test('#2351 제재 안내 창 — 쓰기 제한은 한 번만 저절로 열고, 쓰기 거절 신호에는 다시 연다. 정지 화면은 Esc로 닫히지 않는다', async () => {
  setLang('ko');
  const doc = fakeNoticeDom();
  const win = new EventTarget();
  const store = new Map();
  const storage = { getItem: key => store.get(key) ?? null, setItem: (key, value) => store.set(key, value) };
  let answer = jsonResponse(401, { error: { code: 'unauthenticated' } });
  let reads = 0;
  const notice = mountSanctionNotice({ document: doc, win, storage, fetchImpl: async () => { reads += 1; return answer; } });
  assert.equal(await notice.check(), null, '손님·실패는 창이 없다');
  assert.equal(doc.body.children.length, 0);
  answer = jsonResponse(200, { sanction: { id: 4, kind: 'restrict_write', reason: '스팸 댓글', endsAt: '2026-12-17T09:00:00.000Z', canAppeal: true } });
  await notice.check();
  const dialog = doc.body.children[0];
  assert.equal(dialog.open, true);
  assert.equal(dialog.dataset.mode, 'restrict');
  assert.match(dialog.innerHTML, /쓰기가 잠시 제한되어 있어요/);
  assert.equal(store.get(SANCTION_SEEN_KEY), '4');
  dialog.close();
  await notice.check();
  assert.equal(dialog.open, false, '본 쓰기 제한 안내는 저절로 다시 열지 않는다');
  noticeIfWriteRestricted('member_write_restricted');
  announceWriteRestricted();
  win.dispatchEvent(new CustomEvent('lt41:write-restricted'));
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(dialog.open, true, '쓰기 거절 신호에는 다시 연다');
  answer = jsonResponse(200, { sanction: { id: 5, kind: 'suspend', reason: '반복 위반', endsAt: '2027-01-09T09:00:00.000Z', canAppeal: true } });
  await notice.check();
  assert.equal(dialog.dataset.mode, 'screen');
  assert.match(dialog.innerHTML, /계정이 정지되어 있어요/);
  let prevented = false;
  dialog.listeners.cancel({ preventDefault() { prevented = true; } });
  assert.equal(prevented, true, '정지 안내 화면은 Esc(cancel)로 닫히지 않는다');
  answer = jsonResponse(200, { sanction: { id: 7, kind: 'warn', reason: '주의' } });
  assert.equal(await notice.openAppeal(), true, '경고도 내 소식 이의 신청 단추로 창을 연다');
  assert.equal(dialog.dataset.mode, 'warn');
  answer = jsonResponse(200, { sanction: null });
  assert.equal(await notice.openAppeal(), false, '살아 있는 제재가 없으면 false(부르는 쪽이 의견 창을 연다)');
  const before = reads;
  win.dispatchEvent(new CustomEvent('lt41:member-synced'));
  win.dispatchEvent(new CustomEvent('lt41:member-synced'));
  assert.equal(reads, before, '방금 확인했으면 회원 확인 신호로 다시 묻지 않는다(1분에 한 번)');
  notice.dispose();
});
