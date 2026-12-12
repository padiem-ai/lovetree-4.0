import { STATE_TEXT, emptyText, failedText, paintStateNotice } from './state-notice.mjs';
import { t, getLang, onLangChange } from './i18n/index.mjs';

const KIND_LABEL = { service: '서비스', maintenance: '점검', terms: '약관', account: '계정', feature: '기능', guide: '안내' };
const KIND_KEYS = { service: 'news.kindService', maintenance: 'news.kindMaintenance', terms: 'news.kindTerms', account: 'news.kindAccount', feature: 'news.kindFeature', guide: 'news.kindGuide' };
const kindLabel = (kind) => (KIND_KEYS[kind] ? t(KIND_KEYS[kind]) : KIND_LABEL[kind] || kind);
const PRIORITY_RANK = { critical: 0, important: 1, info: 2 };

function readIds(key) {
  try { const value = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(value) ? value.map(String) : []; }
  catch { return []; }
}

function writeIds(key, ids) {
  try { localStorage.setItem(key, JSON.stringify([...new Set(ids)])); } catch {}
}

export function createNotices(ctx) {
  let items = [];
  // #1940 31번: 목록이 비었을 때와 아직 못 받았을 때·못 받았을 때를 가른다(비었다고 말하면 못 받은 것을 숨긴다).
  let loadState = 'loading';
  const banner = document.getElementById('notice-banner');
  const bannerText = document.getElementById('notice-banner-text');
  const bannerLink = document.getElementById('notice-banner-link');
  const bannerClose = document.getElementById('notice-banner-close');
  const panel = document.getElementById('notices-panel');
  const list = document.getElementById('notices-list');
  const entry = document.getElementById('notices-link');
  let currentBannerId = null;

  const owned = () => Boolean(ctx.member?.snapshot?.().owned);
  const seenIds = () => readIds('lt41.notices.seen');
  const dismissedIds = () => readIds('lt41.notices.dismissed');

  function isSeen(item) { return owned() ? item.seen : seenIds().includes(item.id); }

  async function record(kind, id) {
    if (!owned()) {
      if (kind === 'seen') writeIds('lt41.notices.seen', [...seenIds(), id]);
      if (kind === 'dismiss') writeIds('lt41.notices.dismissed', [...dismissedIds(), id]);
      return;
    }
    try { await fetch('/api/notices/' + encodeURIComponent(id) + '/' + kind, { method: 'POST', credentials: 'same-origin' }); }
    catch {}
  }

  function renderList() {
    if (!list) return;
    list.replaceChildren();
    if (!items.length) {
      if (loadState === 'failed') {
        if (getLang() === 'en') paintStateNotice(list, { kind: 'failed', title: t('news.noticesFailedTitle'), detail: t('news.failedDetail'), actions: [{ label: t('news.retry'), primary: true, onClick: () => { void load(); } }] });
        else paintStateNotice(list, { kind: 'failed', ...failedText('공지'), actions: [{ label: STATE_TEXT.retry, primary: true, onClick: () => { void load(); } }] });
      }
      else if (loadState === 'ok') {
        if (getLang() === 'en') paintStateNotice(list, { kind: 'empty', title: t('news.noticesEmptyTitle'), hint: t('news.noticesEmptyHint') });
        else paintStateNotice(list, { kind: 'empty', ...emptyText('공지', '새 공지가 올라오면 여기에 모여요.') });
      }
      else paintStateNotice(list, { kind: 'loading', title: getLang() === 'en' ? t('news.loadingTitle') : STATE_TEXT.loading });
      entry?.classList.remove('has-dot');
      return;
    }
    for (const item of items) {
      const article = document.createElement('article');
      article.className = 'notice-item';
      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'notice-item-head';
      head.setAttribute('aria-expanded', 'false');
      const tag = document.createElement('span');
      tag.className = 'notice-tag';
      tag.textContent = kindLabel(item.kind);
      const title = document.createElement('span');
      title.className = 'notice-item-title';
      title.textContent = item.title;
      const date = document.createElement('span');
      date.className = 'notice-item-date';
      date.textContent = String(item.publishedAt || '').slice(0, 10);
      head.append(tag, title, date);
      if (!isSeen(item)) {
        const dot = document.createElement('span');
        dot.className = 'notice-dot';
        dot.setAttribute('aria-label', t('news.unread'));
        head.append(dot);
      }
      const body = document.createElement('div');
      body.className = 'notice-body';
      body.hidden = true;
      body.textContent = item.body;
      if (item.link?.path) {
        const link = document.createElement('button');
        link.type = 'button';
        link.className = 'notice-item-link';
        link.textContent = item.link.label || t('news.seeMore');
        link.onclick = () => { void record('click', item.id); location.href = item.link.path; };
        body.append(link);
      }
      head.onclick = () => {
        const opening = body.hidden;
        body.hidden = !opening;
        head.setAttribute('aria-expanded', String(opening));
        if (opening && !isSeen(item)) {
          item.seen = true;
          void record('seen', item.id);
          head.querySelector('.notice-dot')?.remove();
          entry?.classList.toggle('has-dot', items.some((entryItem) => !isSeen(entryItem)));
        }
      };
      article.append(head, body);
      list.append(article);
    }
    entry?.classList.toggle('has-dot', items.some((item) => !isSeen(item)));
  }

  function showBanner(item) {
    if (!banner) return;
    if (!item) {
      banner.hidden = true;
      currentBannerId = null;
      return;
    }
    currentBannerId = item.id;
    banner.hidden = false;
    banner.setAttribute('role', item.priority === 'critical' ? 'alert' : 'status');
    bannerText.textContent = item.title;
    bannerLink.hidden = !item.link?.path;
    bannerLink.textContent = item.link?.label || '';
    bannerClose.hidden = item.dismissible === false;
  }

  function chooseBanner(active) {
    const localDismissed = dismissedIds();
    const candidates = active.filter((item) => !localDismissed.includes(item.id));
    candidates.sort((a, b) => (PRIORITY_RANK[a.priority] ?? 9) - (PRIORITY_RANK[b.priority] ?? 9) || String(b.publishedAt || '').localeCompare(String(a.publishedAt || '')));
    return candidates[0] || null;
  }

  async function load() {
    try {
      const response = await fetch('/api/notices', { credentials: 'same-origin' });
      if (response.ok) {
        const data = await response.json();
        items = Array.isArray(data.items) ? data.items : [];
        if (!owned()) for (const item of items) item.seen = seenIds().includes(item.id);
        loadState = 'ok';
        renderList();
      } else { loadState = 'failed'; renderList(); }
      const activeResponse = await fetch('/api/notices/active?channel=banner', { credentials: 'same-origin' });
      if (activeResponse.ok) {
        const data = await activeResponse.json();
        showBanner(chooseBanner(Array.isArray(data.items) ? data.items : []));
      }
    } catch { if (loadState !== 'ok') { loadState = 'failed'; renderList(); } }
  }

  function open() {
    if (typeof ctx.panel === 'function') ctx.panel('notices-panel');
    else panel?.showModal?.();
  }

  return { mount() {
    entry?.addEventListener('click', open);
    bannerLink?.addEventListener('click', () => {
      const item = items.find((entryItem) => entryItem.id === currentBannerId) || null;
      if (item?.link?.path) { void record('click', item.id); location.href = item.link.path; }
    });
    bannerClose?.addEventListener('click', () => {
      if (!currentBannerId) return;
      void record('dismiss', currentBannerId);
      showBanner(null);
      renderList();
    });
    try { onLangChange(() => renderList()); } catch {}
    addEventListener('focus', () => { void load(); });
    renderList();
    void load();
  } };
}
