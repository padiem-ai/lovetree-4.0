// #818 1단계: 같은 노래의 다른 무대 추천 — 비공개 제외, 같은 사람 중복 한 번, 담은 사람 정보 없음, 담긴 수 순서.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createTree, editTree, addMoment} from '../src/domain.js';
import {createWorkspaceService} from '../server/workspace-service.js';
import {createMemoryWorkspaceRepo} from '../server/testing/memory-workspace-repo.js';
import {createMemoryShareRepo} from '../server/testing/memory-share-repo.js';
import {createMemoryCommunityRepo} from '../server/testing/memory-community-repo.js';
import {createMemoryTreeDiscoverRepo} from '../server/testing/memory-tree-discover-repo.js';
import {createCommunityService} from '../server/community-service.js';

const PRODUCT = 'lovetree-test', principal = s => ({productId: PRODUCT, subjectId: s});
const CLOCK = '2026-11-01T00:00:00.000Z';
const V = id => 'https://www.youtube.com/watch?v=' + id;

function setup() {
  const workspaceRepo = createMemoryWorkspaceRepo(), workspace = createWorkspaceService({repo: workspaceRepo, productId: PRODUCT});
  const shareRepo = createMemoryShareRepo(), rows = []; let n = 0;
  const save = async (subject, title, moments) => {
    let tree = createTree({subject: '좋아하는 대상', title, note: '기록', emotion: '설렘', date: '2026-11-01', url: moments[0].url}, CLOCK);
    tree = editTree(tree, {title, subject: tree.subject, coverMomentId: ''});
    tree.moments[0].title = moments[0].title; tree.moments[0].keywords = moments[0].keywords || [];
    if (moments[0].startSeconds !== undefined) tree.moments[0].startSeconds = moments[0].startSeconds; // #1316
    for (const m of moments.slice(1)) {
      tree = addMoment(tree, {title: m.title, note: '기록', emotion: '설렘', date: '2026-11-01', url: m.url}, tree.moments[0].id, CLOCK);
      tree.moments.at(-1).keywords = m.keywords || [];
      if (m.startSeconds !== undefined) tree.moments.at(-1).startSeconds = m.startSeconds; // #1316
    }
    while (tree.moments.length < 3) tree = addMoment(tree, {title: '담은 순간', note: '기록', emotion: '설렘', date: '2026-11-01', url: ''}, tree.moments[0].id, CLOCK);
    await workspace.write(principal(subject), {state: {version: 1, trees: [tree]}, expectedRevision: 0, clientKey: 'seed-' + subject + '-' + (++n)});
    const shareId = 'fshare' + String(n).padStart(20, '0');
    rows.push(await shareRepo.create({productId: PRODUCT, shareId, subjectId: subject, treeId: tree.id, entryMomentId: tree.moments[0].id, view: 'book', momentCount: tree.moments.length}));
    return {tree, shareId};
  };
  const discoverRepo = createMemoryTreeDiscoverRepo();
  const communityRepo = createMemoryCommunityRepo({isPrivateTree: (p, s, t) => t === privateId, isDiscoverOn: (p, s, t) => discoverRepo.isOn(p, s, t)});
  let privateId = null;
  const service = createCommunityService({communityRepo, shareRepo, workspaceRepo, productId: PRODUCT, admin: {roleFor: async v => v.subjectId === 'honor' ? 'ai_customer' : null}});
  return {service, rows, save, discoverRepo, communityRepo, workspaceRepo, shareRepo, setPrivate: id => { privateId = id; }, seed: () => communityRepo.seedShares(rows)};
}

test('#818 같은 노래의 다른 무대를 담은 수 순으로 주고 비공개·사람 정보는 넣지 않는다', async () => {
  const d = setup();
  const base = await d.save('alice', '기준 트리', [{title: '기준 무대', url: V('base1111111'), keywords: ['노래:슈퍼샤이']}]);
  // 같은 노래, 다른 영상 2개: 하나는 두 사람이(중복 포함), 하나는 한 사람이.
  await d.save('bob', '밥 트리', [
    {title: '다른 무대 1', url: V('aaaa1111111'), keywords: ['노래:슈퍼샤이']},
    {title: '다른 무대 1 복제', url: V('aaaa1111111'), keywords: ['노래:슈퍼샤이']}
  ]);
  await d.save('carol', '캐럴 트리', [{title: '다른 무대 1', url: V('aaaa1111111'), keywords: ['노래:슈퍼샤이']}]);
  await d.save('dave', '데이브 트리', [{title: '다른 무대 2', url: V('bbbb2222222'), keywords: ['노래:슈퍼샤이']}]);
  // AI 명예회원만 담은 영상: 사람 수 0, AI 수 1로 뒤에.
  await d.save('honor', '명예 트리', [{title: '명예 무대', url: V('cccc3333333'), keywords: ['노래:슈퍼샤이']}]);
  // 비공개 트리의 영상은 세지 않는다.
  const priv = await d.save('erin', '비공개 트리', [{title: '비공개 무대', url: V('dddd4444444'), keywords: ['노래:슈퍼샤이']}]);
  d.setPrivate(priv.tree.id);
  for (const row of d.rows) await d.discoverRepo.set({productId: PRODUCT, subjectId: row.subjectId, treeId: row.treeId, discover: true});
  d.seed();
  const baseMoment = base.tree.moments[0];
  const res = await d.service.fanPicks({momentId: baseMoment.id, shareId: base.shareId, viewerSubjectId: null});
  const ids = res.items.map(i => i.videoId);
  assert.deepEqual(ids, ['aaaa1111111', 'bbbb2222222', 'cccc3333333'], '담긴 수 순서: 사람 2명(중복 한 번) → 1명 → AI만');
  assert.equal(res.items[0].fanCount, 2, '같은 사람이 두 번 담은 것은 한 번으로 셈');
  assert.equal(res.items[0].aiCount, 0);
  assert.equal(res.items[2].fanCount, 0);
  assert.equal(res.items[2].aiCount, 1);
  assert.ok(!ids.includes('dddd4444444'), '비공개 트리는 세지 않음');
  assert.ok(!ids.includes('base1111111'), '기준 영상 자체는 없음');
  const raw = JSON.stringify(res);
  for (const who of ['alice', 'bob', 'carol', 'dave', 'honor', 'erin', 'subjectId', 'handle']) assert.ok(!raw.includes(who), '담은 사람 정보 없음: ' + who);
});

// #2368 1단계: 자동 태그 노래 key로 다른 공개 순간을 순간 단위로 돌려준다 — 새 표 없이 조회만.
test('#2368 같은 노래 다른 공개 순간: 같은 노래 셋 중 기준 제외 둘, 다른 노래·비공개·같은 영상 제외', async () => {
  const songTag = hex => ({ key: 'song:h' + hex, type: 'song', label: '슈퍼샤이' });
  const otherTag = hex => ({ key: 'song:h' + hex, type: 'song', label: '다른노래' });
  const rowsByVideo = {
    base1111111: { status: 'done', tags: [songTag('0123456789')] },
    aaaa1111111: { status: 'done', tags: [songTag('0123456789')] },
    bbbb2222222: { status: 'done', tags: [songTag('0123456789')] },
    cccc3333333: { status: 'done', tags: [otherTag('abcdef0123')] },
    dddd4444444: { status: 'done', tags: [songTag('0123456789')] },
    eeee5555555: { status: 'done', tags: [songTag('0123456789')] }
  };
  const videoAutoTagsRepo = { async getMany(ids) { const out = new Map(); for (const id of ids) if (rowsByVideo[id]) out.set(id, rowsByVideo[id]); return out; } };
  const d = setup();
  const base = await d.save('alice', '기준 트리', [
    { title: '슈퍼샤이 직캠 무대', url: V('base1111111'), keywords: [] }
  ]);
  await d.save('bob', '밥 트리', [
    { title: '슈퍼샤이 무대 A', url: V('aaaa1111111'), keywords: [] },
    { title: '슈퍼샤이 무대 B', url: V('bbbb2222222'), keywords: [] },
    { title: '다른 노래 무대', url: V('cccc3333333'), keywords: [] },
    { title: '같은 영상 무대', url: V('base1111111'), keywords: [] }
  ]);
  await d.save('carol', '캐럴 트리', [{ title: '슈퍼샤이 무대 C', url: V('dddd4444444'), keywords: [] }]);
  const priv = await d.save('erin', '비공개 트리', [{ title: '슈퍼샤이 무대 D', url: V('eeee5555555'), keywords: [] }]);
  d.setPrivate(priv.tree.id);
  for (const row of d.rows) await d.discoverRepo.set({ productId: PRODUCT, subjectId: row.subjectId, treeId: row.treeId, discover: true });
  d.seed();
  const handleRepo = { handlesFor: async ({ subjectIds }) => new Map(subjectIds.map(id => [id, { handle: id + '_fan', email: id + '@example.test', displayName: '실명-' + id }])) };
  const service = createCommunityService({
    communityRepo: d.communityRepo, shareRepo: d.shareRepo, workspaceRepo: d.workspaceRepo, productId: PRODUCT,
    admin: { roleFor: async () => null }, videoAutoTagsRepo, handleRepo
  });
  const res = await service.sameSongMoments({ momentId: base.tree.moments[0].id, shareId: base.shareId, viewerSubjectId: null });
  const vids = res.items.map(i => i.videoId);
  assert.ok(!vids.includes('base1111111'), '기준 순간·같은 영상 제외');
  assert.ok(!vids.includes('cccc3333333'), '다른 노래 제외');
  assert.ok(!vids.includes('eeee5555555'), '비공개 트리 제외');
  assert.equal(vids.length, 3, '같은 노래 다른 공개 순간 셋: ' + JSON.stringify(vids));
  const raw = JSON.stringify(res);
  for (const secret of ['"alice"', '"bob"', '"carol"', '"erin"', '@example.test', '실명-', 'subjectId']) assert.ok(!raw.includes(secret), '주인 내부 정보 없음: ' + secret);
  assert.ok(res.items.every(i => i.owner && i.owner.handle && i.owner.handle.endsWith('_fan')), 'handle만 실린다: ' + JSON.stringify(res.items.map(i => i.owner)));
  // 같은 노래가 없으면 빈 목록(줄 숨김과 같다).
  const empty = await service.sameSongMoments({ momentId: '없는순간', shareId: base.shareId, viewerSubjectId: null });
  assert.deepEqual(empty.items, [], '없는 기준 순간이면 빈 목록');
});

// #1316 1단계(대표 11-26 방향 바꿈): 같은 영상에서 다른 팬들이 담은 장면 — #818과 같은 공개 재료, 응답은 시작 초·사람 수만.
test('#1316 다른 팬들이 담은 장면: 비공개·숨긴 순간·제재·시험·AI 명예회원·다른 영상·본인은 세지 않는다', async () => {
  const d = setup();
  const S = V('scene111111');
  const saveAt = (who, title, starts) => d.save(who, title, starts.map((s, i) => ({ title: title + ' ' + (i + 1), url: S, startSeconds: s })));
  await saveAt('alice', '앨리스 트리', [132, 133]); // 같은 사람이 두 번 담아도 한 표
  await saveAt('bob', '밥 트리', [133]);
  await saveAt('carol', '캐럴 트리', [138]);
  const priv = await saveAt('erin', '비공개 트리', [134]);
  const hid = await saveAt('frank', '숨긴 순간 트리', [135, 900, 950, 1000]); // 숨긴 뒤에도 트리는 둘러보기에 남는다
  await saveAt('gina', '제재 트리', [136]);
  await saveAt('honor', '명예 트리', [135]);
  await saveAt('qa', '시험 트리', [135]);
  await d.save('yan', '다른 영상 트리', [{ title: '다른 영상', url: V('other111111'), startSeconds: 134 }]);
  d.setPrivate(priv.tree.id);
  for (const row of d.rows) await d.discoverRepo.set({ productId: PRODUCT, subjectId: row.subjectId, treeId: row.treeId, discover: true });
  d.seed();
  await d.communityRepo.setMomentHidden({ productId: PRODUCT, subjectId: 'frank', treeId: hid.tree.id, momentId: hid.tree.moments[0].id, hidden: true, actorSubjectId: 'admin' });
  await d.communityRepo.applySanction({ productId: PRODUCT, subjectId: 'gina', kind: 'suspend_permanent', actorSubjectId: 'admin' });
  const roles = { honor: 'ai_customer', qa: 'tester' };
  const service = createCommunityService({
    communityRepo: d.communityRepo, shareRepo: d.shareRepo, workspaceRepo: d.workspaceRepo, productId: PRODUCT,
    admin: { roleFor: async v => roles[v.subjectId] || null }
  });
  const visitor = await service.sceneFanPicks({ videoId: 'scene111111', viewerSubjectId: null });
  assert.deepEqual(visitor.items, [{ startSeconds: 133, fanCount: 3 }], '앨리스(132)·밥(133)·캐럴(138)만 — 대표 2:13');
  const withAi = await service.sceneFanPicks({ videoId: 'scene111111', viewerSubjectId: null, includeAi: true });
  assert.deepEqual(withAi.items, [{ startSeconds: 133, fanCount: 4 }], '시험·확인용 설정이 켜졌을 때만 AI 명예회원도 센다(시험 계정은 그래도 뺀다)');
  const mine = await service.sceneFanPicks({ videoId: 'scene111111', viewerSubjectId: 'alice' });
  assert.deepEqual(mine.items, [], '본인이 보면 다른 팬은 2명이라 후보가 없다');
  const raw = JSON.stringify([visitor, withAi]);
  for (const who of ['alice', 'bob', 'carol', 'erin', 'frank', 'gina', 'honor', 'qa', 'subjectId', 'handle', 'shareId']) assert.ok(!raw.includes(who), '담은 사람 정보 없음: ' + who);
  assert.deepEqual((await service.sceneFanPicks({ videoId: '짧다' })).items, [], '영상 id 형식이 아니면 빈 목록');
});
