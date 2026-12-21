// #1098 3단계 — 내 소식 창(화면). 서버 길은 #1159에서 만든 두 경로만 쓴다 — 서버 코드는 이 화면 작업에서 바꾸지 않는다.
//  · 목록(GET /api/community/my-news)을 열면 서버가 '여기까지 읽음'을 남긴다(#1159) — 창이 열리는 즉시 점을 지운다.
//  · 안 읽은 수(GET /api/community/my-news/unread-count)는 계정 단추의 점과 계정 메뉴 숫자를 갱신한다. 수가 0이면 점은 숨는다.
//  · 줄은 서버가 하루(한국 날짜)·종류·대상으로 묶어 최신순으로 내려 준다 — 화면은 그 순서를 그대로 그리고,
//    하루가 바뀌는 자리에 날짜 줄을 하나 쓴다. 같은 순간의 ♡ 5개는 서버가 한 줄('♡ 5')로 내려 준다.
//  · 불러오기에 실패하면 창 안에 짧은 안내 한 줄만 남긴다 — 창이 비거나 화면이 깨지지 않게.

import {openDialog} from './dialog-host.mjs';
import {personHandle,personHash} from './person-route.mjs';
import {STATE_TEXT,failedText,paintStateNotice} from './state-notice.mjs';
import {sanctionAppealStateText,sanctionLineCanAppeal,sanctionNewsText} from './sanction-text.mjs';
import {t,getLang,onLangChange,intlLocale} from './i18n/index.mjs';
import {memoryDayMoment} from './domain.mjs';
import {localDateOnly} from './local-date.mjs';

/** 종류 이름표 — 줄 머리에 붙는다('♡ 5'·'댓글 2'·'담기 3'). 모르는 종류는 빈 값(그 줄은 그리지 않는다). */
export const NEWS_KIND_LABEL = { heart: '♡', comment: '댓글', reply: '새 답글', favorite: '담기', sanction: '활동 제한', follow: '새 팔로워' };

const KIND_KEYS = { comment: 'news.kindComment', reply: 'news.kindReply', favorite: 'news.kindFavorite', sanction: 'news.kindSanction', follow: 'news.kindFollow', discovery: 'news.kindDiscovery' };

export function newsLineLabel(line) {
  const kind = String(line?.kind || '');
  const label = kind === 'heart' ? '♡' : KIND_KEYS[kind] ? t(KIND_KEYS[kind]) : NEWS_KIND_LABEL[kind];
  const count = Number(line?.count || 0);
  return label && Number.isFinite(count) && count > 0 ? `${label} ${count}` : '';
}

/** AI 명예회원 몫 이름표 — 0이면 빈 값. 계정 정보는 서버가 내려주지 않는다(#1159의 구분 숫자만 쓴다). */
export function newsAiLabel(line) {
  const count = Number(line?.aiCount || 0);
  return Number.isFinite(count) && count > 0 ? t('news.aiCount', { count }) : '';
}

/** 대상 이름표 — 내 기록(트리 목록)에서 트리·순간을 찾아 붙인다. 못 찾으면 빈 값(빈 칸으로 남지 않게). */
export function newsTargetLabel(line, trees = []) {
  const list = Array.isArray(trees) ? trees : [];
  const tree = list.find(item => item && item.id === line?.treeId);
  if (!tree) return '';
  const treeName = String(tree.title || tree.subject || '').trim() || t('news.myTree');
  if (!line?.momentId) return treeName;
  const moment = (Array.isArray(tree.moments) ? tree.moments : []).find(item => item && item.id === line.momentId);
  const momentName = String(moment?.title || moment?.note || '').trim();
  return momentName ? `${treeName} · ${momentName}` : treeName;
}

/** 날짜 줄 — 서버의 한국 날짜('YYYY-MM-DD')를 '11월 22일'로. 올해 기록이 아니면 연도를 앞에 붙인다. */
export function newsDayLabel(day, currentYear = new Date().getFullYear()) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
  if (!match) return '';
  const year = Number(match[1]);
  const month = Number(match[2]);
  const date = Number(match[3]);
  if (month < 1 || month > 12 || date < 1 || date > 31) return '';
  const lang = getLang();
  if (lang !== 'ko') {
    const label = new Date(year, month - 1, date).toLocaleDateString(intlLocale(lang), { month: 'short', day: 'numeric' });
    if (year === currentYear) return label;
    if (lang === 'ja') return `${year}年${label}`;
    if (lang === 'ko') return `${year}년 ${label}`;
    return new Date(year, month - 1, date).toLocaleDateString(intlLocale(lang), { year: 'numeric', month: 'short', day: 'numeric' });
  }
  const label = `${month}월 ${date}일`;
  return year === currentYear ? label : `${year}년 ${label}`;
}

/** #1495 소개 줄 문구(대표 확인) — 트리 이름은 따옴표로 감싼다. */
export function discoverLineText(name) {
  return t('news.discoverLine', { name: String(name || '').trim() || t('news.myTree') });
}

/** #2554: 오늘 다시 꺼낼 순간이 있으면 내 소식 한 줄 재료. 서버 소식 없이 화면 기록만으로 만든다. */
export function memoryNewsLine(trees, {now = new Date()} = {}) {
  const candidate = memoryDayMoment(trees, {now});
  return candidate ? {...candidate, day: localDateOnly(now)} : null;
}

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[ch]));

/** 목록 HTML — 서버 순서(최신순)를 그대로 그린다. 댓글 줄에는 가장 최근 본문을 함께 쓴다(잘리지 않게 어기고). */
export function renderMyNews(lines, { trees = [], local = [], memoryNow = null } = {}) {
  const treeList = Array.isArray(trees) ? trees : [];
  const serverRows = (Array.isArray(lines) ? lines : [])
    .map(line => ({ line, label: newsLineLabel(line) }))
    .filter(row => row.label);
  // #1495: 화면 쪽 소개 줄 — 트리가 남아 있을 때만, 서버 줄과 함께 날짜 최신순(같은 날은 소개 줄이 앞)으로 그린다.
  const localRows = (Array.isArray(local) ? local : [])
    .map(item => ({ item, tree: treeList.find(tree => tree && tree.id === item?.treeId) }))
    .filter(row => row.tree)
    .map(row => ({ line: { day: row.item.day }, local: row.item, tree: row.tree }));
  const memoryCandidate = memoryNow ? memoryNewsLine(treeList, {now: memoryNow}) : null;
  const memoryTree = memoryCandidate ? treeList.find(tree => tree && tree.id === memoryCandidate.treeId) : null;
  const memoryRows = memoryCandidate && memoryTree ? [{line: {day: memoryCandidate.day}, memory: memoryCandidate, tree: memoryTree}] : [];
  const rows = [...localRows, ...memoryRows, ...serverRows].map((row, index) => ({ ...row, index }))
    .sort((a, b) => String(b.line?.day || '').localeCompare(String(a.line?.day || '')) || a.index - b.index);
  if (!rows.length) return `<p class="panel-note my-news-empty">${esc(t('news.empty'))}</p>`;
  let lastDay = '';
  const items = rows.map(({ line, label, local: item, memory, tree }) => {
    const day = String(line?.day || '');
    const dayRow = day && day !== lastDay ? `<li class="my-news-day">${esc(newsDayLabel(day))}</li>` : '';
    if (day) lastDay = day;
    if (memory) {
      const text = t(memory.kind === 'month' ? 'news.memoryDayMonth' : 'news.memoryDayYear');
      const target = newsTargetLabel({treeId: memory.treeId, momentId: memory.id}, trees);
      return `${dayRow}<li class="my-news-line my-news-memory" role="listitem" data-news-tree="${esc(memory.treeId)}" data-news-moment="${esc(memory.id)}" tabindex="0"><span class="my-news-text">${esc(text)}</span>${target ? `<span class="my-news-target">${esc(target)}</span>` : ''}</li>`;
    }
    if (item) {
      const name = String(tree.title || tree.subject || '').trim() || t('news.myTree');
      const action = item.done
        ? `<span class="my-news-done">${esc(t('news.discoverDone'))}</span>`
        : `<button type="button" class="my-news-action" data-discover-tree="${esc(item.treeId)}">${esc(t('news.introduce'))}</button>`;
      return `${dayRow}<li class="my-news-line my-news-discover" role="listitem" data-discover-line="${esc(item.treeId)}"><span class="my-news-text">${esc(discoverLineText(name))}</span>${action}</li>`;
    }
    const target = newsTargetLabel(line, trees) || (line?.kind === 'reply' ? t('news.myComment') : '');
    const ai = newsAiLabel(line);
    const handles = (Array.isArray(line.actorHandles) ? line.actorHandles : []).map(personHandle).filter(Boolean);
    const shown = handles.slice(0, 2);
    const others = Number.isSafeInteger(line.otherActorCount) && line.otherActorCount > 0 ? line.otherActorCount : 0;
    const remaining = others + handles.length - shown.length;
    const actors = shown.map(handle => '@' + handle).join(', ');
    const actorText = actors ? actors + (remaining ? t('news.andOthers', { count: remaining }) : '') : remaining ? t('news.departedActors', { count: remaining }) : '';
    const actorRow = actorText ? `<span class="my-news-actors">${esc(actorText)}</span>` : '';
    // #2351 3단계: 제재 줄은 서버 재료(sanction)로 사전 문구를 만든다(시작·기간 끝·풀림·이의 결과). 재료가 없는 옛 줄은 lastBody.
    const lastText = line?.kind === 'sanction' ? sanctionNewsText(line) : String(line?.lastBody || '');
    const last = (line?.kind === 'comment' || line?.kind === 'reply' || line?.kind === 'sanction') && lastText ? `<span class="my-news-last">${esc(lastText)}</span>` : '';
    const targetRow = target ? `<span class="my-news-target">${esc(target)}</span>` : '';
    // #1443: 남의 트리에서 받은 답글 줄에만 서버가 그 트리 주인의 공개 아이디를 준다 — 개인 페이지 연결.
    const owner = line?.kind === 'reply' ? personHandle(line?.owner?.handle) : '';
    const ownerRow = owner ? `<a class="my-news-owner" href="${esc(personHash(owner))}" data-news-owner="${esc(owner)}">${esc(t('news.ownerTree', { handle: owner }))}</a>` : '';
    // #2840: 팔로우 줄 — 공개 아이디만 보여 주고, 줄이나 아이디를 누르면 그 사람의 사람 페이지(#u/<아이디>)로 간다.
    const follow = line?.kind === 'follow';
    const followHandle = follow ? (shown[0] || '') : '';
    const followActorRow = followHandle
      ? `<a class="my-news-owner my-news-follow-handle" href="${esc(personHash(followHandle))}" data-news-owner="${esc(followHandle)}">@${esc(followHandle)}</a>` +
        (remaining ? `<span class="my-news-actors">${esc(t('news.andOthers', { count: remaining }))}</span>` : '')
      : (follow ? actorRow : '');
    const actorHtml = follow ? followActorRow : actorRow;
    const aiRow = ai ? `<span class="my-news-ai" aria-label="${esc(t('news.aiShareAria', { ai }))}">${esc(ai)}</span>` : '';
    const source = targetRow || ownerRow || aiRow ? `<div class="my-news-source"><div class="my-news-source-label">${targetRow}${ownerRow}</div>${aiRow}</div>` : '';
    const appealStateText = sanctionAppealStateText(line?.sanction);
    const appeal = sanctionLineCanAppeal(line) ? `<button type="button" class="my-news-action" data-news-appeal>${esc(t('sanction.news.appealButton'))}</button>` : (appealStateText ? `<span class="my-news-appeal-state" role="status">${esc(appealStateText)}</span>` : '');
    const targetAttrs = line?.treeId
      ? ' data-news-tree="' + esc(line.treeId) + '"' +
        (line.momentId ? ' data-news-moment="' + esc(line.momentId) + '"' : '') +
        (line.kind === 'reply' && line.shareId ? ' data-news-share="' + esc(line.shareId) + '"' : '') +
        // #1929: 내 트리에 달린 댓글 줄은 그 공유 주소를 함께 가져 — 눌렀을 때 그 순간의 댓글을 읽고 지울 창을 연다.
        (line.kind === 'comment' && line.shareId ? ' data-news-comments="' + esc(line.shareId) + '"' : '') +
        ' tabindex="0"'
      : '';
    const followAttrs = follow && followHandle ? ` data-news-follow="${esc(followHandle)}" data-news-owner="${esc(followHandle)}"` : '';
    return `${dayRow}<li class="my-news-line${follow ? ' my-news-follow' : ''}" role="listitem"${targetAttrs}${followAttrs}><div class="my-news-summary"><span class="my-news-label">${esc(label)}</span>${actorHtml}</div>${last}${source}${appeal}</li>`;
  }).join('');
  return `<ul class="my-news-rows" aria-label="${esc(t('news.listAria'))}">${items}</ul>`;
}

export const MY_NEWS_PANEL_ID = 'my-news-panel';
// #1940 22번: 못 불러왔다는 말만 하지 않고 '다시 시도'를 함께 준다(글·단추는 상태 부품). 가짜 DOM과 화면 읽기 도구는 이 글을 읽는다.
export const MY_NEWS_NOT_READY_TEXT = '내 소식을 불러오지 못했어요. ' + STATE_TEXT.failedDetail;

/** 셸 배선. fetchNews·fetchCount는 시험에서 갈아 낀다(운영값은 shell.mjs가 community-api의 두 경로를 넘긴다). */
export function mountMyNews({ $ = null, showPanel = null, fetchNews, fetchCount, getTrees = () => [], onCount = () => {}, getLocalLines = () => [], localUnread = () => 0, onLocalSeen = () => {}, onDiscover = null, onOpenLine = null, onOpenOwner = null, onAppeal = null, now = () => new Date(), document: doc = globalThis.document } = {}) {
  const readNews = typeof fetchNews === 'function' ? fetchNews : async () => null;
  const readCount = typeof fetchCount === 'function' ? fetchCount : async () => null;
  const $id = id => (typeof $ === 'function' ? $(id) : doc?.getElementById?.(id)) || null;
  let lastCount = null;
  const paint = value => { lastCount = value; onCount(value); };
  // 점용 숫자 — 실패하면(null) 점을 바꾸지 않는다(알 수 없다고 0으로 두지 않는다). Number(null)은 0이라
  // 그대로 세면 실패를 '읽음 0'으로 잘못 그린다.
  // community-api의 실제 응답({ok, unreadCount})도 같은 길로 받는다 — 숫자만 받으면 운영 길에서 점이 못 그려진다.
  async function refreshCount() {
    let value = null;
    try { value = await readCount(); } catch { value = null; }
    const raw = value !== null && typeof value === 'object' ? value.unreadCount : value;
    const n = raw === null || raw === undefined ? NaN : Number(raw);
    // #1495: 읽지 않은 소개 줄을 더한다. 서버 수를 몰라도 소개 줄이 있으면 그 수로 점을 그린다.
    let extra = 0;
    try { extra = Math.max(0, Number(localUnread()) || 0); } catch { extra = 0; }
    const known = Number.isFinite(n) && n >= 0;
    if (!known && !extra) return null;
    const total = (known ? n : 0) + extra;
    paint(total);
    return total;
  }
  // #1495: [소개하기] — 누르는 동안 막고, 성공하면 그 줄을 다시 누를 수 없는 표시로 바꾼다.
  async function handleDiscover(button) {
    const treeId = button?.dataset?.discoverTree;
    if (!treeId || typeof onDiscover !== 'function' || button.disabled) return;
    button.disabled = true;
    let answer = null;
    try { answer = await onDiscover(treeId); } catch { answer = null; }
    const error = $id('my-news-error');
    if (answer && answer.ok) { render(); return; }
    button.disabled = false;
    if (error) { error.textContent = answer?.message || t('news.discoverSaveFailed'); error.hidden = false; }
  }
  let lastLines = [];
  // #2711: 서재 책 아래 새 반응을 누르면 그 트리 줄만 거른다(서버 읽음 표시는 목록을 여는 기존 길 그대로 전역).
  let filterTreeId = '';
  function filteredLines(lines, local) {
    if (!filterTreeId) return { lines, local };
    return {
      lines: (lines || []).filter(line => line?.treeId === filterTreeId),
      local: (local || []).filter(item => item?.treeId === filterTreeId)
    };
  }
  function filteredMemoryNow() {
    if (!filterTreeId) return now();
    try { return memoryNewsLine(getTrees() || [], { now: now() })?.treeId === filterTreeId ? now() : null; } catch { return null; }
  }
  function paintFilter() {
    const el = $id('my-news-filter');
    if (!el) return;
    el.hidden = !filterTreeId;
    if (!filterTreeId) return;
    const text = $id('my-news-filter-text');
    if (text) {
      const tree = (getTrees() || []).find(item => item?.id === filterTreeId);
      const name = String(tree?.title || tree?.subject || '').trim() || t('news.myTree');
      text.textContent = t('news.filterTree', { name });
    }
  }
  function render() {
    const list = $id('my-news-list');
    let local = [];
    try { local = getLocalLines() || []; } catch { local = []; }
    const shown = filteredLines(lastLines, local);
    if (list) list.innerHTML = renderMyNews(shown.lines, { trees: getTrees() || [], local: shown.local, memoryNow: filteredMemoryNow() });
    paintFilter();
  }
  const filterClearEl = $id('my-news-filter-clear');
  if (filterClearEl && typeof filterClearEl.addEventListener === 'function') {
    filterClearEl.addEventListener('click', () => { filterTreeId = ''; render(); });
  }
  const listEl = $id('my-news-list');
  if (listEl && typeof listEl.addEventListener === 'function') {
    listEl.addEventListener('click', event => {
      const appeal = event.target?.closest?.('[data-news-appeal]');
      if (appeal) {
        if (typeof onAppeal === 'function') onAppeal();
        return;
      }
      const owner = event.target?.closest?.('[data-news-owner]');
      if (owner) {
        if (typeof onOpenOwner === 'function') { event.preventDefault(); onOpenOwner(owner.dataset.newsOwner); }
        return;
      }
      const button = event.target?.closest?.('[data-discover-tree]');
      if (button) void handleDiscover(button);
      const target = event.target?.closest?.('[data-news-tree]');
      if (target && typeof onOpenLine === 'function') {
       const args={treeId:target.dataset.newsTree,momentId:target.dataset.newsMoment||''};
       if(target.dataset.newsShare)args.shareId=target.dataset.newsShare;
       if(target.dataset.newsComments)args.commentsShareId=target.dataset.newsComments;
       onOpenLine(args);
      }
    });
    listEl.addEventListener('keydown', event => {
      if (event.key !== 'Enter' && event.key !== ' ') return;
      if (event.target?.closest?.('[data-news-owner]')) return;
      const target = event.target?.closest?.('[data-news-tree]');
      if (!target || typeof onOpenLine !== 'function') return;
      event.preventDefault();
      const args={treeId:target.dataset.newsTree,momentId:target.dataset.newsMoment||''};
      if(target.dataset.newsShare)args.shareId=target.dataset.newsShare;
      if(target.dataset.newsComments)args.commentsShareId=target.dataset.newsComments;
      onOpenLine(args);
    });
  }
  // 목록 창 — 성공하면(읽음 표시가 서버에 남았으므로) 점을 바로 지운다. 실패하면 점을 그대로 두고
  // 창 안에 안내 한 줄을 남긴다. 두 길 모두 창은 같은 틀로 열린다(접근성 이름은 창 머리글이 맡는다).
  // 목록을 받아 그린다. 창을 여는 일(showPanel)과 떼어 두어, 실패 안내의 '다시 시도'가 창은 그대로 두고 다시 받을 수 있게 한다(#1940 22번).
  async function load() {
    const list = $id('my-news-list');
    const error = $id('my-news-error');
    if (error) { error.hidden = true; error.textContent = ''; }
    if (list) list.innerHTML = `<p class="panel-note my-news-loading">${esc(t('news.loading'))}</p>`;
    let lines = null;
    try {
      const answer = await readNews();
      lines = answer && answer.ok !== false && Array.isArray(answer.lines) ? answer.lines : null;
    } catch { lines = null; }
    let local = [];
    try { local = getLocalLines() || []; } catch { local = []; }
    if (list) {
      lastLines = lines || [];
      if (lines === null) {
        // 서버 소식을 못 받아도 소개 줄은 보인다(소개 줄이 없으면 지금처럼 비운다).
        const shownLocal = filteredLines([], local).local;
        const failureHtml = renderMyNews([], { trees: getTrees() || [], local: shownLocal, memoryNow: filteredMemoryNow() });
        list.innerHTML = failureHtml.includes('my-news-empty') ? '' : failureHtml;
        if (error) {
          error.textContent = getLang() !== 'ko' ? t('news.notReady') : MY_NEWS_NOT_READY_TEXT;
          error.hidden = false;
          // 화면에서는 글 한 줄이 아니라 무엇이 안 됐는지와 '다시 시도'를 함께 보인다(가짜 DOM에는 replaceChildren가 없어 위의 글만 남는다).
          if (typeof error.replaceChildren === 'function') {
            if (getLang() !== 'ko') {
              paintStateNotice(error, { kind: 'failed', title: t('news.notReadyTitle'), detail: t('news.failedDetail'), actions: [{ label: t('news.retry'), primary: true, onClick: () => { void load(); } }] });
            } else {
              const message = failedText('내 소식');
              paintStateNotice(error, { kind: 'failed', title: message.title, detail: message.detail, actions: [{ label: STATE_TEXT.retry, primary: true, onClick: () => { void load(); } }] });
            }
          }
        }
      } else {
        const shown = filteredLines(lines, local);
        list.innerHTML = renderMyNews(shown.lines, { trees: getTrees() || [], local: shown.local, memoryNow: filteredMemoryNow() });
        paint(0);
      }
      paintFilter();
    }
    try { onLocalSeen(); } catch { /* 표시만 못 바꾼다 */ }
    return lines;
  }
  async function open(options = {}) {
    filterTreeId = typeof options?.treeId === 'string' ? options.treeId : '';
    const lines = await load();
    if (typeof showPanel === 'function') showPanel(MY_NEWS_PANEL_ID);
    else { const panel = $id(MY_NEWS_PANEL_ID); if (panel) openDialog(panel); }
    return lines;
  }
  try { onLangChange(() => render()); } catch {}
  return { open, refreshCount, render, lastCount: () => lastCount };
}
