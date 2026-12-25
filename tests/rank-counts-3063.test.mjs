// #3063: 순위 화면이 아직 못 보이는 수. 화면은 그대로 두고 서버만 센다.
// 오늘·이번 주는 한국 시각(월요일 0시, UTC+9, 서머타임 없음)이다.
// 고치기 전에는 이 주소가 없어 실패해야 한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryFollowRepo } from '../server/testing/memory-follow-repo.js';
import { createCommunityHandler, createCommunityService } from '../server/community-service.js';
import { koreaDay, koreaWeek } from '../server/rank-spans.js';
import { ApiError } from '../server/errors.js';

const PRODUCT = 'lovetree-test';
const FIXED = Date.parse('2026-11-22T15:00:00.000Z');
const TODAY = '2026-11-22T15:00:00.000Z';
const WEEK = '2026-11-24T00:00:00.000Z';
const OLD = '2026-11-20T00:00:00.000Z';
const EDGE = '2026-11-23T15:00:00.000Z';
const SAVED = '2026-11-02T03:04:05.000Z';
const PHOTO = 'https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';
const SHORTS = 'https://www.youtube.com/shorts/abcdefghijk';
const cmp = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const principal = subjectId => ({ productId: PRODUCT, subjectId });
const shareOf = mark => mark.repeat(24);

test('한국 시각의 오늘과 이번 주는 월요일 0시를 경계로 나눈다', () => {
  assert.deepEqual(koreaDay(FIXED), { since: TODAY, until: EDGE });
  assert.deepEqual(koreaWeek(FIXED), { since: TODAY, until: '2026-11-29T15:00:00.000Z' });
  const sunday = Date.parse('2026-11-22T14:59:59.999Z');
  assert.equal(koreaDay(sunday).until, TODAY);
  assert.equal(koreaWeek(sunday).until, TODAY);
});

function makeTree(subject, extras) {
  // 트리 제목은 공개 필드라 회원 번호(subject)와 같은 값으로 두면 '회원 번호 누출' 검사가 제목에 걸린다.
  let tree = createTree({ subject, title: 'tree', note: '기록', emotion: '설렘', date: '2026-11-01', url: PHOTO }, SAVED);
  tree.title = 'tree';
  tree.moments[0].title = 'root';
  for (const extra of extras) {
    tree = addMoment(tree, {
      title: extra.title, note: '기록', emotion: '설렘', date: '2026-11-01', url: extra.url || PHOTO
    }, tree.moments[0].id, extra.at || SAVED);
    if (extra.private) tree.moments.at(-1).private = true;
  }
  return tree;
}

async function build(hasRealCustomers) {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  const specs = [
    ['subja', 'alice', [
      { title: 'shorts', url: SHORTS },
      { title: 'secret', private: true },
      { title: 'hidden' },
      { title: 'week' },
      { title: 'edge' }
    ]],
    ['subjb', 'bob', [{ title: 'bob' }]],
    ['subjai', 'ai', [{ title: 'ai' }]],
    ['subjnone', 'none', [{ title: 'none' }]],
    ['subjblock', 'block', [{ title: 'block' }]],
    ['subjtest', 'tester', [{ title: 'tester' }]],
    ['subjunk', 'unknown', [{ title: 'unknown' }]],
    ['subjstop', 'stop', [{ title: 'stop' }]],
    ['subjpend', 'pend', [{ title: 'pend' }]],
    ['subjpriv', 'priv', [{ title: 'priv' }]],
    ['subjhide', 'hide', [{ title: 'hide' }]],
    ['subjoff', 'off', [{ title: 'off' }]]
  ];
  const trees = new Map();
  const shares = [];
  let n = 0;
  for (const [subjectId, mark, extras] of specs) {
    const tree = makeTree(subjectId, extras);
    await workspace.write(principal(subjectId), {
      state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-' + mark
    });
    trees.set(mark, tree);
    shares.push({
      productId: PRODUCT, shareId: shareOf(mark[0] === 'a' && mark !== 'ai' ? 'a' : mark[0]), status: 'active',
      subjectId, treeId: tree.id, momentCount: tree.moments.length, createdAt: SAVED
    });
    n += 1;
  }
  // 공유 아이디는 계정마다 한 글자로 고정한다. alice 는 a, ai 는 c(고객).
  const idOf = {
    alice: shareOf('a'), bob: shareOf('b'), ai: shareOf('c'), none: shareOf('n'), block: shareOf('k'),
    tester: shareOf('t'), unknown: shareOf('u'), stop: shareOf('s'), pend: shareOf('p'),
    priv: shareOf('v'), hide: shareOf('h'), off: shareOf('d')
  };
  for (const row of shares) {
    const mark = [...trees.entries()].find(([, tree]) => tree.id === row.treeId)[0];
    row.shareId = idOf[mark];
  }
  const roles = { subjtest: 'tester', subjai: 'ai_customer', subjaifan: 'ai_customer', subjtestfan: 'tester' };
  const roleFor = async ({ subjectId }) => {
    if (subjectId === 'subjunk') throw new Error('role down');
    return Object.prototype.hasOwnProperty.call(roles, subjectId) ? roles[subjectId] : null;
  };
  const privateTrees = new Set([trees.get('priv').id]);
  const discoverOff = new Set([trees.get('off').id]);
  let clock = TODAY;
  const communityRepo = createMemoryCommunityRepo({
    now: () => clock,
    hasRealCustomers,
    roleFor,
    isPrivateTree: async (_productId, _subjectId, treeId) => privateTrees.has(treeId),
    isDiscoverOn: async (_productId, _subjectId, treeId) => !discoverOff.has(treeId)
  });
  communityRepo.seedShares(shares);
  const alice = trees.get('alice');
  const hidden = alice.moments.find(moment => moment.title === 'hidden');
  await communityRepo.setMomentHidden({
    productId: PRODUCT, subjectId: 'subja', treeId: alice.id, momentId: hidden.id, hidden: true, actorSubjectId: 'admin'
  });
  await communityRepo.setShareHidden({ productId: PRODUCT, shareId: idOf.hide, hidden: true, actorSubjectId: 'admin' });
  await communityRepo.applySanction({ productId: PRODUCT, subjectId: 'subjstop', kind: 'suspend', actorSubjectId: 'admin' });
  await communityRepo.applySanction({ productId: PRODUCT, subjectId: 'subjstopfan', kind: 'suspend', actorSubjectId: 'admin' });
  await communityRepo.applySanction({ productId: PRODUCT, subjectId: 'subjpendfan', kind: 'suspend', actorSubjectId: 'admin' });
  communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'subjpend', pending: true });
  communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'subjpendfan', pending: true });
  // 정지 팬의 제재는 위에서 걸었다. 탈퇴 대기 팬은 정지와 겹치면 어느 쪽이 뺐는지 가려지니 정지는 풀고 대기만 남긴다.
  await communityRepo.applySanction({ productId: PRODUCT, subjectId: 'subjpendfan', kind: 'lift', actorSubjectId: 'admin' });
  await communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: 'subjmean', blockedSubjectId: 'subja' });
  await communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: 'subjview', blockedSubjectId: 'subjblock' });

  const moment = (mark, title) => trees.get(mark).moments.find(item => item.title === title).id;
  const heart = async (mark, title, givers, at) => {
    clock = at;
    for (const subjectId of givers) {
      await communityRepo.setMomentReaction({
        productId: PRODUCT, shareId: idOf[mark], momentId: title === 'gone' ? 'gone-moment' : moment(mark, title),
        subjectId, enabled: true
      });
    }
  };
  await heart('alice', 'root', ['subjg1', 'subjg2', 'subjtestfan', 'subjaifan', 'subjmean'], TODAY);
  await heart('alice', 'root', ['subjold'], OLD);
  await heart('alice', 'shorts', ['subjh1', 'subjh2', 'subjh3', 'subjh4', 'subjh5'], TODAY);
  await heart('alice', 'secret', ['subjx1', 'subjx2', 'subjx3', 'subjx4', 'subjx5'], TODAY);
  await heart('alice', 'hidden', ['subjz1', 'subjz2', 'subjz3', 'subjz4'], TODAY);
  await heart('alice', 'week', ['subjweek'], WEEK);
  await heart('alice', 'edge', ['subjedge'], EDGE);
  await heart('alice', 'gone', ['subjgone'], TODAY);
  await heart('bob', 'bob', ['subjbob'], TODAY);
  await heart('ai', 'ai', ['subjaifan2'], TODAY);
  await heart('none', 'none', ['subjnonefan'], TODAY);
  await heart('block', 'block', ['subjblockfan'], TODAY);
  for (const mark of ['tester', 'unknown', 'stop', 'pend', 'priv', 'hide', 'off']) {
    await heart(mark, mark, ['subjg1', 'subjg2', 'subjg3'], TODAY);
  }
  await heart('alice', 'root', ['subjstopfan', 'subjpendfan'], TODAY);

  const vote = (target, subjectId, at, counted = true) => communityRepo.recordVote({
    productId: PRODUCT, targetKind: 'tree', targetId: idOf[target], subjectId, votedAt: at, counted
  });
  await vote('alice', 'subjv1', TODAY);
  await vote('alice', 'subjv2', TODAY);
  await vote('alice', 'subjaifan', TODAY);
  await vote('alice', 'subjyoung', TODAY, false);
  await vote('alice', 'subjoldvote', OLD);
  await vote('alice', 'subjstopfan', TODAY);
  await vote('bob', 'subjv3', TODAY);
  await vote('ai', 'subjv4', TODAY);
  await vote('block', 'subjv5', TODAY);
  await vote('tester', 'subjv6', TODAY);
  await vote('stop', 'subjv7', TODAY);

  // 팔로워도 공개 아이디가 있어야 센다(#3135). subjbare 만 공개 아이디가 없다.
  const handles = {
    subja: 'alice_fan', subjb: 'bob_fan', subjai: 'ai_fan', subjblock: 'blocked_fan',
    subjf1: 'fan_one', subjf2: 'fan_two', subjf3: 'fan_three', subjf4: 'fan_four', subjf5: 'fan_five', subjf6: 'fan_six', subjf7: 'fan_seven',
    subjtestfan: 'fan_test', subjaifan: 'fan_ai', subjweekfan: 'fan_week', subjoldfan: 'fan_old', subjstopfan: 'fan_stop', subjpendfan: 'fan_pend', subjmean: 'fan_mean'
  };
  const handleRepo = {
    async handlesFor({ subjectIds }) {
      const map = new Map();
      for (const id of subjectIds) if (handles[id]) map.set(id, { handle: handles[id] });
      return map;
    }
  };
  const followRepo = createMemoryFollowRepo({ communityRepo, handleRepo, now: () => TODAY, hasRealCustomers });
  const follow = (follower, followee, at) => followRepo.seed({
    productId: PRODUCT, followerSubjectId: follower, followeeSubjectId: followee, createdAt: at
  });
  follow('subjf1', 'subja', TODAY);
  follow('subjf2', 'subja', TODAY);
  follow('subjtestfan', 'subja', TODAY);
  follow('subjbare', 'subja', TODAY);
  follow('subjaifan', 'subja', TODAY);
  follow('subjweekfan', 'subja', WEEK);
  follow('subjoldfan', 'subja', OLD);
  follow('subjstopfan', 'subja', TODAY);
  follow('subjmean', 'subja', TODAY);
  follow('subjf3', 'subjb', TODAY);
  follow('subjpendfan', 'subjb', TODAY);
  follow('subjf4', 'subjai', TODAY);
  follow('subjf5', 'subjnone', TODAY);
  follow('subjf6', 'subjblock', TODAY);
  follow('subjf7', 'subjtest', TODAY);

  const service = createCommunityService({
    communityRepo, workspaceRepo, followRepo, handleRepo, productId: PRODUCT, hasRealCustomers,
    admin: { roleFor }, now: () => FIXED,
    shareRepo: { async list() { return []; } }
  });
  const handle = createCommunityHandler({
    productId: PRODUCT, service,
    authenticate: async request => {
      const account = request.headers?.account;
      if (!account) throw new ApiError(401, 'unauthenticated', 'login');
      return principal(account);
    }
  });
  return { service, handle, idOf, moment, trees };
}

const call = (handle, path, { account, query } = {}) => handle({
  method: 'GET', path, query: new URLSearchParams(query || ''),
  headers: account ? { account } : {}, body: ''
});
const ranks = (handle, kind, span, account) => call(handle, '/api/community/ranks', {
  account, query: 'kind=' + kind + '&span=' + span
});
const item = (shareId, momentId, hearts, handle) => handle
  ? { shareId, momentId, hearts, handle } : { shareId, momentId, hearts };
const byRank = rows => rows.slice().sort((a, b) => b.hearts - a.hearts || cmp(a.shareId, b.shareId) || cmp(a.momentId, b.momentId));

function momentRows(box, hasRealCustomers, viewer) {
  const { idOf, moment } = box;
  const rootHearts = hasRealCustomers ? 4 : 5;
  const rows = [
    item(idOf.alice, moment('alice', 'root'), rootHearts, 'alice_fan'),
    item(idOf.alice, moment('alice', 'shorts'), 5, 'alice_fan'),
    item(idOf.bob, moment('bob', 'bob'), 1, 'bob_fan'),
    item(idOf.none, moment('none', 'none'), 1)
  ];
  if (!hasRealCustomers) rows.push(item(idOf.ai, moment('ai', 'ai'), 1, 'ai_fan'));
  if (viewer !== 'subjview') rows.push(item(idOf.block, moment('block', 'block'), 1, 'blocked_fan'));
  return rows;
}

test('#3063 영상만 있는 마음이 아니라 공개 순간의 마음 순위는 전체·오늘·이번 주를 한국 시각으로 센다', async () => {
  const box = await build(false);
  const { handle, service, idOf, moment } = box;
  const today = await ranks(handle, 'moments', 'today', 'subjview');
  assert.equal(today.status, 200);
  const root = moment('alice', 'root');
  const shorts = moment('alice', 'shorts');
  assert.deepEqual(today.body.items, byRank(momentRows(box, false, 'subjview')));
  assert.equal(JSON.stringify(today.body).includes('subj'), false);
  assert.equal(JSON.stringify(today.body).includes('subjectId'), false);
  assert.equal(JSON.stringify(today.body).includes('readMs'), false);
  assert.equal(Number.isFinite(service.rankTimings.momentShares), true);
  assert.equal(Number.isFinite(service.rankTimings.momentHearts), true);
  const again = await ranks(handle, 'moments', 'today', 'subjview');
  assert.deepEqual(again.body, today.body);

  const guest = await ranks(handle, 'moments', 'today');
  assert.deepEqual(guest.body.items, byRank(momentRows(box, false, null)));

  const week = await ranks(handle, 'moments', 'week');
  const weekRows = momentRows(box, false, null).concat([
    item(idOf.alice, moment('alice', 'week'), 1, 'alice_fan'),
    item(idOf.alice, moment('alice', 'edge'), 1, 'alice_fan')
  ]);
  assert.deepEqual(week.body.items, byRank(weekRows));

  const all = await ranks(handle, 'moments', 'all');
  const allRows = weekRows.map(row => row.momentId === root ? { ...row, hearts: row.hearts + 1 } : row);
  assert.deepEqual(all.body.items, byRank(allRows));
  assert.ok(all.body.items.some(row => row.momentId === shorts && row.hearts === 5));

  const flagged = await build(true);
  const flaggedToday = await ranks(flagged.handle, 'moments', 'today');
  assert.deepEqual(flaggedToday.body.items, byRank(momentRows(flagged, true, null)));
  assert.ok(flaggedToday.body.items.every(row => row.shareId !== flagged.idOf.ai));
});

test('#3063 트리의 오늘 표와 러비의 기간 순위는 정지 · 탈퇴 대기 · 운영 플래그를 같이 지키고 같은 값이면 같은 차례이며, 러비의 팔로워는 팔로워 목록과 같은 사람만 센다(#3135)', async () => {
  const box = await build(false);
  const { handle, service, idOf } = box;
  const trees = await ranks(handle, 'trees', 'today');
  assert.equal(trees.status, 200);
  assert.deepEqual(trees.body.items, [
    { shareId: idOf.alice, votes: 3 },
    { shareId: idOf.bob, votes: 1 },
    { shareId: idOf.ai, votes: 1 },
    { shareId: idOf.block, votes: 1 }
  ]);
  assert.equal(Number.isFinite(service.rankTimings.treeVotes), true);
  assert.equal(JSON.stringify(trees.body).includes('subj'), false);
  const treesViewer = await ranks(handle, 'trees', 'today', 'subjview');
  assert.deepEqual(treesViewer.body.items, [
    { shareId: idOf.alice, votes: 3 },
    { shareId: idOf.bob, votes: 1 },
    { shareId: idOf.ai, votes: 1 }
  ]);
  const flaggedTrees = await ranks((await build(true)).handle, 'trees', 'today');
  assert.deepEqual(flaggedTrees.body.items, [
    { shareId: idOf.alice, votes: 2 },
    { shareId: idOf.bob, votes: 1 },
    { shareId: idOf.block, votes: 1 }
  ]);

  // alice 를 오늘 팔로우한 일곱 가운데 셋만 센다: 시험 계정(subjtestfan) · 공개 아이디 없는 사람(subjbare) · 정지 중 · 차단한 사이는 뺀다.
  const lovees = await ranks(handle, 'lovees', 'today', 'subjview');
  assert.deepEqual(lovees.body.items, [
    { handle: 'alice_fan', followers: 3, trees: 1 },
    { handle: 'ai_fan', followers: 1, trees: 1 },
    { handle: 'bob_fan', followers: 1, trees: 1 }
  ]);
  assert.equal(JSON.stringify(lovees.body).includes('subjectId'), false);
  assert.equal(Number.isFinite(service.rankTimings.loveeFollows), true);
  assert.equal(Number.isFinite(service.rankTimings.loveeShares), true);
  const looker = await ranks(handle, 'lovees', 'today', 'subjlook');
  assert.deepEqual(looker.body.items, [
    { handle: 'alice_fan', followers: 3, trees: 1 },
    { handle: 'ai_fan', followers: 1, trees: 1 },
    { handle: 'blocked_fan', followers: 1, trees: 1 },
    { handle: 'bob_fan', followers: 1, trees: 1 }
  ]);
  const guest = await ranks(handle, 'lovees', 'today');
  assert.deepEqual(guest.body, { items: [] });
  const week = await ranks(handle, 'lovees', 'week', 'subjlook');
  assert.equal(week.body.items[0].followers, 4);
  assert.equal(week.body.items[0].handle, 'alice_fan');

  const flagged = await build(true);
  const flaggedLovees = await ranks(flagged.handle, 'lovees', 'today', 'subjlook');
  assert.deepEqual(flaggedLovees.body.items, [
    { handle: 'alice_fan', followers: 2, trees: 1 },
    { handle: 'blocked_fan', followers: 1, trees: 1 },
    { handle: 'bob_fan', followers: 1, trees: 1 }
  ]);
  const again = await ranks(handle, 'lovees', 'today', 'subjview');
  assert.deepEqual(again.body, lovees.body);
});

test('#3063 공개 순간 목록은 이미 읽은 담은 때를 내려 주고 회원 번호는 없다', async () => {
  const { handle } = await build(false);
  const pub = await call(handle, '/api/public/moments');
  assert.equal(pub.status, 200);
  const shot = pub.body.items.find(row => row.videoId === 'abcdefghijk');
  assert.ok(shot, '세로 순간이 공개 목록에 있다');
  assert.equal(shot.createdAt, SAVED);
  assert.equal(JSON.stringify(pub.body).includes('subjectId'), false);
  assert.equal(JSON.stringify(pub.body).includes('subja'), false);
});

test('#3063 순위 주소는 없는 기간을 거절한다', async () => {
  const { handle } = await build(false);
  for (const [kind, span] of [['moments', 'year'], ['trees', 'week'], ['trees', 'all'], ['lovees', 'all'], ['nope', 'today']]) {
    const denied = await ranks(handle, kind, span);
    assert.equal(denied.status, 400, kind + '/' + span);
    assert.equal(denied.body.error.code, 'invalid_rank');
  }
});
