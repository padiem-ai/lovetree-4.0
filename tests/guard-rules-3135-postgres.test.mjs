import assert from 'node:assert/strict';
import test from 'node:test';
import { createDeletedAccountGuard } from '../server/account-guard.js';
import { MARK, guardTests, handleOf, keyed, must } from './helpers/guard-roles-3135.mjs';

const other = '다른회원';
/** 있는 것과 없는 것의 답이 상태, 코드, 글까지 같은지 본다. */
async function same(w, role, request, path, missing) {
  const [real, none] = [await w.send(role, { ...request, path }), await w.send(role, { ...request, path: missing.path || path, body: missing.body || request.body })];
  assert.equal(real.status, 404, `${role} ${request.method} ${real.code}`);
  assert.deepEqual([real.status, real.body], [none.status, none.body], `${role} ${request.method}`);
}

async function privateItems(w) {
  const link = n => ({ kind: 'link', videoId: 'roundscene' + n, label: '후보 ' + n, start: n, end: n + 5 });
  for (const [kind, body] of [['discoveries', { source: 'link', videoId: 'firstscene1', title: MARK }], ['cups', { title: MARK, field: 'all', candidates: [1, 2, 3, 4].map(link) }]]) {
    const made = await must(w, '주인', { method: 'POST', path: '/api/v5/' + kind, body });
    const base = `/api/v5/${kind}/`, path = base + (made.discovery?.discoveryId || made.cup.cupId), missing = { path: base + 'missingnumber0000000000' };
    const before = await must(w, '주인', { path });
    const edits = [{ method: 'PUT', body: { title: '바꾼 제목' } }, { method: 'PATCH', body: { visibility: 'public' } }, { method: 'DELETE' }];
    for (const role of [other, '막은회원', '막힌회원', '관리자']) for (const edit of edits) await same(w, role, edit, path, missing);
    // 읽을 수 있는 남의 것은 주인만 고칠 수 있다고 답하고, 차단한 사이에는 여전히 없는 번호와 같다.
    await must(w, '주인', { method: 'PUT', path, body: { visibility: 'public' } });
    for (const edit of edits) {
      assert.equal((await w.send(other, { ...edit, path })).status, 403);
      for (const role of ['막은회원', '막힌회원']) await same(w, role, edit, path, missing);
    }
    await must(w, '주인', { method: 'PUT', path, body: { visibility: 'private' } });
    const [was, now] = [before, await must(w, '주인', { path })].map(out => { const { updatedAt, ...rest } = out.discovery || out.cup; return rest; });
    assert.deepEqual(now, was);
    await must(w, '주인', { method: 'DELETE', path });
  }
  const { play } = await must(w, '주인', { method: 'POST', path: '/api/v5/plays', body: { game: 'laugh', clientKey: 'guard-rule-play-1', version: 1, mode: 'solo', result: MARK } });
  const edit = playId => ({ playId, visibility: 'public' });
  await same(w, other, { method: 'PATCH', body: edit(play.playId) }, '/api/v5/plays', { body: edit('missing-play-number-0001') });
}

async function blockedFollow(w) {
  const path = role => '/api/community/follows/' + handleOf[role], none = { path: '/api/community/follows/nobody_here' };
  await same(w, '막힌회원', { method: 'PUT' }, path('주인'), none);
  await same(w, '주인', { method: 'PUT' }, path('막은회원'), none);
  // 내가 차단한 사람이면 까닭을 그대로 알린다.
  for (const [role, target] of [['막은회원', '주인'], ['주인', '막힌회원']]) {
    const out = await w.send(role, { method: 'PUT', path: path(target) });
    assert.deepEqual([out.status, out.code], [403, 'follow_blocked']);
  }
}

async function blockedTranslation(w, seed) {
  const { shareId, momentIds } = seed.open, theirs = seed.mine[other].shareId;
  const ask = (kind, id, share = shareId) => ({ method: 'POST', path: '/api/text-translations', body: { source_kind: kind, source_id: id, share_id: share, target_lang: 'en' } });
  const say = async (role, share) => (await must(w, role, { method: 'POST', path: `/api/community/shares/${share}/comments`, headers: keyed(), body: { body: '번역할 댓글' } })).comment.id;
  const inside = await say(other, shareId), outside = await say('주인', theirs);
  for (const role of ['막은회원', '막힌회원']) {
    const read = await w.send(role, { path: '/api/community/shares/' + shareId + '/comments' });
    assert.equal(read.status, 404);
    for (const request of [ask('tree_title', shareId), ask('moment_title', momentIds[0]), ask('comment', inside)]) {
      const out = await w.send(role, request);
      assert.deepEqual([out.status, out.body], [read.status, read.body], '공유 읽기와 같은 답');
    }
    // 다른 사람의 트리에 남긴 댓글도 차단한 사이에는 없는 댓글과 같다.
    const request = ask('comment', outside, theirs);
    await same(w, role, request, request.path, { body: ask('comment', '999999999', theirs).body });
  }
  await must(w, other, ask('comment', outside, theirs));
}

async function youtube(w) {
  const base = '/api/youtube/playlist-export/';
  const { state } = await must(w, '주인', { method: 'POST', path: base + 'start', body: {} });
  const { session } = await must(w, '주인', { method: 'POST', path: base + 'exchange', body: { state, code: 'guard-code' } });
  const run = { method: 'POST', path: base + 'run', body: { session, title: '목록', videoIds: ['guard0video'], privacyStatus: 'private', treeUrl: 'https://guard.example.test/v5/', description: 'https://guard.example.test/v5/' } };
  assert.equal((await w.send(other, run)).status, 400);
  await must(w, '주인', run);
}

async function notices(w) {
  const make = async (audience, live = true, more = {}) => {
    const { id } = await must(w, '관리자', { method: 'POST', path: '/api/admin/notices', body: { kind: 'service', priority: 'info', title: '공지', body: '본문', audience, channels: ['list'], ...more } });
    if (live) await must(w, '관리자', { method: 'POST', path: `/api/admin/notices/${id}/live`, body: {} });
    return id;
  };
  const later = new Date(Date.now() + 86_400_000).toISOString();
  const unseen = [await make('all', false), await make('role:admin'), await make('all', true, { startsAt: later })];
  const [ended, changed, never] = [await make('all'), await make('all'), await make('all')];
  const mark = (id, act) => ({ method: 'POST', path: `/api/notices/${id}/${act}` });
  const listed = (await must(w, other, { path: '/api/notices' })).items.map(item => item.id);
  assert.ok([ended, changed].every(id => listed.includes(id)) && !unseen.some(id => listed.includes(id)));
  for (const id of [ended, never]) await must(w, '관리자', { method: 'POST', path: `/api/admin/notices/${id}/end`, body: {} });
  await w.pool.query(`UPDATE lovetree_notices SET audience = 'role:admin' WHERE id = $1`, [changed]);
  for (const act of ['seen', 'click', 'dismiss']) {
    for (const id of unseen) await same(w, other, { method: 'POST' }, mark(id, act).path, { path: '/api/notices/00000000-0000-4000-8000-000000000000/' + act });
    for (const id of [ended, changed]) await must(w, other, mark(id, act));
    // 끝난 뒤에 처음 온 사람에게는 보인 적이 없다.
    assert.equal((await w.send('링크받음', mark(never, act))).status, 404);
  }
}

async function unreadable(w, seed) {
  const { pool } = w, table = 'lovetree_account_delete_pending';
  await pool.query(`ALTER TABLE ${table} RENAME TO guard_pending`);
  await pool.query(`CREATE VIEW ${table} AS SELECT product_id, subject_id, subject_hash, to_timestamp(1/0) AS requested_at FROM guard_pending`);
  const open = '/api/public/shares/' + seed.open.shareId;
  try {
    for (const role of [other, '탈퇴대기']) {
      const out = await w.send(role, { path: '/api/workspace' });
      assert.deepEqual([out.status, out.code], [503, 'auth_unavailable'], role);
      assert.match(out.body.error.message, /잠시 뒤 다시/);
    }
    await must(w, '손님', { path: open });
    await must(w, '손님', { path: '/api/notices' });
    await must(w, other, { path: '/api/account' });
  } finally {
    await pool.query(`DROP VIEW ${table}`);
    await pool.query(`ALTER TABLE guard_pending RENAME TO ${table}`);
  }
  // 다시 읽히면 바로 다음 요청부터 되고, 탈퇴를 기다리던 회원은 되살릴 수 있다.
  await must(w, other, { path: '/api/workspace' });
  assert.equal((await w.send('탈퇴대기', { path: '/api/workspace' })).code, 'account_delete_pending');
  await must(w, '탈퇴대기', { method: 'POST', path: '/api/account/restore', body: {} });
  await must(w, '탈퇴대기', { path: '/api/workspace' });
}

guardTests(test, '볼 수 없는 것은 없는 것과 같은 답을 준다', [
  ['다른 회원이 고치려는 비공개 발견과 월드컵과 놀이는 없는 번호와 같은 답이다', privateItems],
  ['나를 차단한 사람을 팔로우하면 없는 공개 아이디와 같은 답이다', blockedFollow],
  ['차단한 사이의 글은 번역도 읽기와 같은 답이다', blockedTranslation],
  ['다른 회원이 보낸 요청은 내 유튜브 연결을 끊지 않는다', youtube, 'PostgreSQL'],
  ['공지 표시는 보인 공지에만 남고 끝난 뒤에도 닫을 수 있다', notices, 'PostgreSQL'],
  ['탈퇴 대기인지 읽지 못하면 로그인한 요청을 멈추고 다시 읽히면 바로 열린다', unreadable, 'PostgreSQL']
]);

test('#3135 탈퇴 대기인지 읽지 못한 결과는 담아 두지 않고 손님은 묻지 않는다', async () => {
  let reads = 0, who = { productId: 'p', subjectId: 's' };
  const guard = createDeletedAccountGuard({ productId: 'p', authenticate: async () => who,
    account: { isDeleted: async () => false, pendingDeletion: async () => { reads += 1; if (reads === 1) throw new Error('읽기 실패'); return null; } } });
  const request = { method: 'GET', path: '/api/workspace', headers: {} };
  await assert.rejects(guard(request), error => error.status === 503 && error.code === 'auth_unavailable');
  assert.deepEqual(await guard(request), who);
  who = null;
  assert.equal(await guard(request), null);
  assert.equal(reads, 2);
});
