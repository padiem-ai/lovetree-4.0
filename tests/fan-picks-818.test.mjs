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
    for (const m of moments.slice(1)) {
      tree = addMoment(tree, {title: m.title, note: '기록', emotion: '설렘', date: '2026-11-01', url: m.url}, tree.moments[0].id, CLOCK);
      tree.moments.at(-1).keywords = m.keywords || [];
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
  return {service, rows, save, discoverRepo, communityRepo, setPrivate: id => { privateId = id; }, seed: () => communityRepo.seedShares(rows)};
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
