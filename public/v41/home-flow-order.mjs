// #2014 시제품: 첫 화면 '오늘 다른 팬들이 반한 순간' 열의 순서·문구·주소(화면 없이 시험할 수 있는 순수 함수만 둔다).
export const HOME_FLOW_MIN_WIDTH = 1440;
// 공개 순간 API가 한 번에 주는 상한(서버 MOMENT_FEED_LIMIT과 같다).
export const HOME_FLOW_FEED_LIMIT = 30;
// 열에 올리는 카드 수. 공감 숫자는 순간마다 한 번씩 물어야 해서(묶음 조회 없음) 이 수가 곧 공감 조회 횟수다.
export const HOME_FLOW_CARD_LIMIT = 12;

const dateOf = item => String(item?.date || '');
const usable = item => !!item && typeof item.id === 'string' && item.id && typeof item.shareId === 'string' && item.shareId
  && typeof item.thumbnail === 'string' && item.thumbnail && typeof item.title === 'string' && item.title.trim();

// 공감 숫자를 물을 후보: 받은 공개 순간에서 보는 사람이 숨긴 것을 빼고, 최신 날짜 순으로 상한까지.
// (공개 순간 API는 전체 범위를 무작위로 섞어 주므로, 받은 묶음 안에서 최신순을 만든다.)
export function pickFlowCandidates(items, { hidden = () => false, limit = HOME_FLOW_CARD_LIMIT } = {}) {
  const seen = new Set(), out = [];
  for (const item of Array.isArray(items) ? items : []) {
    if (!usable(item) || hidden(item)) continue;
    const key = item.shareId + '/' + item.id;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  out.sort((a, b) => dateOf(b).localeCompare(dateOf(a)) || a.id.localeCompare(b.id));
  return out.slice(0, Math.max(0, limit));
}

const peopleOf = value => { const n = Number(value); return Number.isSafeInteger(n) && n > 0 ? n : 0; };

// 순서: 같은 순간 공감이 많은 순간 먼저. 같거나 없으면 최신 날짜 먼저.
export function orderFlowItems(items, counts = new Map()) {
  return items.map(item => ({ item, people: peopleOf(counts.get(item.shareId + '/' + item.id)) }))
    .sort((a, b) => b.people - a.people || dateOf(b.item).localeCompare(dateOf(a.item)) || a.item.id.localeCompare(b.item.id));
}

// 0명이면 숫자 줄을 두지 않는다.
export const flowCountText = people => peopleOf(people) ? peopleOf(people) + '명이 반했어요' : '';

// 누르면 둘러보기 순간에서 그 순간이 든 공개 트리를 그 순간 자리에서 연다.
export const flowHref = item => '#explore/moments?scope=tree&share=' + encodeURIComponent(item.shareId) + '&moment=' + encodeURIComponent(item.id);

// PR 미리보기에는 서버 저장 주소가 없어 공개 순간 API가 늘 503이다(AGENTS.md). 그래서 미리보기에서는 열이 숨는다.
// 주소에 ltflow=1 을 붙인 PR 미리보기·로컬에서만 예시 자료로 열을 보여 준다. 운영 주소에서는 무시한다
// (views/tree/xmas-preview-gate.mjs 와 같은 문).
export function flowPreviewAllowed(hostname, query) {
  const host = String(hostname || '').toLowerCase();
  const preview = (host.endsWith('.lovetree-4-0.pages.dev') && host !== 'lovetree-4-0.pages.dev') || host === 'localhost' || host === '127.0.0.1';
  return preview && new URLSearchParams(String(query || '')).get('ltflow') === '1';
}
