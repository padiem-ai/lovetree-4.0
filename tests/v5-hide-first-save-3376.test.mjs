// #3376 [이 사람 그만 보기]가 5.1 의 네 목록에 똑같이 걸리는지, 처음 저장하는 회원의 답이 5.1 쓰기마다 같은지 본다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createMemoryCommunityRepo } from '../server/testing/memory-community-repo.js';
import { createMemoryV5PeopleRepo } from '../server/testing/memory-v5-people-repo.js';
import { createMemoryV5CupsRepo } from '../server/testing/memory-v5-cups-repo.js';
import { createMemoryV5DiscoveriesRepo } from '../server/testing/memory-v5-discoveries-repo.js';
import { createMemoryV5PlaysRepo } from '../server/testing/memory-v5-play-repo.js';
import { createMemoryV5KeepsRepo } from '../server/testing/memory-v5-keeps-repo.js';
import { createMemoryV5ConsentsRepo } from '../server/testing/memory-v5-consents-repo.js';
import { createV5PeopleService, createV5PeopleHandler } from '../server/v5-people-service.js';
import { createV5CupService, createV5CupHandler } from '../server/v5-cup-service.js';
import { createV5DiscoveryService, createV5DiscoveryHandler } from '../server/v5-discovery-service.js';
import { createV5PlayService } from '../server/v5-play-service.js';
import { createV5KeepService, createV5KeepHandler } from '../server/v5-keep-service.js';
import { createV5ConsentService, createV5ConsentHandler } from '../server/v5-consent-service.js';

const productId = 'lovetree', ORIGIN = 'http://127.0.0.1:1';
const HANDLES = { me: 'my_name', away: 'Away_Name', stay: 'stay_name' };
const handleRepo = { handlesFor: async ({ subjectIds }) => new Map(subjectIds.filter(id => HANDLES[id]).map(id => [id, { handle: HANDLES[id] }])) };
const links = [0, 1, 2, 3].map(n => ({ kind: 'link', videoId: 'dQw4w9WgXc' + n, start: n, end: n + 5 }));

function world() {
  const communityRepo = createMemoryCommunityRepo(), base = { communityRepo, handleRepo, productId };
  const peopleRepo = createMemoryV5PeopleRepo(), playRepo = createMemoryV5PlaysRepo();
  const treesOf = { listDiscoverable: async () => [{ subjectId: 'away' }, { subjectId: 'stay' }] };
  const community = new Proxy(communityRepo, { get: (box, key) => treesOf[key] || (typeof box[key] === 'function' ? box[key].bind(box) : box[key]) });
  return {
    communityRepo, peopleRepo, playRepo,
    people: createV5PeopleService({ ...base, communityRepo: community, repo: peopleRepo }),
    cups: createV5CupService({ ...base, repo: createMemoryV5CupsRepo() }),
    finds: createV5DiscoveryService({ ...base, repo: createMemoryV5DiscoveriesRepo() }),
    plays: createV5PlayService({ ...base, repo: playRepo }),
    hide: itemId => communityRepo.upsertViewerHide({ productId, subjectId: 'me', kind: 'owner', itemId, title: '', hiddenAt: new Date().toISOString() }),
    show: itemId => communityRepo.deleteViewerHide({ productId, subjectId: 'me', kind: 'owner', itemId })
  };
}

test('[이 사람 그만 보기]는 러비 목록 · 사람 · 월드컵 · 둘러보기 · 놀이에 똑같이 걸리고, 풀면 다시 보인다', async () => {
  const w = world();
  for (const subjectId of ['away', 'stay']) {
    await w.people.setCollect({ subjectId, body: { person: 'karina', on: true } });
    await w.cups.create({ subjectId, body: { title: '무대', field: 'music', visibility: 'public', candidates: links } });
    await w.finds.create({ subjectId, body: { source: 'link', videoId: 'dQw4w9WgXcQ', start: 0, end: 9, title: '제목', subjectName: '이름', subjectType: 'person', reason: '', visibility: 'public' } });
    const { play } = await w.plays.save({ subjectId, body: { game: 'v', result: '결과', score: 1, turns: [], clientKey: 'play-' + subjectId } });
    await w.plays.setVisibility({ subjectId, playId: play.playId, visibility: 'public' });
  }
  const seen = async viewerSubjectId => ({
    lovees: (await w.people.lovees({ viewerSubjectId })).lovees.map(x => x.handle).sort(),
    person: (await w.people.person({ personId: 'karina', viewerSubjectId })).collectors.map(x => x.handle).sort(),
    cups: (await w.cups.listPublic({ viewerSubjectId })).cups.map(x => x.owner.handle).sort(),
    finds: (await w.finds.listPublic({ viewerSubjectId })).discoveries.map(x => x.owner.handle).sort(),
    plays: (await w.plays.listPublic({ viewerSubjectId })).plays.map(x => x.owner.handle).sort()
  });
  const all = Object.fromEntries(['lovees', 'person', 'cups', 'finds', 'plays'].map(key => [key, ['Away_Name', 'stay_name']]));
  const some = Object.fromEntries(Object.keys(all).map(key => [key, ['stay_name']]));
  assert.deepEqual(await seen('me'), all, '가리기 전에는 둘 다');
  // 화면은 공개 아이디를 소문자로 적고, 전의 기록에는 계정 번호로 적힌 것도 있다. 둘 다 걸린다.
  for (const itemId of ['away_name', 'away']) {
    await w.hide(itemId);
    assert.deepEqual(await seen('me'), some, itemId);
    assert.deepEqual(await seen('stay'), all, '가린 사람에게만 걸린다');
    await w.show(itemId);
    assert.deepEqual(await seen('me'), all, '풀면 다시 보인다');
  }
});

const firstTime = table => Object.assign(new Error('insert or update on table violates foreign key constraint'), { code: '23503', constraint: table + '_workspace_fk' });
const failing = (repo, names, error) => Object.assign(Object.create(repo), Object.fromEntries(names.map(name => [name, async () => { throw error; }])));
const ask = (handler, method, path, body) => handler({ method, path, query: new URLSearchParams(), headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) });

test('기록을 한 번도 저장하지 않은 회원의 5.1 쓰기는 모두 409 workspace_required 로 답한다', async t => {
  t.mock.method(console, 'error', () => {});
  const wire = { authenticate: async () => ({ subjectId: 'me', productId }), productId, allowedOrigins: [ORIGIN] };
  const people = error => createV5PeopleHandler({ ...wire, service: createV5PeopleService({ repo: failing(createMemoryV5PeopleRepo(), ['addCollect', 'addFall'], error), productId }) });
  const cupRepo = createMemoryV5CupsRepo();
  const { cup } = await createV5CupService({ repo: cupRepo, handleRepo, productId }).create({ subjectId: 'stay', body: { title: '무대', field: 'music', visibility: 'public', candidates: links } });
  const cups = error => createV5CupHandler({ ...wire, service: createV5CupService({ repo: failing(cupRepo, ['create', 'savePlay'], error), handleRepo, productId }) });
  const finds = error => createV5DiscoveryHandler({ ...wire, service: createV5DiscoveryService({ repo: failing(createMemoryV5DiscoveriesRepo(), ['create'], error), handleRepo, productId }) });
  const keep = error => createV5KeepHandler({ ...wire, service: createV5KeepService({ repo: failing(createMemoryV5KeepsRepo(), ['save'], error), productId }) });
  const consent = error => createV5ConsentHandler({ ...wire, service: createV5ConsentService({ repo: failing(createMemoryV5ConsentsRepo(), ['setCountryConsent', 'saveMatchPrefs'], error), productId }) });
  const cases = [
    ['체험 기록', 'lovetree_v5_keeps', keep, 'PUT', '/api/v5/keep', { data: {}, rev: 0 }],
    ['사람 모으기', 'lovetree_v5_collects', people, 'PUT', '/api/v5/collects', { person: 'karina', on: true }],
    ['빠졌다', 'lovetree_v5_falls', people, 'POST', '/api/v5/falls', { person: 'karina' }],
    ['월드컵 만들기', 'lovetree_v5_cups', cups, 'POST', '/api/v5/cups', { title: '무대', field: 'music', candidates: links }],
    ['월드컵 하기', 'lovetree_v5_cup_plays', cups, 'POST', '/api/v5/cups/' + cup.cupId + '/plays', { winner: 'c1', path: [] }],
    ['둘러보기 올리기', 'lovetree_v5_discoveries', finds, 'POST', '/api/v5/discoveries', { source: 'link', videoId: 'dQw4w9WgXcQ', start: 0, end: 9, title: '제목', subjectType: 'person' }],
    ['나라 보이기', 'lovetree_v5_country_consents', consent, 'PUT', '/api/v5/country-consent', { on: true }],
    ['닮은 러비', 'lovetree_v5_match_prefs', consent, 'PUT', '/api/v5/match-prefs', { matchOn: true, treeIds: [] }]
  ];
  for (const [name, table, make, method, path, body] of cases) {
    const got = await ask(make(firstTime(table)), method, path, body);
    assert.deepEqual([got.status, got.body?.error?.code], [409, 'workspace_required'], name);
    // 다른 까닭의 실패까지 같은 답으로 감추지 않는다.
    const other = await ask(make(Object.assign(new Error('x'), { code: '23503', constraint: table + '_other_fk' })), method, path, body);
    assert.equal(other.status, 500, name + ': 다른 실패');
  }
});
