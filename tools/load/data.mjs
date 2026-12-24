// #3135: 가짜 회원 자료. 같은 씨앗·인원·기준 날짜면 글자까지 같은 자료가 나온다. 실제 회원의 자료는 쓰지 않는다.
import { createHash } from 'node:crypto';

export const PRODUCT_ID = 'lovetree-4-0';
const DAY = 86_400_000;
const EMOTIONS = ['설렘', '위로', '벅참', '그리움', '고마움', '즐거움'];
const WORDS = ['무대', '노래', '첫눈', '콘서트', '직캠', '앨범', '연습실', '웃음', '눈물', '여름', '겨울', '새벽', '편지', '응원', '춤', '목소리', '라디오', '예능', '생일', '커튼콜'];
const ARTISTS = Array.from({ length: 40 }, (_, i) => '가수:별빛' + (i + 1));
const COUNTRIES = ['kr', 'kr', 'kr', 'jp', 'us', 'id', 'th', ''];

export function randomFrom(seed) {
  let state = createHash('sha256').update(String(seed)).digest().readUInt32LE(0);
  const next = () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (low, high) => low + Math.floor(next() * (high - low + 1));
  return { next, int, chance: p => next() < p, pick: list => list[int(0, list.length - 1)] };
}

const token = (text, length) => createHash('sha256').update(text).digest('base64url').replace(/^[-_]/, 'x').slice(0, length);
// 회원 번호는 실제와 같은 모양이어야 한다. 모양이 다르면 서버가 역할을 모르는 사람으로 보고 공개 목록에서 뺀다.
export const subjectOf = index => 'sub_' + createHash('sha256').update('load/' + index).digest('hex').slice(0, 32);

// 회원 크기: 대부분 적고 몇 명은 순간 1,000개 트리를 여럿 가진다. 100명일 때도 큰 회원이 한 명은 있다.
function shapeOf(index, rng) {
  const u = rng.next();
  if (index === 0 || u < 0.02) return { kind: 'huge', trees: rng.int(3, 5), moments: () => 1000 };
  if (u < 0.15) return { kind: 'large', trees: rng.int(3, 8), moments: () => rng.int(50, 200) };
  if (index === 1 || u < 0.45) return { kind: 'middle', trees: rng.int(2, 5), moments: () => rng.int(10, 50) };
  return { kind: 'small', trees: rng.int(1, 2), moments: () => rng.int(3, 15) };
}

function momentOf({ rng, id, parentId, at, order }) {
  const videoId = token('v' + (rng.chance(0.3) ? 'shared' + rng.int(1, 400) : id), 11);
  const vertical = rng.chance(0.35), start = rng.chance(0.4) ? rng.int(0, 180) : null;
  const words = [rng.pick(WORDS), rng.pick(WORDS), rng.pick(WORDS)];
  return {
    title: words[0] + ' ' + words[1] + ' ' + (order + 1),
    note: rng.chance(0.7) ? words.join(' ') + ' 다시 보고 싶은 장면이에요 ' + rng.int(1, 9999) : '',
    emotion: rng.pick(EMOTIONS), date: new Date(at).toISOString().slice(0, 10), relation: '',
    url: (vertical ? 'https://www.youtube.com/shorts/' : 'https://www.youtube.com/watch?v=') + videoId,
    mediaMetadata: { title: words[2] + ' 영상 ' + rng.int(1, 999), channel: '가짜 채널 ' + rng.int(1, 60), source: 'www.youtube.com', thumbnail: 'https://i.ytimg.com/vi/' + videoId + '/hqdefault.jpg' },
    ...(start === null ? {} : { startSeconds: start, endSeconds: start + rng.int(5, 60) }),
    keywords: [rng.pick(ARTISTS), rng.pick(WORDS)],
    id, parentId, links: [], createdAt: new Date(at).toISOString()
  };
}

export function memberOf(index, { seed = 'lovetree', baseDate }) {
  const rng = randomFrom(seed + '/member/' + index), base = Date.parse(baseDate + 'T00:00:00.000Z');
  if (!Number.isFinite(base)) throw new Error('기준 날짜는 YYYY-MM-DD 로 적어 주세요.');
  const shape = shapeOf(index, rng), subjectId = subjectOf(index), country = rng.pick(COUNTRIES);
  const trees = [], shares = [], extras = [], opened = [];
  for (let t = 0; t < shape.trees; t += 1) {
    const treeId = 'tree-' + index + '-' + t, count = shape.moments(), created = base - rng.int(1, 300) * DAY;
    const moments = [];
    for (let m = 0; m < count; m += 1) {
      const parent = m === 0 ? null : moments[rng.chance(0.8) ? m - 1 : rng.int(0, m - 1)].id;
      moments.push(momentOf({ rng, id: 'mo-' + index + '-' + t + '-' + m, parentId: parent, at: created + m * 60_000, order: m }));
    }
    const subject = rng.pick(WORDS) + ' ' + rng.pick(ARTISTS).slice(3);
    trees.push({ id: treeId, subject, title: subject + ' 기록', openView: 'tree', coverMomentId: '', coverDesign: '', inbox: false,
      createdAt: new Date(created).toISOString(), updatedAt: new Date(created + count * 60_000).toISOString(), moments });
    // 0번(가장 큰 회원)과 1번(가운데 회원)의 첫 트리는 늘 공개라 공유 링크 시험에 쓴다.
    const fixed = index < 2 && t === 0, open = fixed || rng.chance(0.5), linkOnly = !open && rng.chance(0.15);
    if (open) opened.push({ treeId, discover: fixed || rng.chance(0.75), at: created + DAY });
    if (open || linkOnly) shares.push({ shareId: token(seed + '/share/' + treeId, 22), treeId, entry: moments[0].id, view: rng.pick(['book', 'board', 'network']),
      mode: !fixed && rng.chance(0.08) ? 'video' : 'memo', count, at: created + DAY, open });
    // 메모: 나만 보기로 닫혀 있고, 첫머리가 한마디로 옮겨 간 순간도 있다(#3192). 남에게 가면 안 되는 표시 글을 넣는다.
    if (rng.chance(0.2)) {
      const memos = {};
      for (let k = 0; k < Math.min(10, count); k += 1) {
        const moment = moments[rng.int(0, count - 1)];
        if (memos[moment.id]) continue; // 한 순간에 메모는 하나다. 겹쳐 쓰면 앞 메모의 첫머리만 한마디에 남는다.
        const memo = '비밀메모 ' + index + '-' + t + '-' + k + ' 아무에게도 보이지 않는 글이에요. 나만 읽어요.';
        memos[moment.id] = { memo };
        if (rng.chance(0.5)) moment.note = memo.slice(0, 30) + '…';
      }
      extras.push({ treeId, memos });
    }
  }
  return { index, kind: shape.kind, subjectId, handle: 'load' + index, country, joinedAt: base - rng.int(10, 320) * DAY,
    role: index === 2 ? 'admin' : rng.chance(0.01) ? 'ai_customer' : rng.chance(0.005) ? 'tester' : null,
    trees, shares, opened, extras,
    doc: { version: 1, trees, prefs: { theme: 'night', titleDisplay: 'both', displayName: '', accentColor: '', dateStyle: 'dot', startPlace: 'resume', shareView: 'book', shareDiscover: false,
      treeChipOrder: [], bookDisplay: 'book', shelfView: 'carousel', shelfOpenMode: 'preview', homeMoment: { mode: 'last', treeId: '', momentId: '' }, ...(country ? { country } : {}) } } };
}

// 사람 사이의 일: 마음 · 댓글 · 표 · 팔로우 · 차단 · 가리기 · 운영 숨김. people 은 { subjectId, handle, shares:[{shareId,treeId,momentIds}] }.
export function socialOf(people, { seed = 'lovetree', baseDate }) {
  const rng = randomFrom(seed + '/social'), base = Date.parse(baseDate + 'T00:00:00.000Z');
  const targets = people.flatMap(owner => owner.shares.filter(share => share.open).map(share => ({ ...share, owner: owner.subjectId, handle: owner.handle })));
  const out = { hearts: [], comments: [], votes: [], favorites: [], follows: [], blocks: [], hides: [], hiddenShares: [], hiddenMoments: [] };
  if (!targets.length || people.length < 3) return out;
  const seen = new Set(), once = key => !seen.has(key) && !!seen.add(key);
  // 인기 있는 트리에 몰리게 한다.
  const target = () => targets[Math.floor(rng.next() ** 2 * targets.length)];
  const when = () => new Date(base - Math.floor(rng.next() ** 2 * 60 * DAY)).toISOString();
  for (const me of people) {
    for (let i = rng.int(0, 16); i > 0; i -= 1) {
      const at = target(), moment = rng.pick(at.momentIds);
      if (at.owner !== me.subjectId && once('h' + me.subjectId + at.shareId + moment)) out.hearts.push([at.shareId, me.subjectId, moment, when()]);
    }
    for (let i = rng.int(0, 6); i > 0; i -= 1) {
      const at = target();
      out.comments.push(['co-' + out.comments.length, at.shareId, me.subjectId, rng.pick(WORDS) + ' 저도 좋아해요 ' + rng.int(1, 999), rng.pick(at.momentIds), when()]);
    }
    for (let i = rng.int(0, 5); i > 0; i -= 1) {
      const at = target();
      if (at.owner !== me.subjectId && once('v' + me.subjectId + at.shareId)) { out.votes.push([at.shareId, me.subjectId, when()]); out.favorites.push([at.shareId, me.subjectId, when()]); }
    }
    for (let i = rng.int(0, 10); i > 0; i -= 1) {
      const at = target();
      if (at.owner !== me.subjectId && once('f' + me.subjectId + at.owner)) out.follows.push([me.subjectId, at.owner, when()]);
    }
    if (rng.chance(0.08)) { const at = target(); if (at.owner !== me.subjectId && once('b' + me.subjectId + at.owner)) out.blocks.push([me.subjectId, at.owner]); }
    if (rng.chance(0.1)) {
      const at = target(), kind = rng.pick(['tree', 'moment', 'owner']);
      const id = kind === 'tree' ? at.shareId : kind === 'moment' ? rng.pick(at.momentIds) : at.handle;
      if (once('x' + me.subjectId + kind + id)) out.hides.push([me.subjectId, kind, id]);
    }
  }
  // 0번·1번 회원의 첫 공유는 시험에 쓰므로 운영 숨김에서 뺀다.
  const kept = new Set(people.slice(0, 2).map(owner => owner.shares[0]?.shareId));
  for (const at of targets) {
    if (kept.has(at.shareId)) continue;
    if (rng.chance(0.02)) out.hiddenShares.push([at.shareId]);
    if (rng.chance(0.03)) out.hiddenMoments.push([at.owner, at.treeId, rng.pick(at.momentIds)]);
  }
  return out;
}
