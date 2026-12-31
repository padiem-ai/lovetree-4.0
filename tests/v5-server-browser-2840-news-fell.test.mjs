// #3376 5.1 종의 발견 소식: 다른 러비가 '나도 빠졌어'를 누르면 내 발견 하나에 소식 한 줄(사람 수·제목·영상 그림).
import test from 'node:test';
import assert from 'node:assert/strict';
import { startV5Server, SITE, REQUIRE, device } from './helpers/v5-server-2840.mjs';
import { skip, launchBrowser } from './helpers/v5-server-2840-browser.mjs';
import { createMyNewsRepo } from '../server/db/my-news-postgres.js';

const opts = { skip: REQUIRE ? false : skip, timeout: 120000 };
const until = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 15000 });
const VIDEO_A = 'dQw4w9WgXcQ', VIDEO_B = 'abcdef12345';

async function call(origin, subject, method, path, body) {
  const headers = { origin };
  if (subject) headers.cookie = 'lt5test=' + subject;
  if (body !== undefined) headers['content-type'] = 'application/json';
  return fetch(new URL(path, origin), { method, headers, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}
async function createDiscovery(origin, subject, { title, videoId, visibility = 'public', source = 'link', treeId = '', momentId = '' }) {
  const body = source === 'moment'
    ? { source: 'moment', treeId, momentId, title, visibility }
    : { source: 'link', videoId, start: 0, end: 12, title, visibility };
  const res = await call(origin, subject, 'POST', '/api/v5/discoveries', body);
  assert.equal(res.status, 201);
  return (await res.json()).discovery;
}
async function seedTree(origin, subject, treeId, momentId) {
  const tree = { id: treeId, subject: '나', title: treeId + ' 트리', openView: 'book', coverMomentId: '', coverDesign: '', inbox: false, createdAt: '2026-12-20T00:00:00.000Z', updatedAt: '2026-12-20T00:00:00.000Z', moments: [{ id: momentId, url: 'https://www.youtube.com/watch?v=' + VIDEO_A, title: '영상 제목', startSeconds: 4, endSeconds: 12, note: '', emotion: '', date: '2026-12-20', relation: '', links: [], createdAt: '2026-12-20T00:00:00.000Z', parentId: null }] };
  const was = await (await call(origin, subject, 'GET', '/api/workspace')).json();
  const res = await call(origin, subject, 'PATCH', '/api/workspace', { expectedRevision: was.revision ?? 0, clientKey: 'seed-' + treeId + '-' + (was.revision ?? 0), expectedSubject: was.subject ?? subject, trees: { upsert: [tree], remove: [] } });
  assert.equal(res.status, 200);
}
async function dropTree(origin, subject, treeId) {
  const was = await (await call(origin, subject, 'GET', '/api/workspace')).json();
  const res = await call(origin, subject, 'PATCH', '/api/workspace', { expectedRevision: was.revision, clientKey: 'drop-' + treeId + '-' + was.revision, expectedSubject: was.subject, trees: { upsert: [], remove: [treeId] } });
  assert.equal(res.status, 200);
}
const react = (origin, subject, discoveryId, on = true) => call(origin, subject, 'POST', '/api/v5/discoveries/' + discoveryId + '/reactions', { kind: 'fell', on });
const news = async (origin, subject, v51) => (await (await call(origin, subject, 'GET', '/api/community/my-news' + (v51 ? '?v51=1' : ''))).json());
const unread = async (origin, subject, v51) => (await call(origin, subject, 'GET', '/api/community/my-news' + (v51 ? '/unread-count?v51=1&kinds=1' : '/unread-count')));

test('#3376 PostgreSQL 내 소식 쿼리: 5.1 발견 줄은 발견 번호로 묶고 제목·영상·발견 번호를 읽으며, 4.1·5 쿼리는 예전 그대로다', async () => {
  const seen = [];
  const repo = createMyNewsRepo({}, { query: async (sql) => {
    seen.push(sql);
    if (sql.includes('unread_count')) return { rows: [{ kind: 'discovery', unread_count: 1 }] };
    return { rows: [{ day: '', kind: 'discovery', target_kind: 'discovery', share_id: '', tree_id: null, moment_id: '', discovery_id: 'disc000000000000000001', discovery_title: '발견 제목', discovery_video: VIDEO_A, discovery_source: 'moment', discovery_tree_id: 'tree-1', discovery_moment_id: 'mom-1', event_count: 2, ai_count: 0, last_at: '2026-12-20T00:00:00.000Z', last_body: null, last_comment_id: null, actors: ['b', 'c'] }] };
  } });
  const rows = await repo.listMyNewsLines({ productId: 'lovetree', subjectId: 'a', limit: 50, targets: {}, v51: true });
  assert.ok(seen[0].includes('d.discovery_id AS discovery_id') && seen[0].includes('d.title AS discovery_title') && seen[0].includes('d.video_id AS discovery_video'), '이미 있는 발견 표에서 제목·영상 번호·발견 번호를 읽는다');
  assert.ok(seen[0].includes('d.source AS discovery_source') && seen[0].includes('d.tree_id AS discovery_tree_id') && seen[0].includes('d.moment_id AS discovery_moment_id'), '순간 발견의 트리·순간 번호도 이미 있는 발견 표에서 읽는다');
  assert.ok(seen[0].includes('max(n.discovery_title)') && seen[0].includes("CASE WHEN n.kind = 'discovery' THEN n.discovery_id ELSE '' END"), '발견 번호로 한 줄을 묶는다');
  assert.deepEqual(rows.map((row) => [row.id, row.discoveryId, row.title, row.video, row.count, row.source, row.treeId, row.momentId]), [['discovery|disc000000000000000001', 'disc000000000000000001', '발견 제목', VIDEO_A, 2, 'moment', 'tree-1', 'mom-1']]);
  assert.deepEqual(await repo.unreadNewsByKind({ productId: 'lovetree', subjectId: 'a', after: null, targets: {}, v51: true }), { discovery: 1 });
  assert.ok(seen[1].includes("CASE WHEN n.kind = 'discovery' THEN n.discovery_id ELSE '' END) lines"), '안 읽은 수도 발견 번호로 한 줄을 센다');
  seen.length = 0;
  await repo.listMyNewsLines({ productId: 'lovetree', subjectId: 'a', limit: 50, targets: {}, v51: false });
  await repo.unreadNewsByKind({ productId: 'lovetree', subjectId: 'a', after: null, targets: {}, v51: false });
  assert.ok(!seen[0].includes('max(n.discovery_title)') && !seen[1].includes('n.discovery_id'), '4.1·5 쿼리는 예전 모양 그대로다');
});

test('#3376 5.1 발견 반응 소식: 발견 하나에 한 줄, 사람 수·제목·영상 번호·발견 번호를 채우고 차단·정지·지운 발견은 사람 수에서도 뺀다', async (t) => {
  let clock = Date.UTC(2026, 11, 20, 10);
  const server = await startV5Server({
    root: SITE,
    handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' },
    now: () => new Date(clock)
  });
  t.after(() => server.close());
  const origin = server.origin, pid = 'lovetree';
  const A = await createDiscovery(origin, 'subject-a', { title: '첫 번째 발견', videoId: VIDEO_A });
  const B = await createDiscovery(origin, 'subject-a', { title: '두 번째 발견', videoId: VIDEO_B });
  assert.equal((await react(origin, 'subject-b', A.discoveryId)).status, 200);
  clock += 86400000; // 다른 날에 반응해도 발견 하나에는 한 줄이다
  assert.equal((await react(origin, 'subject-c', A.discoveryId)).status, 200);
  assert.equal((await react(origin, 'subject-b', B.discoveryId)).status, 200);

  const count = await (await unread(origin, 'subject-a', true)).json();
  assert.deepEqual(count, { unreadCount: 2, kinds: { discovery: 2 } }, '발견 두 개는 두 줄이다');
  const v51 = await news(origin, 'subject-a', true);
  const lines = v51.lines.filter((line) => line.kind === 'discovery');
  assert.equal(lines.length, 2, '발견 하나에 소식은 한 줄');
  assert.equal(new Set(lines.map((line) => line.id)).size, 2, '줄 번호가 겹치지 않는다');
  const a = lines.find((line) => line.discoveryId === A.discoveryId), b = lines.find((line) => line.discoveryId === B.discoveryId);
  assert.ok(a && b, '발견 번호가 상대에게 전달된다');
  assert.deepEqual([a.title, a.video, a.count], ['첫 번째 발견', VIDEO_A, 2], '제목·영상 번호·빠진 사람 수');
  assert.deepEqual([b.title, b.video, b.count], ['두 번째 발견', VIDEO_B, 1], '다른 발견은 사람 수와 제목·영상이 따로다');
  assert.deepEqual(a.actorHandles.slice().sort(), ['tester_b', 'tester_c'], '공개 아이디만');
  assert.equal(JSON.stringify(v51).includes('subject-'), false, '내부 계정 번호 없음');
  // 4.1·5 가 부르는 길(v51=1 없음)은 새 필드를 싣지 않는다.
  const old = await news(origin, 'subject-a', false);
  assert.ok(old.lines.filter((line) => line.kind === 'discovery').every((line) => !('discoveryId' in line) && !('title' in line) && !('video' in line)), '4.1·5 응답은 그대로');

  // 차단한 사람은 줄과 사람 수에서 빠진다.
  await server.communityRepo.blockOwner({ productId: pid, blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' });
  let afterBlock = (await news(origin, 'subject-a', true)).lines.filter((line) => line.kind === 'discovery');
  assert.deepEqual(afterBlock.map((line) => [line.discoveryId, line.count]), [[A.discoveryId, 1]], '차단한 사람은 사람 수에 넣지 않고, 남은 사람이 없는 발견은 줄이 없다');
  await server.communityRepo.unblockOwner({ productId: pid, blockerSubjectId: 'subject-a', blockedSubjectId: 'subject-b' });
  assert.deepEqual((await news(origin, 'subject-a', true)).lines.filter((line) => line.kind === 'discovery').map((line) => [line.discoveryId, line.count]).sort(), [[A.discoveryId, 2], [B.discoveryId, 1]].sort(), '차단을 풀면 돌아온다');

  // 정지된 회원은 줄과 사람 수에서 빠진다.
  await server.communityRepo.applySanction({ productId: pid, subjectId: 'subject-b', kind: 'suspend', reason: '시험', endsAt: new Date(Date.now() + 86400000).toISOString(), actorSubjectId: 'subject-admin' });
  let afterSuspend = (await news(origin, 'subject-a', true)).lines.filter((line) => line.kind === 'discovery');
  assert.deepEqual(afterSuspend.map((line) => [line.discoveryId, line.count]), [[A.discoveryId, 1]], '정지된 회원은 사람 수에 넣지 않고, 남은 사람이 없는 발견은 줄이 없다');

  // 지운 발견은 소식이 보이지 않는다.
  assert.equal((await call(origin, 'subject-a', 'DELETE', '/api/v5/discoveries/' + A.discoveryId)).status, 200);
  assert.equal((await call(origin, 'subject-a', 'DELETE', '/api/v5/discoveries/' + B.discoveryId)).status, 200);
  assert.deepEqual((await news(origin, 'subject-a', true)).lines.filter((line) => line.kind === 'discovery'), [], '지운 발견의 소식은 없다');
});

test('#3376 5.1 발견 소식의 순간 주소: 순간에서 만든 발견만 올린 본인에게 트리·순간 번호가 가고, 누르면 그 순간으로 가며 지워졌거나 링크 발견은 종만 닫는다', opts, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const origin = server.origin;
  await seedTree(origin, 'subject-a', 'treeA', 'momA');
  await seedTree(origin, 'subject-a', 'treeB', 'momB');
  const made = await createDiscovery(origin, 'subject-a', { source: 'moment', treeId: 'treeA', momentId: 'momA', title: '처음 순간 발견' });
  const gone = await createDiscovery(origin, 'subject-a', { source: 'moment', treeId: 'treeB', momentId: 'momB', title: '지워질 순간 발견' });
  const link = await createDiscovery(origin, 'subject-a', { title: '링크로 만든 발견', videoId: VIDEO_B });
  await dropTree(origin, 'subject-a', 'treeB');
  assert.equal((await react(origin, 'subject-b', made.discoveryId)).status, 200);
  assert.equal((await react(origin, 'subject-b', gone.discoveryId)).status, 200);
  assert.equal((await react(origin, 'subject-b', link.discoveryId)).status, 200);
  const renamed = await call(origin, 'subject-a', 'PUT', '/api/v5/discoveries/' + made.discoveryId, { title: '남아 있는 순간 발견' });
  assert.equal(renamed.status, 200, '반응 뒤 발견 제목을 고치면 메모리 소식도 새 제목이다');

  const a = await device(browser, origin, { width: 390 }), { p } = a;
  await a.go('/v51/');
  await until(p, () => typeof Store === 'object' && document.documentElement.classList.contains('up'));
  await until(p, () => document.getElementById('bellCount').textContent === '3');
  const open = async () => { await p.locator('#homeTop #bell').click(); await p.locator('#bellPop .news').first().waitFor(); };
  // 링크 발견: 종만 닫는다.
  await open(); await p.locator('#bellPop .news', { hasText: '링크로 만든 발견' }).click();
  await p.locator('#bellPop').waitFor({ state: 'hidden' });
  assert.equal(new URL(p.url()).pathname, '/v51/', '링크 발견은 갈 곳이 없어 종만 닫는다');
  // 지워진 트리의 순간 발견: 종만 닫는다.
  await open(); await p.locator('#bellPop .news', { hasText: '지워질 순간 발견' }).click();
  await p.locator('#bellPop').waitFor({ state: 'hidden' });
  assert.equal(new URL(p.url()).pathname, '/v51/', '지워진 트리의 발견은 종만 닫는다');
  // 남아 있는 순간 발견: 내 그 트리의 그 순간으로 간다.
  await open(); await p.locator('#bellPop .news', { hasText: '남아 있는 순간 발견' }).click();
  await until(p, () => typeof TreePage === 'object' && TreePage.tree?.key === 'treeA' && TreePage.now?.momentKey === 'momA');
  assert.match(new URL(p.url()).pathname, /\/v51\/tree$/);
  assert.deepEqual(a.errors, []);
  await a.ctx.close();

  // 이 두 번호는 발견을 올린 본인(소식 받는 사람)에게만 내려간다.
  const ownerLines = (await news(origin, 'subject-a', true)).lines.filter((line) => line.kind === 'discovery');
  const mine = ownerLines.find((line) => line.discoveryId === made.discoveryId), stale = ownerLines.find((line) => line.discoveryId === gone.discoveryId), linked = ownerLines.find((line) => line.discoveryId === link.discoveryId);
  assert.deepEqual([mine.source, mine.title, mine.treeId, mine.momentId], ['moment', '남아 있는 순간 발견', 'treeA', 'momA'], '순간 발견은 제목·트리·순간 번호를 싣는다');
  assert.deepEqual([stale.source, stale.treeId, stale.momentId], ['moment', '', ''], '지워진 트리의 순간 발견은 갈 곳 번호가 없다');
  assert.deepEqual([linked.source, linked.treeId, linked.momentId], ['link', '', ''], '링크 발견에는 갈 곳이 없다');
  const otherNews = await news(origin, 'subject-b', true);
  assert.equal(otherNews.lines.some((line) => line.kind === 'discovery'), false, '반응한 사람에게는 올린 사람의 발견 소식·번호가 가지 않는다');
  const publicView = await (await call(origin, 'subject-b', 'GET', '/api/v5/discoveries/' + made.discoveryId)).json();
  assert.equal('treeId' in publicView.discovery || 'momentId' in publicView.discovery, false, '공개 발견 응답에는 트리·순간 번호가 없다');
});

test('#3376 5.1 종: 내 발견에 다른 러비가 빠졌다고 하면 11판 newsFell 문구·영상 그림·한 줄로 보이고, 5의 종은 그대로다', opts, async (t) => {
  const server = await startV5Server({ root: SITE, handles: { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c' } });
  const browser = await launchBrowser();
  t.after(async () => { await browser.close(); await server.close(); });
  const item = await createDiscovery(server.origin, 'subject-a', { title: '내가 본 첫 무대', videoId: VIDEO_A });
  assert.equal((await react(server.origin, 'subject-b', item.discoveryId)).status, 200);
  assert.equal((await react(server.origin, 'subject-c', item.discoveryId)).status, 200);
  const a = await device(browser, server.origin, { width: 390 }), { p } = a;
  await a.go('/v51/');
  await until(p, () => typeof Store === 'object' && document.documentElement.classList.contains('up'));
  await until(p, () => document.getElementById('bellCount').textContent === '1');
  await p.locator('#homeTop #bell').click();
  await p.locator('#bellPop .news').waitFor();
  assert.equal(await p.locator('#bellPop .news').count(), 1, '발견 하나에 한 줄');
  assert.equal((await p.locator('#bellPop .news b').innerText()).trim(), '‘내가 본 첫 무대’에 2명이 빠졌어요', '11판 newsFell 문구');
  const img = p.locator('#bellPop .news img');
  assert.equal(await img.count(), 1, '영상 그림이 붙는다');
  assert.ok((await img.getAttribute('src')).includes(VIDEO_A), '영상 번호로 그림을 만든다');
  const before = new URL(p.url()).pathname;
  await p.locator('#bellPop .news').click();
  await p.locator('#bellPop').waitFor({ state: 'hidden' });
  assert.equal(new URL(p.url()).pathname, before, '갈 곳이 없는 발견 줄은 엉뚱한 트리 주소로 보내지 않는다');
  assert.deepEqual(a.errors, []);
  await a.ctx.close();

  // 5의 종은 이 줄을 받지 않는다(그대로).
  const five = await device(browser, server.origin, { width: 390 }), { p: q } = five;
  await five.go('/v5/');
  await until(q, () => typeof Store === 'object' && document.documentElement.classList.contains('up'));
  await q.locator('#homeTop #bell').click();
  await until(q, () => document.querySelector('#bellPop .news') || document.querySelector('#bellPop p')?.textContent === T('noNewsYet'));
  assert.equal(await q.locator('#bellPop .news').count(), 0, '5의 종에는 발견 반응 줄이 없다');
  assert.deepEqual(five.errors, []);
  await five.ctx.close();
});
