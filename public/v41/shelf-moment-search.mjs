// #1839 1단계 — 내 순간 찾기 규칙(화면 없이 시험하는 순수 계산).
// 찾는 자료는 화면이 이미 받아 둔 내 작업공간 트리뿐이다(셸이 /api/workspace로 한 번 받아 둔 parent.LT41.trees).
// 서버·DB를 새로 부르지 않고, 남의 공개 트리도 여기에 넣지 않는다.
// 찾는 곳: 순간 제목 · 마음 한마디(메모) · 꼬리표(keywords) · 영상 제목(mediaMetadata.title).
// 한글 띄어쓰기와 대소문자는 무시한다: 양쪽에서 모든 공백을 지우고 소문자로 맞춘 뒤,
// 물음은 낱말(공백)로 나눠 모두 들어 있는 순간만 남긴다.
export const SEARCH_LIMIT = 50;

// 공백을 모두 지우고 소문자로 — '아이유 의 새 노래'와 '아이유의새노래'를 같게 본다.
export function normalizeSearchText(value) {
  return String(value == null ? '' : value).toLowerCase().replace(/\s+/gu, '');
}

// 꼬리표는 '가수:아이유'처럼 종류가 붙어 있다. 붙은 그대로와 값만 둘 다 찾는다.
export function tagSearchParts(keyword) {
  const raw = String(keyword == null ? '' : keyword).trim();
  if (!raw) return [];
  const at = raw.indexOf(':');
  if (at < 0) return [raw];
  const value = raw.slice(at + 1).trim();
  return value && value !== raw ? [raw, value] : [raw];
}

export function momentSearchTexts(moment) {
  if (!moment || typeof moment !== 'object') return { title: '', note: '', tags: [], video: '' };
  const note = [moment.note, moment.memo, moment.whyNext].find((value) => typeof value === 'string' && value) || '';
  const tags = (Array.isArray(moment.keywords) ? moment.keywords : [])
    .filter((keyword) => typeof keyword === 'string' && keyword)
    .flatMap(tagSearchParts)
    .map(normalizeSearchText);
  const video = moment.mediaMetadata && typeof moment.mediaMetadata.title === 'string' ? moment.mediaMetadata.title : '';
  return {
    title: normalizeSearchText(moment.title),
    note: normalizeSearchText(note),
    tags,
    video: normalizeSearchText(video)
  };
}

// 물음 낱말마다 가장 센 맞은 자리를 더한다. 하나라도 못 찾으면 0(결과 아님).
// 제목 > 꼬리표 > 영상 제목 > 메모 순으로 세게 본다 — 제목이 정확히 같은 순간이 맨 위에 온다.
export function momentSearchScore(moment, tokens) {
  if (!Array.isArray(tokens) || !tokens.length) return 0;
  const text = momentSearchTexts(moment);
  let score = 0;
  for (const token of tokens) {
    let hit = 0;
    if (text.title === token) hit = 12;
    else if (text.title.startsWith(token)) hit = 9;
    else if (text.title.includes(token)) hit = 7;
    if (!hit && text.tags.some((tag) => tag.includes(token))) hit = 5;
    if (!hit && text.video.includes(token)) hit = 4;
    if (!hit && text.note.includes(token)) hit = 3;
    if (!hit) return 0;
    score += hit;
  }
  return score;
}

export function searchTokens(query) {
  return String(query == null ? '' : query)
    .split(/\s+/u)
    .map(normalizeSearchText)
    .filter(Boolean);
}

// 내 작업공간 트리만 찾는다. 공유 감상(visitReadOnly)이거나 서버 기록이 아니면 빈 목록.
export function mySearchTrees({ source = '', visitReadOnly = false, trees = null } = {}) {
  if (source !== 'server' || visitReadOnly) return [];
  return Array.isArray(trees) ? trees.filter((tree) => tree && Array.isArray(tree.moments)) : [];
}

// 맞은 정도 → 날짜(최신) → 원래 차례. limit은 화면에 그릴 카드 수다(찾는 일은 끝까지 한다).
export function searchMyMoments(trees, query, { limit = SEARCH_LIMIT } = {}) {
  const tokens = searchTokens(query);
  if (!tokens.length) return [];
  const found = [];
  (Array.isArray(trees) ? trees : []).forEach((tree, treeIndex) => {
    if (!tree || !Array.isArray(tree.moments)) return;
    tree.moments.forEach((moment, momentIndex) => {
      const score = momentSearchScore(moment, tokens);
      if (!score) return;
      found.push({
        treeId: tree.id,
        treeTitle: tree.title,
        momentId: moment.id,
        title: moment.title || '',
        date: moment.date || '',
        emotion: moment.emotion || '',
        note: moment.note || moment.memo || '',
        score,
        order: treeIndex * 100000 + momentIndex,
        moment
      });
    });
  });
  found.sort((a, b) => b.score - a.score ||
    String(b.date).localeCompare(String(a.date)) ||
    a.order - b.order);
  return found.slice(0, Math.max(1, limit));
}
