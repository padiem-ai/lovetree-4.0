// #2788 후속: '어디에 담을까요?' 칩 한 벌 — 자세한 추가·쉬운 추가·찾아서 추가가 같은 부품을 쓴다.
// 차례: 모아둔 순간 → 자주 쓴 내 트리(순간이 많은 차례, 최대 4개) → 더 보기 → + 새 트리 만들기.
// 이 파일은 줄 세우기와 칩 그리기만 맡는다. 무엇을 골랐는지·저장은 부르는 쪽이 들고 있다.

export const PLACE_CHIP_LIMIT = 4;
// 아직 없는 '모아둔 순간'(첫 담기 때 만들어진다)과 '+ 새 트리 만들기' 칩의 표시값.
export const INBOX_PLACE = '@inbox';
export const NEW_PLACE = '@new';
// 지난번 담은 곳 — 쉬운 추가·자세한 추가가 함께 쓴다(예전 자세한 추가 칸은 읽기만 한다).
export const LAST_PLACE_KEY = 'lt41.lastAddPlace';
// #2924: 담을 때 보던 화면의 트리 — 새로고침 뒤에도 '다른 트리 화면으로 옮겨 갔는지'를 가리려고 함께 남긴다.
// 첫 화면에서 담았으면 빈 값이다.
export const LAST_PLACE_ORIGIN_KEY = 'lt41.lastAddPlaceOrigin';
const OLD_DETAILED_KEY = 'lt41.detailedAddTreeId';

export function readLastPlace(storage = globalThis.localStorage) {
  try { return storage?.getItem?.(LAST_PLACE_KEY) || storage?.getItem?.(OLD_DETAILED_KEY) || ''; } catch { return ''; }
}
export function rememberPlace(treeId, storage = globalThis.localStorage) {
  try { if (treeId) storage?.setItem?.(LAST_PLACE_KEY, treeId); } catch { /* 기억 못 하면 다음에 기본 자리로 연다 */ }
}
// 저장소를 못 읽으면 null(부르는 쪽이 이번 화면의 기억을 대신 쓴다), 읽었는데 비었으면 ''(첫 화면에서 담음).
export function readLastPlaceOrigin(storage = globalThis.localStorage) {
  try {
    if (!storage || typeof storage.getItem !== 'function') return null;
    return String(storage.getItem(LAST_PLACE_ORIGIN_KEY) || '');
  } catch { return null; }
}
export function rememberPlaceOrigin(treeId, storage = globalThis.localStorage) {
  try { storage?.setItem?.(LAST_PLACE_ORIGIN_KEY, treeId ? String(treeId) : ''); } catch { /* 기억 못 하면 이번 화면에서만 판단한다 */ }
}

// trees: [{id, name, inbox, count}] → 칩 줄. 모아둔 순간이 없으면 withInbox일 때 INBOX_PLACE 칩을 맨 앞에 둔다.
// 고른 트리가 접힌 쪽에 있으면 넷째 자리를 그 트리로 바꿔 늘 보이게 한다.
export function placeRows(trees, { chosen = '', showAll = false, limit = PLACE_CHIP_LIMIT, withInbox = true } = {}) {
  const list = Array.isArray(trees) ? trees.filter(tree => tree?.id) : [];
  const inbox = list.find(tree => tree.inbox);
  const others = list.filter(tree => !tree.inbox)
    .map((tree, index) => ({ tree, index }))
    .sort((a, b) => (Number(b.tree.count) || 0) - (Number(a.tree.count) || 0) || a.index - b.index)
    .map(entry => entry.tree);
  let shown = others;
  const folded = !showAll && others.length > limit;
  if (folded) {
    shown = others.slice(0, limit);
    const picked = others.find(tree => tree.id === chosen);
    if (picked && !shown.includes(picked)) shown = [...others.slice(0, limit - 1), picked];
  }
  const head = inbox ? [inbox] : withInbox ? [{ id: INBOX_PLACE, inbox: true, name: '' }] : [];
  return { rows: [...head, ...shown], folded };
}

// #2830: 칩에 적을 이름 한 벌. 실제 트리 줄은 그 트리 이름을 그대로 쓴다(기본 이름 번역·사용자 이름 유지는 부르는 쪽 nameOf 몫).
// 자리표(@inbox) 칩만 기본 이름(labels.inbox)을 쓴다 — 이름을 바꾼 inbox 트리도 사용자 이름으로 보인다.
// 임시 보관함과 이름이 똑같은 내 트리가 있으면 inbox 칩에 labels.inboxMarked를 붙여 둘이 구분되게 한다.
export function placeChipLabels(rows, { labels = {}, nameOf = tree => tree?.name } = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const inboxName = labels.inbox || '';
  const named = list.map(tree => {
    if (tree?.id === INBOX_PLACE) return inboxName;
    const name = String(nameOf(tree) ?? '').trim();
    return name || (tree?.inbox ? inboxName : '');
  });
  const clash = Boolean(inboxName) && list.some((tree, index) => tree?.id !== INBOX_PLACE && !tree?.inbox && named[index] === inboxName);
  const marked = labels.inboxMarked || inboxName;
  if (!clash || marked === inboxName) return named;
  return named.map((label, index) => {
    const tree = list[index];
    if (tree?.id === INBOX_PLACE) return marked;
    if (tree?.inbox && label === inboxName) return marked;
    return label;
  });
}

// host 안을 칩으로 다시 그린다. chosen은 트리 id·INBOX_PLACE·NEW_PLACE 가운데 하나다.
export function renderPlaceChips(host, { doc = globalThis.document, rows = [], folded = false, chosen = '', labels = {}, nameOf = tree => tree.name, onPick = () => {}, onMore = () => {} } = {}) {
  if (!host || !doc?.createElement) return [];
  const chip = (id, label, checked) => {
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'lt-place-chip';
    button.dataset.placeId = id;
    button.setAttribute?.('role', 'radio');
    button.setAttribute?.('aria-checked', String(checked));
    button.textContent = label;
    button.onclick = () => onPick(id);
    return button;
  };
  const chipLabels = placeChipLabels(rows, { labels, nameOf });
  const kids = rows.map((tree, index) => chip(tree.id, chipLabels[index], tree.id === chosen));
  if (folded) {
    const more = doc.createElement('button');
    more.type = 'button';
    more.className = 'lt-place-chip lt-place-more';
    more.textContent = labels.more || '';
    more.onclick = () => onMore();
    kids.push(more);
  }
  kids.push(chip(NEW_PLACE, labels.newTree || '', chosen === NEW_PLACE));
  host.replaceChildren(...kids);
  return kids;
}
