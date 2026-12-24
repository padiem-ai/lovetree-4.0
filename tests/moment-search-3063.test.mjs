// #3063 리모네 순간 찾기 서버 계약: 공개 순간을 글자로 찾고, 공개 규칙·한도를 지킨다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createTree, addMoment } from '../src/domain.js';
import { createWorkspaceService } from '../server/workspace-service.js';
import { createMemoryWorkspaceRepo } from '../server/testing/memory-workspace-repo.js';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryFollowRepo } from '../server/testing/memory-follow-repo.js';
import { createCommunityHandler, createCommunityService } from '../server/community-service.js';
import { ApiError } from '../server/errors.js';

const PRODUCT = 'lovetree-test';
const FIXED = Date.parse('2026-11-22T15:00:00.000Z');
const SAVED = '2026-11-02T03:04:05.000Z';
const PHOTO = 'https://front.test/api/media/123e4567-e89b-42d3-a456-426614174000.jpg';
const vid = n => ('vid' + String(n).padStart(8, '0')).slice(0, 11);
const shorts = n => 'https://www.youtube.com/shorts/' + vid(n);
const principal = subjectId => ({ productId: PRODUCT, subjectId });
const shareOf = mark => mark.repeat(24);

function makeTree(subject, treeTitle, moments) {
  const first = moments[0];
  let tree = createTree({
    subject, title: treeTitle, note: '기록', emotion: '설렘', date: '2026-11-01', url: first.url
  }, SAVED);
  tree.title = treeTitle;
  const shape = (moment, index) => {
    moment.title = moments[index].title || '';
    moment.note = moments[index].note || '';
    if (moments[index].keywords) moment.keywords = moments[index].keywords;
    if (moments[index].videoTitle) moment.mediaMetadata = { title: moments[index].videoTitle };
    if (moments[index].private) moment.private = true;
  };
  shape(tree.moments[0], 0);
  for (let i = 1; i < moments.length; i += 1) {
    tree = addMoment(tree, {
      title: moments[i].title || '순간 ' + i, note: moments[i].note || '', emotion: '설렘',
      date: '2026-11-01', url: moments[i].url
    }, tree.moments[0].id, SAVED);
    shape(tree.moments.at(-1), i);
  }
  return tree;
}

async function build({ hasRealCustomers = false, many = false } = {}) {
  const workspaceRepo = createMemoryWorkspaceRepo();
  const workspace = createWorkspaceService({ repo: workspaceRepo, productId: PRODUCT });
  const specs = [
    ['subja', 'alice', '무대 모음', [
      { title: '첫 장면', note: '무대 위에서 웃는 순간', url: shorts(1), keywords: ['가수:아이유', '노래:밤'], videoTitle: '가수 라이브 직캠' },
      { title: '두 번째', note: '노래를 부르는 장면', url: shorts(2), keywords: ['가수:아이유'], videoTitle: '콘서트 무대' },
      { title: '사진 순간', note: '사진 속 무대', url: PHOTO },
      { title: '가린순간', note: '가린순간단어는 찾지 않는다', url: shorts(4) }
    ]],
    ['subjb', 'bob', '고양이 집사', [
      { title: '고양이', note: '창밖을 보는 고양이', url: shorts(11), keywords: ['동물:고양이'] },
      { title: '둘째', note: '낮잠 자는 고양이', url: shorts(12) }
    ]],
    ['subjpriv', 'priv', '비밀 나무', [
      { title: '비밀', note: '비밀단어 기록', url: shorts(21) },
      { title: '비밀2', note: '비밀단어 둘째', url: shorts(22) }
    ]],
    ['subjhide', 'hide', '숨긴 나무', [
      { title: '숨김', note: '숨긴트리단어', url: shorts(31) },
      { title: '숨김2', note: '숨긴트리단어 둘째', url: shorts(32) }
    ]],
    ['subjoff', 'off', '소개 꺼진 나무', [
      { title: '꺼짐', note: '소개꺼짐단어', url: shorts(41) },
      { title: '꺼짐2', note: '소개꺼짐단어 둘째', url: shorts(42) }
    ]],
    ['subjvideo', 'video', '영상만나무', [
      { title: '영상첫째', note: '메모비밀단어', url: shorts(51), keywords: ['꼬리표단어'], videoTitle: '영상제목단어' },
      { title: '영상둘째', note: '메모비밀단어 둘째', url: shorts(52), keywords: ['꼬리표단어'], videoTitle: '영상제목단어 둘째' }
    ]],
    ['subjtest', 'test', '시험 나무', [
      { title: '시험', note: '시험계정단어', url: shorts(61) },
      { title: '시험2', note: '시험계정단어 둘째', url: shorts(62) }
    ]],
    ['subjunk', 'unk', '모름 나무', [
      { title: '모름', note: '역할모름단어', url: shorts(71) },
      { title: '모름2', note: '역할모름단어 둘째', url: shorts(72) }
    ]],
    ['subjai', 'ai', '에이아이 나무', [
      { title: '인공', note: '에이아이단어', url: shorts(81) },
      { title: '인공2', note: '에이아이단어 둘째', url: shorts(82) }
    ]],
    ['subjstop', 'stop', '정지 나무', [
      { title: '정지', note: '정지회원단어', url: shorts(91) },
      { title: '정지2', note: '정지회원단어 둘째', url: shorts(92) }
    ]],
    ['subjpend', 'pend', '대기 나무', [
      { title: '대기', note: '탈퇴대기단어', url: shorts(101) },
      { title: '대기2', note: '탈퇴대기단어 둘째', url: shorts(102) }
    ]],
    ['subjblock', 'block', '차단 나무', [
      { title: '차단', note: '차단회원단어', url: shorts(111) },
      { title: '차단2', note: '차단회원단어 둘째', url: shorts(112) }
    ]],
    ['subjviewhide', 'viewhide', '가림 나무', [
      { title: '가림', note: '가림트리단어', url: shorts(121) },
      { title: '가림2', note: '가림트리단어 둘째', url: shorts(122) }
    ]],
    ['subjviewmoment', 'viewmoment', '가림 순간 나무', [
      { title: '가림순간', note: '가림순간단어', url: shorts(131) },
      { title: '남음', note: '가림순간단어 둘째', url: shorts(132) }
    ]],
    ['subjviewowner', 'viewowner', '가림 주인 나무', [
      { title: '가림주인', note: '가림주인단어', url: shorts(141) },
      { title: '가림주인2', note: '가림주인단어 둘째', url: shorts(142) }
    ]]
  ];
  if (many) {
    specs.push(['subjmany', 'many', '많은 나무', Array.from({ length: 26 }, (_, i) => ({ title: '많이 ' + i, note: '스물여섯번째찾는말', url: shorts(200 + i) }))]);
  }
  const trees = new Map();
  const handles = {
    subja: 'alice_fan', subjb: 'bob_fan', subjviewowner: 'viewowner_fan', subjblock: 'blocked_fan', subjai: 'ai_fan'
  };
  for (const [subjectId, mark, treeTitle, moments] of specs) {
    const tree = makeTree(subjectId, treeTitle, moments);
    await workspace.write(principal(subjectId), {
      state: { version: 1, trees: [tree] }, expectedRevision: 0, clientKey: 'seed-' + mark
    });
    trees.set(mark, tree);
  }
  const shares = specs.map(([subjectId, mark]) => ({
    productId: PRODUCT, shareId: shareOf(mark[0] === 'a' && mark !== 'ai' ? 'a' : mark[0]), status: 'active',
    subjectId, treeId: trees.get(mark).id, momentCount: trees.get(mark).moments.length, createdAt: SAVED
  }));
  // mark 첫 글자가 겹치지 않게 공유 아이디를 고정한다. alice 와 ai 는 a·i, unknown 은 u 등.
  const idOf = {
    alice: shareOf('a'), bob: shareOf('b'), priv: shareOf('v'), hide: shareOf('h'), off: shareOf('d'),
    video: shareOf('m'), test: shareOf('t'), unk: shareOf('u'), ai: shareOf('i'), stop: shareOf('s'),
    pend: shareOf('p'), block: shareOf('k'), viewhide: shareOf('w'), viewmoment: shareOf('q'), viewowner: shareOf('o'),
    many: shareOf('y')
  };
  const markByTree = new Map([...trees].map(([mark, tree]) => [tree.id, mark]));
  for (const row of shares) {
    const mark = markByTree.get(row.treeId);
    row.shareId = idOf[mark];
    if (mark === 'video') row.mode = 'video';
  }
  const roles = { subjtest: 'tester', subjai: 'ai_customer', subjaifan: 'ai_customer', subjtestfan: 'tester' };
  const roleFor = async ({ subjectId }) => {
    if (subjectId === 'subjunk') throw new Error('role down');
    return Object.prototype.hasOwnProperty.call(roles, subjectId) ? roles[subjectId] : null;
  };
  const privateTrees = new Set([trees.get('priv').id]);
  const discoverOff = new Set([trees.get('off').id]);
  let clock = FIXED;
  const communityRepo = createMemoryCommunityRepo({
    now: () => clock,
    hasRealCustomers,
    roleFor,
    isPrivateTree: async (_p, _s, treeId) => privateTrees.has(treeId),
    isDiscoverOn: async (_p, _s, treeId) => !discoverOff.has(treeId)
  });
  communityRepo.seedShares(shares);
  const alice = trees.get('alice');
  const hidden = alice.moments.find(moment => moment.title === '가린순간');
  await communityRepo.setMomentHidden({
    productId: PRODUCT, subjectId: 'subja', treeId: alice.id, momentId: hidden.id, hidden: true, actorSubjectId: 'admin'
  });
  await communityRepo.setShareHidden({ productId: PRODUCT, shareId: idOf.hide, hidden: true, actorSubjectId: 'admin' });
  await communityRepo.applySanction({ productId: PRODUCT, subjectId: 'subjstop', kind: 'suspend', actorSubjectId: 'admin' });
  communityRepo.setPendingDeletion({ productId: PRODUCT, subjectId: 'subjpend', pending: true });
  await communityRepo.blockOwner({ productId: PRODUCT, blockerSubjectId: 'subjview', blockedSubjectId: 'subjblock' });
  // 가림: 보는 사람(subjview)만 빼고 다른 사람·손님은 본다.
  const hiddenMoment = trees.get('viewmoment').moments[0];
  await communityRepo.upsertViewerHide({ productId: PRODUCT, subjectId: 'subjview', kind: 'tree', itemId: idOf.viewhide, title: '가림 나무', hiddenAt: new Date(FIXED).toISOString() });
  await communityRepo.upsertViewerHide({ productId: PRODUCT, subjectId: 'subjview', kind: 'moment', itemId: hiddenMoment.id, title: '가림 단어', hiddenAt: new Date(FIXED).toISOString() });
  await communityRepo.upsertViewerHide({ productId: PRODUCT, subjectId: 'subjview', kind: 'owner', itemId: 'viewowner_fan', title: 'viewowner_fan', hiddenAt: new Date(FIXED).toISOString() });
  const handleRepo = {
    async handlesFor({ subjectIds }) {
      const map = new Map();
      for (const id of subjectIds) if (handles[id]) map.set(id, { handle: handles[id] });
      return map;
    }
  };
  const followRepo = createMemoryFollowRepo({ communityRepo, handleRepo, now: () => FIXED, hasRealCustomers });
  const service = createCommunityService({
    communityRepo, workspaceRepo, followRepo, handleRepo, productId: PRODUCT, hasRealCustomers,
    admin: { roleFor }, now: () => FIXED, shareRepo: { async list() { return []; } }
  });
  const handle = createCommunityHandler({
    productId: PRODUCT, service,
    authenticate: async request => {
      const account = request.headers?.account;
      if (!account) throw new ApiError(401, 'unauthenticated', 'login');
      return principal(account);
    }
  });
  return { service, handle, idOf, trees };
}

const search = (handle, words, account) => handle({
  method: 'POST', path: '/api/public/moment-search', query: new URLSearchParams(),
  headers: { ...(account ? { account } : {}), 'content-type': 'application/json' },
  body: JSON.stringify({ words })
});
const titles = result => result.body.items.map(item => item.title).sort();

test('#3063 공개 순간 찾기는 한마디·영상 제목·꼬리표·트리 이름에서 찾고 찾은 까닭은 내보내지 않는다', async () => {
  const { handle } = await build();
  const note = await search(handle, ['웃는']);
  assert.equal(note.status, 200);
  assert.deepEqual(titles(note), ['첫 장면']);
  assert.equal(note.body.items[0].note, '무대 위에서 웃는 순간');
  assert.equal(note.body.items[0].owner.handle, 'alice_fan');
  assert.equal(note.body.items[0].shareId, shareOf('a'));
  const video = await search(handle, ['라이브']);
  assert.deepEqual(titles(video), ['첫 장면']);
  const tag = await search(handle, ['아이유']);
  assert.deepEqual(titles(tag), ['두 번째', '첫 장면']);
  const tree = await search(handle, ['고양이']);
  assert.deepEqual(titles(tree), ['고양이', '둘째']);
  const fields = await search(handle, ['창밖']);
  assert.deepEqual(titles(fields), ['고양이']);
  const phrase = await search(handle, ['무대', '웃는']);
  assert.deepEqual(titles(phrase), ['두 번째', '첫 장면'], '일부만 맞아도 나오고');
  assert.equal(phrase.body.items[0].title, '첫 장면', '많이 맞은 순간이 위로 온다');
  const some = await search(handle, ['무대', '없는말']);
  assert.deepEqual(some.body.items.map(item => item.title), ['첫 장면', '두 번째'], '한 낱말만 맞아도 나오고, 무거운 곳에서 맞은 것이 위로 온다');
  const spaced = await search(handle, ['라이브직캠']);
  assert.deepEqual(titles(spaced), ['첫 장면'], '띄어쓰기가 달라도 찾는다');
  const noSpace = await search(handle, ['가수라이브직캠']);
  assert.deepEqual(titles(noSpace), ['첫 장면'], '띄어쓰기가 달라도 찾는다');
  const photo = await search(handle, ['사진 속']);
  assert.deepEqual(photo.body.items, []);
  const again = await search(handle, ['웃는']);
  assert.deepEqual(again.body, note.body);
  const text = JSON.stringify(note.body);
  for (const forbidden of ['subjectId', 'subj', 'email', 'why', 'matched', 'matchField', 'score', 'reason', 'readMs']) {
    assert.equal(text.includes(forbidden), false, forbidden);
  }
  for (const item of note.body.items) {
    for (const key of ['why', 'matched', 'score', 'reason', 'field']) assert.equal(key in item, false, key);
  }
});

test('#3063 공개 순간 찾기는 비공개·숨김·차단·가림·제재·탈퇴 대기·영상만 공유와 내 순간을 뺀다', async () => {
  const { handle, service, idOf } = await build();
  for (const word of ['비밀단어', '가린순간단어', '숨긴트리단어', '소개꺼짐단어', '시험계정단어', '역할모름단어', '정지회원단어', '탈퇴대기단어']) {
    assert.deepEqual((await search(handle, [word])).body.items, [], word);
  }
  // 영상만 공유: 메모(한마디)는 빠지고 영상 제목·꼬리표는 찾는다.
  assert.deepEqual((await search(handle, ['메모비밀단어'])).body.items, []);
  const videoByTitle = await search(handle, ['영상제목단어']);
  assert.equal(videoByTitle.body.items.length, 2);
  assert.ok(videoByTitle.body.items.every(item => item.note === '' && item.shareId === idOf.video));
  const videoByTag = await search(handle, ['꼬리표단어']);
  assert.equal(videoByTag.body.items.length, 2);
  // 운영 플래그가 켜지면 AI 고객 주인을 뺀다.
  const flagged = await build({ hasRealCustomers: true });
  assert.deepEqual((await search(flagged.handle, ['에이아이단어'])).body.items, []);
  assert.equal((await search(handle, ['에이아이단어'])).body.items.length, 2);
  // 차단(보는 사람→주인)과 내 순간 제외.
  assert.deepEqual((await search(handle, ['차단회원단어'], 'subjview')).body.items, []);
  assert.equal((await search(handle, ['차단회원단어'])).body.items.length, 2);
  assert.deepEqual((await search(handle, ['무대'], 'subja')).body.items.filter(item => item.shareId === idOf.alice), []);
  // 가림(보는 사람만). 다른 사람·손님에게는 그대로 보인다.
  assert.deepEqual((await search(handle, ['가림트리단어'], 'subjview')).body.items, []);
  assert.equal((await search(handle, ['가림트리단어'], 'subjlook')).body.items.length, 2);
  assert.deepEqual((await search(handle, ['가림순간단어'], 'subjview')).body.items.map(item => item.title), ['남음']);
  assert.equal((await search(handle, ['가림주인단어'], 'subjview')).body.items.length, 0);
  assert.equal((await search(handle, ['가림주인단어'], 'subjlook')).body.items.length, 2);
  // 같은 서비스의 짧은 보관이 보는 사람에 따라 섞이지 않는다.
  assert.equal((await search(handle, ['가림트리단어'])).body.items.length, 2);
  assert.deepEqual((await search(handle, ['가림트리단어'], 'subjview')).body.items, []);
  assert.equal(typeof service.searchMoments, 'function');
});

test('#3063 공개 순간 찾기는 낱말 수·글자 수·결과 수를 제한하고 잘못된 요청을 거절한다', async () => {
  const { handle } = await build({ many: true });
  for (const words of [undefined, [], ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i'], ['가'.repeat(41)], [1], '무대', [' '.repeat(10)]]) {
    const bad = await search(handle, words);
    assert.equal(bad.status, 400, JSON.stringify(words));
    assert.equal(bad.body.error.code, 'invalid_search');
  }
  const longTotal = await search(handle, Array.from({ length: 5 }, (_, i) => ('가'.repeat(39) + i)));
  assert.equal(longTotal.status, 400);
  assert.equal(longTotal.body.error.code, 'invalid_search');
  const tooBig = await handle({
    method: 'POST', path: '/api/public/moment-search', query: new URLSearchParams(),
    headers: { 'content-type': 'application/json' }, body: JSON.stringify({ words: ['무대'], pad: 'x'.repeat(5000) })
  });
  assert.equal(tooBig.status, 400);
  assert.equal(tooBig.body.error.code, 'invalid_search');
  const many = await search(handle, ['스물여섯번째찾는말']);
  assert.equal(many.status, 200);
  assert.equal(many.body.items.length, 24);
  assert.ok(many.body.items.every(item => item.shareId === shareOf('y')));
});
