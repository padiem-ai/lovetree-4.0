const KIND_LABEL = { service: '서비스', maintenance: '점검', terms: '약관', account: '계정', feature: '기능', guide: '안내' };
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
    for (const item of items) {
      const article = document.createElement('article');
      article.className = 'notice-item';
      const head = document.createElement('button');
      head.type = 'button';
      head.className = 'notice-item-head';
      head.setAttribute('aria-expanded', 'false');
      const tag = document.createElement('span');
      tag.className = 'notice-tag';
      tag.textContent = KIND_LABEL[item.kind] || item.kind;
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
        dot.setAttribute('aria-label', '안 읽음');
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
        link.textContent = item.link.label || '자세히 보기';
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
        renderList();
      }
      const activeResponse = await fetch('/api/notices/active?channel=banner', { credentials: 'same-origin' });
      if (activeResponse.ok) {
        const data = await activeResponse.json();
        showBanner(chooseBanner(Array.isArray(data.items) ? data.items : []));
      }
    } catch {}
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
    addEventListener('focus', () => { void load(); });
    void load();
  } };
}
