// #1839 1단계 — 서재 위쪽 '내 순간 찾기' 입구와 결과 카드.
// 자료는 셸이 이미 받아 둔 내 작업공간 트리(parent.LT41.trees)뿐이다. 서버를 새로 부르지 않는다.
// 결과 카드를 누르면 그 트리를 골라 그 순간이 펼쳐진 책 화면으로 간다(뒤로 가기 = 서재, 결과는 그대로).
import { mySearchTrees, searchMyMoments, searchTokens } from '../../shelf-moment-search.mjs';
import { MSG } from '../../frame-messages.mjs';
import { t } from '../../i18n/index.mjs';

// 한 번에 그리는 카드 수. 찾은 것 전부를 볼 수 있다 — 넘으면 '더 보기'로 이어서 보여 주고 개수 상한은 없다(#1916).
const PAGE_SIZE = 40;
let mountedOnce = null;
// 서재가 처음 뜰 때 셸 작업공간이 아직 안 왔을 수 있다 — 잠깐 기다렸다 다시 붙인다(최대 3초).
const retries = new WeakMap();

function dateText(value) {
  const text = String(value || '');
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text.replace(/-/g, '.') : text;
}

function element(doc, tag, className, text) {
  const node = doc.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
}

// 셸이 이미 들고 있는 트리만 쓴다. 로그아웃·공유 감상이면 빈 목록이라 입구도 없다.
function currentTrees(win) {
  let ctx = null;
  try { ctx = win.parent && win.parent !== win ? win.parent.LT41 : null; } catch { ctx = null; }
  const visiting = !!win.LTDEMO?.visitReadOnly;
  return { ctx, trees: mySearchTrees({ source: ctx?.source, visitReadOnly: visiting, trees: ctx?.trees }) };
}

function treeName(win, tree) {
  try {
    const namer = win.LTTreeName?.displayTreeTitle;
    return namer ? namer(tree.title || '') : tree.title || '';
  } catch { return tree.title || ''; }
}

export function mountShelfMomentSearch({ openMoment, getBooks, win = window, doc = document } = {}) {
  if (mountedOnce && mountedOnce.doc === doc) return mountedOnce.api;
  const screen = doc.querySelector('#shelfScreen');
  if (!screen || typeof openMoment !== 'function') return null;
  if (!currentTrees(win).trees.length) {
    const tried = (retries.get(doc) || 0) + 1;
    retries.set(doc, tried);
    // 세는 값을 지우지 않는다 — 지우면 실패할 때마다 3초를 다시 세어 영원히 도는 타이머가 된다.
    if (tried <= 30 && typeof win.setTimeout === 'function') win.setTimeout(() => { mountShelfMomentSearch({ openMoment, getBooks, win, doc }); }, 100);
    return null;
  }
  retries.delete(doc);

  const searchHost = doc.getElementById('searchInput')?.parentElement;
  if (!searchHost) return null;
  const launch = element(doc, 'button', 'shelf-find-launch', t('shelf.findLaunch'));
  launch.type = 'button';
  launch.id = 'shelfMomentLaunch';
  launch.setAttribute('aria-label', t('shelf.findMoments'));
  launch.setAttribute('aria-controls', 'shelfMomentSearch');
  launch.setAttribute('aria-expanded', 'false');
  searchHost.classList.add('shelf-find-host');
  searchHost.append(launch);
  // 글 길이에 맞춰 넓어진 범위 단추만큼 검색 입력의 오른쪽 안쪽 여백을 둔다.
  const syncLaunchSpace = () => searchHost.style.setProperty('--shelf-find-launch-width', Math.ceil(launch.getBoundingClientRect().width) + 'px');
  syncLaunchSpace();
  if (typeof win.ResizeObserver === 'function') new win.ResizeObserver(syncLaunchSpace).observe(launch);
  const section = element(doc, 'section', 'shelf-find');
  section.hidden = true;
  section.id = 'shelfMomentSearch';
  section.setAttribute('aria-label', t('shelf.findMoments'));
  const bar = element(doc, 'form', 'shelf-find-bar');
  bar.setAttribute('role', 'search');
  const label = element(doc, 'label', 'shelf-find-label', t('shelf.findMoments'));
  label.htmlFor = 'shelfMomentQuery';
  const input = element(doc, 'input', 'shelf-find-input');
  input.id = 'shelfMomentQuery';
  input.type = 'search';
  input.autocomplete = 'off';
  input.placeholder = t('shelf.findPlaceholder');
  input.setAttribute('aria-label', t('shelf.findMoments'));
  const count = element(doc, 'span', 'shelf-find-count');
  count.id = 'shelfMomentCount';
  count.setAttribute('role', 'status');
  const close = element(doc, 'button', 'shelf-find-close', t('shelf.close'));
  close.type = 'button';
  bar.append(label, input, count, close);
  const results = element(doc, 'div', 'shelf-find-results');
  results.id = 'shelfMomentResults';
  results.setAttribute('aria-label', t('shelf.findResults'));
  results.hidden = true;
  const empty = element(doc, 'p', 'shelf-find-empty', t('shelf.findEmpty'));
  empty.hidden = true;
  const list = element(doc, 'ul', 'shelf-find-list');
  const more = element(doc, 'button', 'shelf-find-more', t('shelf.findMore'));
  more.type = 'button';
  more.hidden = true;
  results.append(empty, list, more);
  section.append(bar, results);
  screen.prepend(section);
  // 기존 책 찾기 자리 안에서 열어 서재의 세로 높이와 스크롤 주인을 바꾸지 않는다.
  function setOpen(open) {
    section.hidden = !open;
    launch.setAttribute('aria-expanded', String(open));
    if (open) {
      const rect = launch.getBoundingClientRect();
      const top = Math.max(12, Math.min(rect.bottom + 8, win.innerHeight - 220));
      section.style.setProperty('--shelf-find-top', `${top}px`);
      input.focus();
    } else {
      launch.focus();
    }
  }
  launch.addEventListener('click', () => setOpen(section.hidden));
  close.addEventListener('click', () => setOpen(false));
  section.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !input.value) {
      event.preventDefault();
      setOpen(false);
    }
  });

  let indexed = null;
  let indexedRef = null;
  let lastQuery = '';
  let shown = PAGE_SIZE;

  const thumbOf = (treeId, momentId) => {
    let books = [];
    try { books = getBooks?.() || []; } catch { books = []; }
    for (const book of books) {
      if (book.id !== treeId) continue;
      const chapter = (book.chapters || []).find((item) => item.id === momentId);
      if (chapter) return chapter.image || (chapter.thumbCandidates && chapter.thumbCandidates[0]) || '';
    }
    return '';
  };

  const indexOf = (trees) => {
    if (indexed && indexedRef === trees) return indexed;
    indexedRef = trees;
    indexed = trees.map((tree) => ({ tree, name: treeName(win, tree) }));
    return indexed;
  };

  function card(item) {
    const node = element(doc, 'button', 'shelf-find-card');
    node.type = 'button';
    node.dataset.treeId = item.treeId;
    node.dataset.momentId = item.momentId;
    const thumb = thumbOf(item.treeId, item.momentId);
    if (thumb) {
      const img = element(doc, 'img', 'shelf-find-thumb');
      img.src = thumb;
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      node.append(img);
    } else {
      node.append(element(doc, 'span', 'shelf-find-thumb is-empty', '✦'));
    }
    const text = element(doc, 'span', 'shelf-find-text');
    text.append(
      element(doc, 'span', 'shelf-find-title', item.title || t('shelf.untitledMoment')),
      element(doc, 'span', 'shelf-find-meta', [dateText(item.date), item.emotion || t('emotion.unpicked'), item.treeTitle].filter(Boolean).join(' · '))
    );
    node.append(text);
    node.addEventListener('click', () => { openMoment(item.treeId, item.momentId); });
    return node;
  }

  // keepShown: 저장 알림으로 다시 그릴 때는 이미 펼친 만큼을 그대로 둔다. 새로 찾으면 처음 쪽부터 본다.
  function render(query, { keepShown = false } = {}) {
    lastQuery = query;
    if (!keepShown) shown = PAGE_SIZE;
    const { trees } = currentTrees(win);
    const started = (win.performance || performance).now();
    let found = [];
    if (searchTokens(query).length && trees.length) {
      const indexedTrees = indexOf(trees).map((entry) => entry.tree);
      // 찾는 일은 끝까지 한다. 화면에는 shown 만큼만 그리고 나머지는 '더 보기'로 이어서 그린다.
      found = searchMyMoments(indexedTrees, query, { limit: Number.POSITIVE_INFINITY });
      const names = new Map(indexOf(trees).map((entry) => [entry.tree.id, entry.name]));
      found = found.map((item) => ({ ...item, treeTitle: names.get(item.treeId) || item.treeTitle }));
    }
    list.replaceChildren(...found.slice(0, shown).map(card));
    more.hidden = found.length <= shown;
    const took = (win.performance || performance).now() - started;
    results.dataset.ltSearchMs = took.toFixed(1);
    results.dataset.ltSearchCount = String(found.length);
    try { win.__ltMomentSearchMs = took; } catch {}
    const active = searchTokens(query).length > 0;
    results.hidden = !active;
    empty.hidden = found.length > 0 || !active;
    list.hidden = found.length === 0;
    count.textContent = active ? t('shelf.findCount', { count: found.length }) : '';
    return { found, took };
  }

  input.addEventListener('input', () => render(input.value));
  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      const first = list.querySelector('.shelf-find-card');
      if (first) first.click();
      return;
    }
    if (event.key === 'Escape' && input.value) {
      event.stopPropagation();
      event.preventDefault();
      input.value = '';
      render('');
    }
  });
  bar.addEventListener('submit', (event) => event.preventDefault());

  more.addEventListener('click', () => {
    const from = shown;
    shown += PAGE_SIZE;
    render(lastQuery, { keepShown: true });
    // 단추가 사라지면 초점이 갈 곳을 잃는다 — 새로 나온 첫 카드로 옮긴다.
    if (more.hidden) list.children[from]?.focus();
  });

  // 저장이 끝나 새 목록이 오면(저장·배경 저장·이름 바꿈) 지금 찾는 말로 다시 찾는다.
  // 메시지 이름은 화면 메시지 목록(MSG)의 값을 쓴다 — 글자만 맞춰 보면 이름이 달라 한 번도 맞지 않는다.
  win.addEventListener?.('message', (event) => {
    const type = event?.data?.type;
    if (type && (type === MSG.treesSaved || type === MSG.treesRenamed)) {
      indexed = null;
      indexedRef = null;
      if (searchTokens(lastQuery).length) render(lastQuery, { keepShown: true });
    }
  });

  const api = {
    doc,
    render,
    query: () => input.value,
    results: () => results,
    reset() { input.value = ''; render(''); }
  };
  mountedOnce = { doc, api };
  return api;
}
