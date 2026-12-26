import assert from 'node:assert/strict';
import test from 'node:test';
import { MARK, freshId, guardTests, handleOf, keyed, must, plant, share, subjectOf, treeOf } from './helpers/guard-roles-3135.mjs';

const other = '다른회원';
const revision = async (w, role) => (await must(w, role, { path: '/api/workspace' })).revision;
const refuse = async (w, t, role, request, status, code) => {
  const out = await w.send(role, request);
  const label = `${role} ${request.method || 'GET'} ${request.path.replace(/[A-Za-z0-9_-]{20,}|tree-[A-Za-z0-9-]+/g, '{번호}')}`;
  assert.deepEqual([out.status, out.code], [status, code], label);
  assert.equal(out.text.includes(MARK), false, label + ' 응답에 비공개 표시가 없다');
  t.diagnostic(`${label} ${status}`);
  return out;
};
const owned = async w => JSON.stringify([await w.snapshot(subjectOf['주인']), (await w.send('주인', { path: '/api/workspace' })).text]);

async function mixed(w, seed, t) {
  const { secret, open, mine } = seed, own = mine[other], before = await owned(w);
  const [moment] = secret.momentIds, spot = `/api/community/shares/${own.shareId}/moments/${moment}`;
  const save = async treeId => ({ treeId, expectedSubject: subjectOf[other], expectedRevision: await revision(w, other), allowDuplicate: true });
  // 내 트리를 미리 볼 때 남의 순간 번호를 끼워도 내 순간만 나온다.
  const { preview } = await must(w, other, { method: 'POST', path: '/api/shares/preview', body: { treeId: own.treeId, view: 'book', entryMomentId: moment } });
  assert.equal(JSON.stringify(preview).includes(MARK), false);
  assert.ok(preview.tree.moments.every(one => own.momentIds.includes(one.id)));
  await refuse(w, t, other, { method: 'POST', path: `/api/visits/${open.shareId}/moments/${moment}/save`, headers: keyed(), body: await save(own.treeId) }, 404, 'moment_not_found');
  await refuse(w, t, other, { method: 'POST', path: `/api/visits/${open.shareId}/tree/save`, headers: keyed(), body: { expectedSubject: subjectOf[other], expectedRevision: await revision(w, other), momentIds: [moment] } }, 404, 'moment_not_found');
  await refuse(w, t, other, { method: 'POST', path: `/api/visits/${open.shareId}/moments/${open.momentIds[0]}/save`, headers: keyed(), body: await save(secret.treeId) }, 404, 'target_tree_not_found');
  await refuse(w, t, other, { method: 'POST', path: spot + '/comments', headers: keyed(), body: { body: '댓글' } }, 404, 'moment_not_found');
  await refuse(w, t, other, { method: 'PUT', path: spot + '/reaction', body: { kind: 'heart' } }, 404, 'moment_not_found');
  await refuse(w, t, other, { method: 'POST', path: '/api/text-translations', body: { source_kind: 'moment_title', source_id: moment, share_id: open.shareId, target_lang: 'en' } }, 404, 'moment_not_found');
  await refuse(w, t, other, { method: 'PUT', path: '/api/community/me/profile', body: { representativeTreeId: secret.treeId } }, 400, 'profile_tree_not_public');
  const prefs = await must(w, other, { method: 'PUT', path: '/api/v5/match-prefs', body: { matchOn: true, treeIds: [secret.treeId] } });
  assert.deepEqual(prefs.treeIds, [], '남의 트리는 고른 것으로 남지 않는다');
  if (!w.memory) {
    for (const path of ['tree-tidy', 'tree-review', 'intro', 'more-videos', 'find']) await refuse(w, t, other, { method: 'POST', path: '/api/ai-assist/' + path, body: { tree_id: secret.treeId } }, 404, 'tree_not_found');
    await refuse(w, t, other, { method: 'POST', path: '/api/ai-assist/find', body: { tree_id: own.treeId, moment_id: moment } }, 404, 'moment_not_found');
  }
  assert.equal(await owned(w), before);
}

async function wrongComment(w, seed, t) {
  const spot = `/api/community/shares/${seed.mine[other].shareId}`, elsewhere = `/api/community/shares/${seed.open.shareId}`;
  const { comment } = await must(w, '주인', { method: 'POST', path: spot + '/comments', headers: keyed(), body: { body: '제자리 댓글' } });
  for (const base of [elsewhere, `${elsewhere}/moments/${seed.open.momentIds[0]}`]) {
    await refuse(w, t, '주인', { method: 'PATCH', path: `${base}/comments/${comment.id}`, body: { body: '바꾼 댓글' } }, 404, 'comment_not_found');
    await refuse(w, t, '주인', { method: 'DELETE', path: `${base}/comments/${comment.id}` }, 404, 'comment_not_found');
  }
  const { comments } = await must(w, '주인', { path: spot + '/comments' });
  assert.equal(comments.find(one => one.id === comment.id).body, '제자리 댓글');
}

async function sameNumber(w, seed) {
  const { treeId } = seed.secret, role = '링크받음', before = await owned(w);
  await must(w, role, { method: 'PATCH', path: '/api/workspace', body: { expectedRevision: await revision(w, role), clientKey: freshId('save'), expectedSubject: subjectOf[role], trees: { upsert: [treeOf(treeId, '베낀나무')], remove: [] } } });
  await must(w, role, { method: 'PUT', path: `/api/trees/${treeId}/visibility`, body: { visibility: 'public' } });
  const { preview } = await must(w, role, { method: 'POST', path: '/api/shares/preview', body: { treeId, view: 'book' } });
  assert.equal(preview.tree.title, '베낀나무 트리');
  assert.equal(JSON.stringify(preview).includes(MARK), false);
  assert.equal((await must(w, '주인', { path: `/api/trees/${treeId}/visibility` })).visibility, 'private');
  assert.equal(await owned(w), before);
}

/** 거둔 주소와 나만 보기로 돌린 트리에서, 남은 번호로 할 수 있는 요청들. */
async function oldAddress(w, seed, t, how, status, code) {
  const own = seed.mine[other], old = await share(w, '주인', await plant(w, '주인'));
  const base = `/api/community/shares/${old.shareId}`, spot = `${base}/moments/${old.momentIds[0]}`;
  const { comment } = await must(w, other, { method: 'POST', path: base + '/comments', headers: keyed(), body: { body: '먼저 남긴 댓글' } });
  await must(w, other, { method: 'PUT', path: base + '/reaction', body: { kind: 'heart' } });
  await must(w, '주인', { method: 'PUT', path: '/api/v5/share-state', body: { shareId: old.shareId, state: { form: 'heart', n: 30, days: 12 } } });
  assert.ok((await w.send('손님', { path: '/api/public/shares/' + old.shareId })).text.includes(MARK), '닫기 전에는 보인다');
  await how(old);
  const before = await owned(w);
  for (const role of [other, '손님']) {
    for (const path of [base + '/comments', base + '/stats', spot + '/comments', '/api/v5/share-state?shareId=' + old.shareId, '/api/v5/tree-extras?shareId=' + old.shareId]) await refuse(w, t, role, { path }, status, code);
    for (const path of [`/api/public/moments?shareIds=${old.shareId}&each=4`, '/api/public/moments?shareId=' + old.shareId, '/api/public/moments', '/api/community/moment-stats?shareIds=' + old.shareId,
      '/api/public/people/' + handleOf['주인'], '/api/community/shares', '/api/community/sitemap-shares']) {
      const out = await w.send(role, { path });
      assert.equal(out.status, 200, path.split('?')[0]);
      assert.equal(out.text.includes(MARK) || out.text.includes(old.treeId), false, path.split('?')[0] + ' 목록에 남아 있지 않다');
      if (!path.includes(old.shareId)) assert.equal(out.text.includes(old.shareId), false);
    }
  }
  for (const [method, path, body] of [['POST', base + '/comments', { body: '뒤늦은 댓글' }], ['PUT', base + '/favorite'], ['PUT', base + '/reaction', { kind: 'heart' }],
    ['PUT', spot + '/reaction', { kind: 'heart' }], ['POST', spot + '/comments', { body: '뒤늦은 댓글' }], ['POST', base + '/block'],
    ['POST', '/api/text-translations', { source_kind: 'tree_title', source_id: old.shareId, share_id: old.shareId, target_lang: 'en' }],
    ['PATCH', '/api/community/comments/' + comment.id, { body: '뒤늦게 고친 댓글' }]]) await refuse(w, t, other, { method, path, body, headers: keyed() }, status, code);
  for (const path of ['acts/said', 'acts/liked', 'planted', 'favorites']) assert.equal((await w.send(other, { path: '/api/community/me/' + path })).text.includes(MARK), false, path);
  assert.equal(await owned(w), before);
  return { own, old };
}

async function revoked(w, seed, t) {
  const { own, old } = await oldAddress(w, seed, t, one => must(w, '주인', { method: 'DELETE', path: '/api/shares/' + one.shareId }), 410, 'share_revoked');
  // 거둔 주소는 링크를 받은 사람에게도 닫힌다.
  for (const role of [other, '손님']) for (const kind of ['shares', 'visits']) await refuse(w, t, role, { path: `/api/public/${kind}/${old.shareId}` }, 410, 'share_revoked');
  const expected = { expectedSubject: subjectOf[other], expectedRevision: await revision(w, other) };
  await refuse(w, t, other, { method: 'POST', path: `/api/visits/${old.shareId}/tree/save`, headers: keyed(), body: expected }, 410, 'share_revoked');
  await refuse(w, t, other, { method: 'POST', path: `/api/visits/${old.shareId}/moments/${old.momentIds[0]}/save`, headers: keyed(), body: { ...expected, treeId: own.treeId, allowDuplicate: true } }, 410, 'share_revoked');
}

const hidden = (w, seed, t) => oldAddress(w, seed, t, one => must(w, '주인', { method: 'PUT', path: `/api/trees/${one.treeId}/visibility`, body: { visibility: 'private' } }), 403, 'share_private');

async function twice(w, seed, t) {
  const own = seed.mine[other], base = `/api/community/shares/${own.shareId}`, headers = keyed();
  const count = async () => (await must(w, '주인', { path: base + '/comments' })).comments.length;
  const start = await count();
  const say = { method: 'POST', path: base + '/comments', headers, body: { body: '한 번만 남을 댓글' } };
  const first = await must(w, '주인', say), again = await must(w, '주인', say);
  assert.equal(first.comment.id, again.comment.id);
  assert.equal(await count(), start + 1);
  const copy = { method: 'POST', path: `/api/visits/${seed.open.shareId}/tree/save`, headers: keyed(), body: { expectedSubject: subjectOf[other], expectedRevision: await revision(w, other) } };
  const trees = async () => (await must(w, other, { path: '/api/workspace' })).state.trees.length;
  const had = await trees();
  const [one, two] = [await must(w, other, copy), await must(w, other, copy)];
  assert.equal(one.treeId, two.treeId);
  assert.equal(await trees(), had + 1);
  const old = await share(w, '주인', await plant(w, '주인'));
  const revoke = { method: 'DELETE', path: '/api/shares/' + old.shareId };
  await must(w, '주인', revoke);
  await w.send('주인', revoke);
  await refuse(w, t, other, { path: '/api/public/shares/' + old.shareId }, 410, 'share_revoked');
  const block = { method: 'POST', path: `/api/community/people/${handleOf['코드있음']}/block` };
  const blocks = async () => (await must(w, '주인', { path: '/api/community/me/blocks' })).items.length;
  const others = await blocks();
  await must(w, '주인', block); await must(w, '주인', block);
  assert.equal(await blocks(), others + 1);
  await must(w, '주인', { method: 'DELETE', path: '/api/community/me/blocks/' + handleOf['코드있음'] });
  assert.equal(await blocks(), others);
}

guardTests(test, '번호나 주소를 바꿔 써도 남의 것에 닿지 않는다', [
  ['내 트리 번호에 남의 순간 번호를 끼워 넣을 수 없다', mixed],
  ['댓글은 제자리가 아닌 주소로 고치거나 삭제할 수 없다', wrongComment],
  ['남의 트리와 번호가 같은 내 트리를 공개해도 남의 트리는 그대로다', sameNumber],
  ['거둔 공유 주소로는 읽지도 남기지도 담지도 못한다', revoked],
  ['나만 보기로 돌린 트리는 목록에서 빠지고 옛 번호로 댓글과 마음을 남길 수 없다', hidden],
  ['같은 요청을 두 번 보내도 한 번만 남는다', twice]
]);
