// 새 소식(버전 업데이트 노트) — #611.
// 원본은 public/v41/updates.json 하나. 화면·알림 모두 이 파일을 읽는다.
// 마지막으로 본 버전은 서버 저장 없이 브라우저(localStorage, try/catch)에 둔다.
import { localDateOnly } from './local-date.mjs';
import {openDialog} from './dialog-host.mjs';
import { t, getLang, onLangChange } from './i18n/index.mjs';

export const SEEN_KEY = 'lt41.updatesSeen';
// #638: '새로워졌어요' 카드는 하루에 한 번만 뜬다 — 같은 날 버전이 여러 번 올라가도(4.1.3→4.1.4)
// 두 번째부터는 카드 대신 점·새 소식 입구로만 알린다. 날짜는 기기의 지역 날짜(#547와 같은 규칙).
export const CARD_DAY_KEY = 'lt41.updatesCardDay';
const VERSION_RE = /^\d+\.\d+\.\d+$/;

export function validVersion(value) {
  return typeof value === 'string' && VERSION_RE.test(value.trim());
}

/** 버전 세 숫자를 n.m.p로 비교한다(-1/0/1). */
export function compareVersions(a, b) {
  const pa = String(a || '').split('.').map(Number);
  const pb = String(b || '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/** 가장 새 버전의 노트 항목(없으면 null). */
export function latestEntry(updates) {
  let best = null;
  for (const entry of Array.isArray(updates) ? updates : []) {
    if (!validVersion(entry?.version)) continue;
    if (!best || compareVersions(entry.version, best.version) > 0) best = entry;
  }
  return best;
}

/** 항목 끝에 붙는 짧은 이름표. AI 명예회원은 '○○ 님', 사용자 의견은 짧은 출처 문구.
 *  호칭은 2026-11-15 대표 결정, 이름표 모양은 2026-11-17 대표 결정. */
export function sourceLabel(item) {
  if (!item || typeof item !== 'object') return '';
  if (item.source === 'ai_tester') {
    const name = String(item.tester ?? '').trim();
    if (getLang() !== 'ko') return t('news.aiTester');
    return name ? t('news.testerName', { name }) : t('news.aiTester');
  }
  if (item.source === 'user') return t('news.userOpinion');
  return '';
}

/** 창 맨 아래에 한 번만 쓰는 출처 집계 줄. 이름이 여러 개면 '○○ 님 5 · △△ 님 3'. */
export function sourceSummary(items) {
  const counts = new Map();
  for (const item of Array.isArray(items) ? items : []) {
    if (item?.source !== 'ai_tester') continue;
    const name = sourceLabel(item);
    counts.set(name, (counts.get(name) || 0) + 1);
  }
  if (!counts.size) return '';
  const rows = [...counts.entries()];
  if (rows.length === 1) return t('news.aiSummaryOne', { names: rows[0][0], count: rows[0][1] });
  return t('news.aiSummary', { list: rows.map(([name, n]) => `${name} ${n}`).join(' · ') });
}

export function readSeen(storage) {
  try {
    const value = storage?.getItem?.(SEEN_KEY);
    return validVersion(value) ? value.trim() : null;
  } catch {
    return null;
  }
}

export function markSeen(storage, version) {
  if (!validVersion(version)) return;
  try { storage?.setItem?.(SEEN_KEY, version.trim()); } catch { /* 저장소가 없으면 이번 접속만 알린다 */ }
}

import { escapeHtml as esc } from './html-escape.mjs'; // A-15: 글자 막기 정본 한 벌

/** 노트 목록을 쉬운 말 한 줄씩으로 그리는 조각. 버전·날짜·새로워진 것·고친 것·아직 준비 중 그대로만 쓴다.
 *  2026-11-17 대표 결정: AI 명예회원 출처는 항목 끝 이름표(하트 + '○○ 님', 13px)로만 붙이고,
 *  같은 긴 문장을 항목마다 되풀이하지 않는다. 창 맨 아래에는 출처별 개수를 한 줄로 모은다. */
export const UPDATES_PAGE_SIZE = 5;
export const UPDATES_GROUP_LIMIT = 6;

function sortedEntries(updates) {
  return (Array.isArray(updates) ? updates : [])
    .filter(entry => validVersion(entry?.version))
    .slice()
    .sort((a, b) => compareVersions(b.version, a.version));
}

function itemTag(item) {
  const label = sourceLabel(item);
  if (!label) return '';
  if (item.source !== 'ai_tester') return `<small class="updates-source-user">${esc(label)}</small>`;
  const who = String(item.tester ?? '').trim();
  const aria = getLang() !== 'en' && who ? t('news.testerAria', { name: who }) : t('news.aiTesterAria');
  return `<span class="updates-source" aria-label="${esc(aria)}"><span class="updates-heart" aria-hidden="true">♥</span><strong>${esc(label)}</strong></span>`;
}

function countsOf(entry) {
  const items = Array.isArray(entry?.items) ? entry.items : [];
  return {
    fresh: items.filter(i => i?.kind === 'new').length,
    fixes: items.filter(i => i?.kind === 'fix').length,
    ai: items.filter(i => i?.source === 'ai_tester').length
  };
}

// #2940: 원문은 한국어, 영어 화면에는 항목마다 붙인 영어 문구(textEn)를 쓴다.
// #790: 일본어 화면에는 textJa, 없으면 textEn을 쓴다.
function itemText(item) {
  const lang = getLang();
  const pick = (key) => (typeof item?.[key] === 'string' && item[key].trim() ? item[key] : '');
  const value = lang === 'ja' ? (pick('textJa') || pick('textEn') || item?.text)
    : lang === 'en' ? (pick('textEn') || item?.text) : item?.text;
  return String(value || '').trim();
}

function firstLine(entry) {
  const items = Array.isArray(entry?.items) ? entry.items : [];
  const first = items.find(i => i?.text) || items[0];
  return itemText(first);
}

/** 목록 페이지 조각: 버전 카드 5개씩, 페이지 번호로 넘긴다. */
export function renderUpdatesList(updates, page = 1) {
  const entries = sortedEntries(updates);
  if (!entries.length) return `<p class="panel-note">${esc(t('news.updatesEmpty'))}</p>`;
  const totalPages = Math.max(1, Math.ceil(entries.length / UPDATES_PAGE_SIZE));
  const current = Math.min(Math.max(1, Number(page) || 1), totalPages);
  const slice = entries.slice((current - 1) * UPDATES_PAGE_SIZE, current * UPDATES_PAGE_SIZE);
  const cards = slice.map(entry => {
    const c = countsOf(entry);
    return `<button type="button" class="updates-version-card" data-updates-version="${esc(entry.version)}">
      <span class="updates-version-card-head"><strong>${esc(t('news.lovetreeVersion', { version: entry.version }))}</strong><span>${esc(entry.date || '')}</span></span>
      <span class="updates-version-card-line">${esc(firstLine(entry))}</span>
      <span class="updates-version-card-counts">${esc(t('news.countsLine', { fresh: c.fresh, fixes: c.fixes, ai: c.ai }))}</span>
    </button>`;
  }).join('');
  const nums = Array.from({length: totalPages}, (_, i) => i + 1)
    .map(n => n === current
      ? `<span class="updates-page-cur" aria-current="page">${n}</span>`
      : `<button type="button" class="updates-page-btn" data-updates-page="${n}">${n}</button>`).join('');
  const prevBtn = current > 1 ? `<button type="button" class="updates-page-btn" data-updates-page="${current - 1}">${esc(t('news.prev'))}</button>` : `<span class="updates-page-off">${esc(t('news.prev'))}</span>`;
  const nextBtn = current < totalPages ? `<button type="button" class="updates-page-btn" data-updates-page="${current + 1}">${esc(t('news.next'))}</button>` : `<span class="updates-page-off">${esc(t('news.next'))}</span>`;
  return `<div class="updates-version-cards">${cards}</div><nav class="updates-pages" aria-label="${esc(t('news.pagesAria'))}">${prevBtn}${nums}${nextBtn}</nav>`;
}

/** 버전 하나만 보이는 조각: kind·source 묶음, 6개 넘는 묶음은 접는다. */
export function renderUpdatesVersion(updates, version, expanded = new Set()) {
  const entries = sortedEntries(updates);
  const entry = entries.find(e => e.version === version) || entries[0];
  if (!entry) return `<p class="panel-note">${esc(t('news.updatesEmpty'))}</p>`;
  const idx = entries.indexOf(entry);
  const prevEntry = entries[idx + 1] || null;
  const nextEntry = entries[idx - 1] || null;
  const group = (title, rows, key) => {
    if (!rows.length) return '';
    const open = expanded.has(key);
    const shown = open ? rows : rows.slice(0, UPDATES_GROUP_LIMIT);
    const lines = shown.map(item => `<li>${esc(itemText(item))}${itemTag(item)}</li>`).join('');
    const more = !open && rows.length > UPDATES_GROUP_LIMIT
      ? `<button type="button" class="updates-more-btn" data-updates-expand="${esc(key)}">${esc(t('news.moreCount', { count: rows.length - UPDATES_GROUP_LIMIT }))}</button>` : '';
    return `<section class="updates-kind"><h3>${esc(title)}</h3><ul>${lines}</ul>${more}</section>`;
  };
  const items = Array.isArray(entry.items) ? entry.items : [];
  const byKind = kind => items.filter(i => i?.kind === kind);
  const bySource = items.filter(i => i?.source === 'ai_tester');
  const groups = group(t('news.groupNew'), byKind('new'), 'new')
    + group(t('news.groupFix'), byKind('fix'), 'fix')
    + group(t('news.groupSoon'), byKind('soon'), 'soon')
    + group(t('news.groupAi'), bySource, 'ai');
  const prevBtn = prevEntry ? `<button type="button" class="updates-nav-btn" data-updates-goto="${esc(prevEntry.version)}">${esc(t('news.prevVersion'))}</button>` : `<span class="updates-nav-off">${esc(t('news.prevVersion'))}</span>`;
  const nextBtn = nextEntry ? `<button type="button" class="updates-nav-btn" data-updates-goto="${esc(nextEntry.version)}">${esc(t('news.nextVersion'))}</button>` : `<span class="updates-nav-off">${esc(t('news.nextVersion'))}</span>`;
  const summary = sourceSummary(bySource);
  return `<div class="updates-version-nav updates-version-nav-top">
      <button type="button" class="updates-back-btn" data-updates-back="1">${esc(t('news.backToList'))}</button>
    </div><section class="updates-version" data-updates-version="${esc(entry.version)}" data-active="true">
      <h2 class="updates-version-title">${esc(t('news.lovetreeVersion', { version: entry.version }))} <span>${esc(entry.date || '')}</span></h2>${groups}
    </section>${summary ? `<p class="updates-source-summary">${esc(summary)}</p>` : ''}
    <div class="updates-version-nav"><button type="button" class="updates-back-btn" data-updates-back="1">${esc(t('news.backToList'))}</button>${prevBtn}${nextBtn}</div>`;
}

/** 옛 모양(전부 한 페이지) — 기존 시험·호출을 위해 남긴다. */
export function renderUpdates(updates, activeVersion = '') {
  const entries = sortedEntries(updates);
  if (!entries.length) return `<p class="panel-note">${esc(t('news.updatesEmpty'))}</p>`;
  const sections = entries.map(entry => {
    const groups = [['new', 'news.groupRenewed'], ['fix', 'news.groupFix'], ['soon', 'news.groupSoon']]
      .map(([kind, title]) => {
        const rows = (Array.isArray(entry.items) ? entry.items : []).filter(item => item?.kind === kind);
        if (!rows.length) return '';
        const lines = rows.map(item => `<li>${esc(itemText(item))}${itemTag(item)}</li>`).join('');
        return `<section class="updates-kind"><h3>${esc(t(title))}</h3><ul>${lines}</ul></section>`;
      }).join('');
    return `<section class="updates-version" data-updates-version="${esc(entry.version)}"${activeVersion === entry.version ? ' data-active="true"' : ''}>
      <h2 class="updates-version-title">${esc(t('news.lovetreeVersion', { version: entry.version }))} <span>${esc(entry.date || '')}</span></h2>${groups}</section>`;
  }).join('');
  const summary = sourceSummary(entries.flatMap(entry => Array.isArray(entry.items) ? entry.items : []));
  return sections + (summary ? `<p class="updates-source-summary">${esc(summary)}</p>` : '');
}

// '러브트리가 걸어온 길'(261116 대표 확정): 새 소식 창 맨 아래 접이식 구획. 옛것 → 지금 순서로 세대 카드를 세운다.
// 자료는 public/v41/eras.json 하나. 못 읽으면 구획을 조용히 숨긴다(빈 카드·오류 문구를 남기지 않는다).
export const ERAS_PATH = '/v41/eras.json';

/** 카드로 그릴 수 있는 세대만 남긴다(번호·이름이 없으면 버린다). */
export function erasModel(list) {
  return (Array.isArray(list) ? list : [])
    .filter(era => era && typeof era.mark === 'string' && era.mark.trim() && typeof era.name === 'string' && era.name.trim())
    .slice(0, 12);
}

/** 세대 카드 다섯 장을 위에서 아래로(옛것 → 지금). 마지막(지금) 카드만 금테다. */
export function renderEras(list) {
  const rows = erasModel(list);
  if (!rows.length) return '';
  const lang = getLang();
  const pick = (era, jaKey, enKey, plain) => (lang === 'ja' && era[jaKey]) ? era[jaKey]
    : (lang === 'ja' || lang === 'en') && era[enKey] ? era[enKey] : plain;
  return rows.map((era, i) => `<li class="eras-card"${i === rows.length - 1 ? ' data-current="true"' : ''}>
      <span class="eras-mark" aria-hidden="true">${esc(era.mark)}</span>
      <p class="eras-name">${esc(pick(era, 'nameJa', 'nameEn', era.name))}</p>
      <p class="eras-when">${esc(pick(era, 'whenJa', 'whenEn', era.when || ''))}</p>
      <p class="eras-line">${esc(pick(era, 'lineJa', 'lineEn', era.line || ''))}</p>
    </li>`).join('');
}

async function defaultFetchJson() {
  const response = await fetch('/v41/updates.json', { headers: { accept: 'application/json' } });
  if (!response.ok) return null;
  const body = await response.json().catch(() => null);
  return Array.isArray(body) ? body : null;
}

/**
 * 셸 배선. $는 문서 조회, showPanel은 셸의 공통 창 여는 함수.
 * onDot(unread)는 계정 단추 점 상태 보고 — 새 소식 점(#611).
 */
export function mountUpdates({ $, showPanel, fetchJson, fetchEras, storage, onDot, suppressCard }) {
  const load = typeof fetchJson === 'function' ? fetchJson : defaultFetchJson;
  const loadEras = typeof fetchEras === 'function'
    ? fetchEras
    : async () => {
      try {
        const response = await fetch(ERAS_PATH, { headers: { accept: 'application/json' } });
        if (!response?.ok) return null;
        const body = await response.json().catch(() => null);
        return Array.isArray(body) ? body : null;
      } catch {
        return null;
      }
    };
  let erasPromise = null;
  const store = storage ?? (() => { try { return globalThis.localStorage; } catch { return null; } })();
  let cache = null;
  let cachePromise = null;
  let cardShown = false; // "접속 때 한 번"
  let cardSuppressed = false;

  async function ensure() {
    if (cache !== null) return cache;
    if (!cachePromise) cachePromise = load().then(list => { cache = Array.isArray(list) ? list : []; return cache; }).catch(() => { cache = []; return cache; });
    return cachePromise;
  }

  function showCard(entry) {
    const card = $('updates-card');
    if (!card || cardShown) return;
    // #2174: 첫 방문 안내가 뜨는 방문(처음 온 손님)에는 카드를 띄우지 않는다. 안내를 닫아도
    // 그 방문에서는 그대로이고, 오늘 본 날짜도 적지 않으므로 다음 방문부터 기존 규칙대로 뜬다.
    try { if (typeof suppressCard === 'function' && suppressCard()) { cardSuppressed = true; return; } } catch {}
    cardSuppressed = false;
    // #638: 하루에 한 번 — 같은 날 이미 카드를 본 접속이면 다시 띄우지 않는다(점은 그대로).
    const day = localDateOnly();
    if (!day) return; // 날짜를 알 수 없으면 기존 규칙(접속 때 한 번)만 쓴다
    let seenDay = '';
    try { seenDay = store?.getItem?.(CARD_DAY_KEY) || ''; } catch { seenDay = ''; }
    if (seenDay === day) return;
    cardShown = true;
    try { store?.setItem?.(CARD_DAY_KEY, day); } catch { /* 저장소가 없으면 이번 접속만 */ }
    const text = $('updates-card-text');
    if (text) text.textContent = t('updates.cardTitle', { version: entry.version });
    card.hidden = false;
  }

  function hideCard() {
    const card = $('updates-card');
    if (card) card.hidden = true;
  }

  // #625: 카드는 첫 화면(빈 주소·#home) 전용이다. 안쪽 화면(책·보드·지도·내 트리)은 상단 도구 줄과
  // 아래 컨트롤이 화면을 채워, 어떤 고정 위치도 단추를 가린다(390 실측: 카드 76~132 vs 책 '순간 목차' 64~110).
  // 첫 화면을 벗어나면 카드를 숨기고, 다시 첫 화면으로 와도 '접속 때 한 번' 규칙대로 다시 띄우지 않는다.
  const onHome = () => {
    const hash = globalThis.location?.hash || '';
    return !hash || hash === '#home';
  };
  const hideCardOffHome = () => { if (cardShown && !onHome()) hideCard(); };
  globalThis.addEventListener?.('hashchange', hideCardOffHome);

  async function start() {
    const list = await ensure();
    const latest = latestEntry(list);
    const seen = readSeen(store);
    const newer = !!latest && (!seen || compareVersions(latest.version, seen) > 0);
    if (typeof onDot === 'function') onDot(newer);
    // 첫 화면(빈 주소·#home)에서만 작은 카드를 보인다 — 책·보드·지도 같은 안쪽 화면의
    // 단추를 가려 막지 않는다. 점과 '새 소식' 입구는 그대로 남는다(지도 화면 시험이 막혔던 자리).
    const atHome = onHome();
    if (newer && latest && atHome) showCard(latest);
    else cardSuppressed = false;
    return { latest: latest?.version || null, newer };
  }

  // 회원 확인이 늦게 끝나 처음 방문으로 잘못 숨긴 경우에만 현재 읽음·화면 상태를 다시 확인한다.
  function retrySuppressedCard() {
    if (cardSuppressed) return start();
  }

  // 구획은 처음에 접힌 채로 두고, 자료를 못 읽으면 숨긴다(오류 문구·빈 카드 없음).
  async function openEras() {
    const box = $('eras');
    const host = $('eras-list');
    if (!box || !host) return;
    if (!erasPromise) erasPromise = Promise.resolve().then(loadEras).catch(() => null);
    const body = await erasPromise;
    const html = renderEras(body);
    if (!html) {
      host.innerHTML = '';
      box.hidden = true;
      return;
    }
    host.innerHTML = html;
    box.hidden = false;
  }

  let currentPage = 1;
  let currentVersion = '';
  const expandedGroups = new Set();

  function paintList(list) {
    currentVersion = '';
    const host = $('updates-list');
    if (host) host.innerHTML = renderUpdatesList(list, currentPage);
  }
  function paintVersion(list, version) {
    currentVersion = version;
    const host = $('updates-list');
    if (host) host.innerHTML = renderUpdatesVersion(list, version, expandedGroups);
  }
  try {
    onLangChange(async () => {
      if (cache === null) return;
      if (currentVersion) paintVersion(cache, currentVersion); else paintList(cache);
      const tx = $('updates-card-text');
      const latest = latestEntry(cache);
      if (tx && latest) tx.textContent = t('updates.cardTitle', { version: latest.version });
      const erasBox = $('eras');
      if (erasBox && !erasBox.hidden) void openEras();
    });
  } catch {}
  function markCurrent(version, latest) {
    const seenBefore = readSeen(store);
    if (!seenBefore || compareVersions(version, seenBefore) > 0) markSeen(store, version);
    const seen = readSeen(store);
    const newer = !!latest && compareVersions(latest.version, seen || '') > 0;
    if (typeof onDot === 'function') onDot(newer);
    hideCard();
  }

  async function openUpdates(version) {
    const list = await ensure();
    const latest = latestEntry(list);
    const explicit = validVersion(version);
    // 명시 버전이 없을 때: 안 본 최신 버전이 있으면 그 버전 화면을, 다 봤으면 목록을 연다.
    // (호출부가 버전을 골라 열면 그 버전 화면을 연다.)
    // 주소 버전(#updates/4.1.19)이 있으면 그 버전을 연다.
    // 명시 버전·주소 버전이 없으면: 아직 안 본 최신 버전이 있으면 그 버전 화면을, 다 봤으면 목록을 연다.
    let fromHash = '';
    try {
      const m = /#updates\/([\d.]+)/.exec(globalThis.location?.hash || '');
      if (m && validVersion(m[1])) fromHash = m[1].trim();
    } catch {}
    const wanted = explicit ? version.trim() : fromHash;
    const seen = readSeen(store);
    const unseenLatest = latest && (!seen || compareVersions(latest.version, seen) > 0) ? latest.version : '';
    if (wanted) {
      expandedGroups.clear();
      paintVersion(list, wanted);
      if (typeof showPanel === 'function') showPanel('updates-panel');
      else { const panel = $('updates-panel'); if (panel) openDialog(panel); }
      if (validVersion(wanted)) markCurrent(wanted, latest);
      void openEras();
      return wanted;
    }
    if (unseenLatest) {
      expandedGroups.clear();
      paintVersion(list, unseenLatest);
      if (typeof showPanel === 'function') showPanel('updates-panel');
      else { const panel = $('updates-panel'); if (panel) openDialog(panel); }
      markCurrent(unseenLatest, latest);
      void openEras();
      return unseenLatest;
    }
    currentPage = 1;
    paintList(list);
    if (typeof showPanel === 'function') showPanel('updates-panel');
    else { const panel = $('updates-panel'); if (panel) openDialog(panel); }
    void openEras();
    return '';
  }

  function wireList() {
    const host = $('updates-list');
    if (!host || !host.dataset || host.dataset.wired === '1') return;
    host.dataset.wired = '1';
    host.addEventListener('click', async event => {
      const card = event.target.closest?.('[data-updates-version]');
      const pageBtn = event.target.closest?.('[data-updates-page]');
      const backBtn = event.target.closest?.('[data-updates-back]');
      const gotoBtn = event.target.closest?.('[data-updates-goto]');
      const expandBtn = event.target.closest?.('[data-updates-expand]');
      if (expandBtn) {
        expandedGroups.add(expandBtn.dataset.updatesExpand);
        const list = await ensure();
        const current = host.querySelector('[data-updates-version]')?.dataset?.updatesVersion || latestEntry(list)?.version || '';
        paintVersion(list, current);
        return;
      }
      if (backBtn) {
        const list = await ensure();
        paintList(list);
        return;
      }
      if (gotoBtn) {
        const list = await ensure();
        expandedGroups.clear();
        paintVersion(list, gotoBtn.dataset.updatesGoto);
        const latest = latestEntry(list);
        markCurrent(gotoBtn.dataset.updatesGoto, latest);
        return;
      }
      if (pageBtn) {
        currentPage = Number(pageBtn.dataset.updatesPage) || 1;
        const list = await ensure();
        paintList(list);
        return;
      }
      if (card) {
        const list = await ensure();
        expandedGroups.clear();
        paintVersion(list, card.dataset.updatesVersion);
        const latest = latestEntry(list);
        markCurrent(card.dataset.updatesVersion, latest);
      }
    });
  }
  wireList();

  // '걸어온 길' 제목 줄은 접기/펴기 단추다 — 화면 읽기 프로그램에도 열림 상태를 알린다(aria-expanded).
  const erasBox = $('eras');
  erasBox?.addEventListener?.('toggle', () => {
    const summary = erasBox.querySelector?.('.eras-summary');
    if (summary) summary.setAttribute('aria-expanded', erasBox.open ? 'true' : 'false');
  });

  $('updates-view')?.addEventListener?.('click', () => { void openUpdates(); });
  $('updates-dismiss')?.addEventListener?.('click', async () => {
    const list = await ensure();
    const latest = latestEntry(list);
    if (latest) markSeen(store, latest.version);
    hideCard();
    if (typeof onDot === 'function') onDot(false);
  });

  return { start, openUpdates, retrySuppressedCard };
}
