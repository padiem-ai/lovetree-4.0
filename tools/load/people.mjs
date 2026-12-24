// #3135: 흉내 낼 사람들. 요청의 순서와 묶음은 화면(public/v5/server-api.js · public/v51/pool.js)이 부르는 것과 같다.
// 둘러보기 묶음은 트리마다 하나씩 묻는 5 의 것이다. 5.1 은 이것을 트리 여럿으로 한 번에 묻는다(server/share-batch.js).
import { randomFrom } from './data.mjs';

const same = value => value;
const list = value => Array.isArray(value) ? value : [];

// 화면의 둘러보기 묶음: 사람 목록과 공개 순간을 함께 읽고, 순간이 없는 카드는 트리마다 한 번 더 묻고, 마지막에 마음 수를 붙인다.
async function browsePool(go) {
  const [people, feed] = await Promise.all([go('사람 목록', 'GET', '/api/community/people?limit=12'), go('공개 순간', 'GET', '/api/public/moments?limit=30')]);
  const known = new Set(list(feed?.items).map(item => item.shareId)), cards = list(people?.items).map(item => item?.card?.shareId).filter(Boolean);
  await Promise.all(cards.filter(id => !known.has(id)).map(id => go('트리의 순간', 'GET', '/api/public/moments?limit=12&shareId=' + id)));
  await Promise.all(cards.map(id => go('마음과 댓글 수', 'GET', '/api/community/shares/' + id + '/moments')));
}

const FLOWS = {
  // 손님이 대문을 열고 놀이를 하는 흐름. 놀이를 하는 동안에는 요청이 없다.
  async door({ go, think, world }) {
    await go('로그인 확인', 'GET', '/api/account', { expect: 401 });
    await Promise.all([browsePool(go), go('놀이 수', 'GET', '/api/v5/play-counts?packs=1')]);
    await think(3);
    await go('놀이 수', 'GET', '/api/v5/play-counts?pack=' + world.pack);
    await think(1);
  },
  // 하나의 공유 링크에 몰린 손님.
  async share({ go, think, world }) {
    const id = world.hot;
    await go('로그인 확인', 'GET', '/api/account', { expect: 401 });
    await Promise.all([
      go('공유 흐름 세기', 'POST', '/api/share-flow', { body: { surface: 'v51', step: 'open', audience: 'guest', shareId: id } }),
      go('공유 트리 열기', 'GET', '/api/public/shares/' + id)
    ]);
    await go('트리 꾸밈', 'GET', '/api/v5/tree-extras?shareId=' + id);
    await Promise.all([go('마음과 댓글 수', 'GET', '/api/community/shares/' + id + '/moments'), go('공유 꾸밈', 'GET', '/api/v5/share-state?shareId=' + id, { may: [404] })]);
    await think(2);
    await go('댓글 읽기', 'GET', '/api/community/shares/' + id + '/moments/' + world.hotMoment + '/comments');
    await think(2);
  },
  // 둘러보기 · 순위 · 순간 찾기.
  async browse({ go, think, rng, who }) {
    if (who) await go('로그인 확인', 'GET', '/api/account');
    const [popular] = await Promise.all([go('둘러보기', 'GET', '/api/community/shares?sort=popular&limit=24'), go('둘러보기', 'GET', '/api/community/shares?sort=latest&limit=24')]);
    await think(1);
    await Promise.all([go('순위', 'GET', '/api/community/ranks?kind=moments&span=' + rng.pick(['all', 'week', 'today'])), go('순위', 'GET', '/api/community/ranks?kind=trees&span=today')]);
    await think(1);
    await go('순간 찾기', 'POST', '/api/public/moment-search', { body: { words: rng.pick([['무대'], ['첫눈', '노래'], ['콘서트', '직캠'], ['별빛7']]) } });
    await think(1);
    const id = rng.pick(list(popular?.items).map(item => item.shareId).concat(''));
    if (id) await go('트리의 순간', 'GET', '/api/public/moments?orientation=all&limit=30&shareId=' + id);
    await think(1);
  },
  // 회원이 자기 기록을 열고 순간을 두 번 저장하는 흐름.
  async member({ go, think, who, rng }) {
    await go('로그인 확인', 'GET', '/api/account');
    const [doc] = await Promise.all([go('내 기록 열기', 'GET', '/api/workspace?features=bound-writes,delta-writes'), go('내 공개 트리', 'GET', '/api/community/me/public-trees'), go('소식 수', 'GET', '/api/community/my-news/unread-count')]);
    if (!doc?.state?.trees?.length) return think(2);
    let revision = doc.revision, tree = doc.state.trees[0];
    for (let i = 0; i < 2; i += 1) {
      await think(2);
      const moments = tree.moments.map(same), last = moments[moments.length - 1];
      const next = { ...last, id: 'new-' + who.key(), parentId: last.id, note: '방금 남긴 순간 ' + rng.int(1, 9999), createdAt: new Date().toISOString() };
      if (moments.length >= 1000) moments[moments.length - 1] = { ...last, note: next.note }; else moments.push(next);
      tree = { ...tree, moments, updatedAt: new Date().toISOString() };
      const saved = await go('순간 저장', 'PATCH', '/api/workspace', { body: { expectedRevision: revision, clientKey: who.key(), expectedSubject: who.subjectId, trees: { upsert: [tree], remove: [] } } });
      if (!Number.isSafeInteger(saved?.revision)) return;
      if (saved.revision !== revision + 1) go.wrong('저장 번호가 하나 늘지 않았어요');
      revision = saved.revision;
    }
    await go('내 소식', 'GET', '/api/community/my-news');
    await think(2);
  },
  // 남의 순간에 마음과 댓글을 남기는 흐름.
  async social({ go, think, who, rng, world }) {
    const { shareId: id, momentId } = rng.pick(world.targets), at = '/api/community/shares/' + id + '/moments/' + momentId;
    await Promise.all([go('마음과 댓글 수', 'GET', '/api/community/shares/' + id + '/moments'), go('댓글 읽기', 'GET', at + '/comments')]);
    await think(1);
    await go('마음', 'PUT', at + '/reaction', { body: { kind: 'heart' }, may: [403, 404] });
    await think(1);
    await go('댓글 쓰기', 'POST', at + '/comments', { body: { body: '부하 시험 댓글 ' + rng.int(1, 9999) }, headers: { 'idempotency-key': who.key() }, may: [403, 404] });
    await think(2);
  }
};
export const SCENARIOS = {
  door: { label: '대문과 놀이(손님)', of: () => 'door' },
  share: { label: '공유 링크 하나에 몰림(손님)', of: () => 'share' },
  bigshare: { label: '순간 1,000개 트리의 링크에 몰림(손님)', of: () => 'share', big: true },
  sameip: { label: '한 IP 에서 공유 링크를 엶(학교·회사)', of: () => 'share', sameIp: true },
  samedoor: { label: '한 IP 에서 대문을 엶(학교·회사)', of: () => 'door', sameIp: true },
  browse: { label: '둘러보기 · 순위 · 순간 찾기', of: () => 'browse' },
  member: { label: '내 기록 열고 저장', of: () => 'member' },
  social: { label: '댓글과 마음', of: () => 'social' },
  // 섞은 비율: 대문 30 · 공유 25 · 둘러보기 20 · 내 기록 15 · 댓글과 마음 10.
  mixed: { label: '모두 섞음', of: i => { const at = (i * 37 % 100); return at < 30 ? 'door' : at < 55 ? 'share' : at < 75 ? 'browse' : at < 90 ? 'member' : 'social'; } }
};

// 사람 한 명. 화면을 보는 시간(한 걸음에 1~3초)을 두고 흐름을 되풀이한다. 손님은 한 바퀴마다 새 사람(새 IP)이 된다.
export async function person(index, { scenario, request, world, memberFor, stopped, sleep, seed, wrong }) {
  const plan = SCENARIOS[scenario], flow = plan.of(index), rng = randomFrom(seed + '/person/' + index);
  const signed = flow === 'member' || flow === 'social' || (flow === 'browse' && index % 2 === 1);
  const who = signed ? memberFor(index) : null;
  const think = async steps => { for (let i = 0; i < steps && !stopped(); i += 1) await sleep(1000 + rng.next() * 2000); };
  await sleep(rng.next() * 3000);
  for (let round = 0; !stopped(); round += 1) {
    const ip = plan.sameIp ? '10.9.9.9' : [10, index >> 8, index & 255, round % 250 + 1].join('.');
    const go = (label, method, path, options = {}) => stopped() ? Promise.resolve(null) : request({ label, method, path, ip, who, ...options });
    go.wrong = wrong;
    await FLOWS[flow]({ go, think, rng, who, world });
  }
}
