// #2566: 쉬운 추가 검색칸 — 주소 칸 아래에 낱말 검색과 후보 카드를 얹는다.
// 후보를 누르면 주소 칸에 그 영상 주소가 들어가고 미리보기→담기 흐름으로 그대로 이어진다(setQuickValue 경유).
import { t } from '../i18n/index.mjs';
import { formatVideoDuration, searchYoutubeVideos } from '../youtube-search.mjs';

export function createYoutubeSearch(deps = {}) {
  const doc = deps.document || globalThis.document;
  const fetchImpl = deps.fetchImpl || ((...args) => globalThis.fetch(...args));
  let root = null;
  let input = null;
  let status = null;
  let results = null;
  let button = null;
  let token = 0;

  function setStatus(text) {
    if (!status) return;
    status.textContent = text || '';
    status.hidden = !text;
  }

  function clearResults() {
    if (results) { results.replaceChildren(); results.hidden = true; }
  }

  function cardFor(item) {
    const li = doc.createElement('li');
    const card = doc.createElement('button');
    card.type = 'button';
    card.className = 'quick-search-card';
    card.dataset.videoId = item.videoId;
    if (item.thumbnailUrl) {
      const thumb = doc.createElement('img');
      thumb.className = 'quick-search-thumb';
      thumb.alt = '';
      thumb.loading = 'lazy';
      thumb.referrerPolicy = 'no-referrer';
      thumb.src = item.thumbnailUrl;
      thumb.addEventListener('error', () => { thumb.remove(); }, { once: true });
      card.append(thumb);
    }
    const meta = doc.createElement('span');
    meta.className = 'quick-search-meta';
    const title = doc.createElement('span');
    title.className = 'quick-search-title';
    title.textContent = item.title || item.url;
    const sub = doc.createElement('span');
    sub.className = 'quick-search-sub';
    const duration = formatVideoDuration(item.durationSeconds);
    sub.textContent = [item.channelTitle, duration].filter(Boolean).join(' · ');
    meta.append(title, sub);
    card.append(meta);
    card.addEventListener('click', () => { deps.onPick?.(item.url); });
    li.append(card);
    return li;
  }

  async function run() {
    const query = String(input?.value ?? '').trim();
    if (!query) { setStatus(t('youtubeSearch.queryNeeded')); return; }
    if (deps.ensureWritable && !deps.ensureWritable()) return;
    const my = ++token;
    setStatus(t('youtubeSearch.searching'));
    clearResults();
    if (button) button.disabled = true;
    let answer;
    try {
      answer = await searchYoutubeVideos(query, { fetchImpl });
    } finally {
      if (my === token && button) button.disabled = false;
    }
    if (my !== token) return;
    if (!answer.ok) {
      setStatus(answer.reason === 'limit'
        ? t('youtubeSearch.limit')
        : answer.reason === 'login'
          ? t('youtubeSearch.login')
          : t('youtubeSearch.unavailable'));
      return;
    }
    if (!answer.items.length) {
      setStatus(t('youtubeSearch.empty'));
      return;
    }
    setStatus('');
    results.replaceChildren();
    for (const item of answer.items) results.append(cardFor(item));
    results.hidden = false;
  }

  function mount(host) {
    if (root || !host) return root;
    root = doc.createElement('div');
    root.className = 'quick-search';
    root.id = 'quick-search';

    const label = doc.createElement('label');
    label.className = 'quick-search-label';
    label.htmlFor = 'quick-search-input';
    label.textContent = t('youtubeSearch.label');

    const row = doc.createElement('div');
    row.className = 'quick-search-row';
    input = doc.createElement('input');
    input.id = 'quick-search-input';
    input.type = 'search';
    input.maxLength = 200;
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.placeholder = t('youtubeSearch.placeholder');
    button = doc.createElement('button');
    button.type = 'button';
    button.id = 'quick-search-button';
    button.className = 'quick-search-button';
    button.textContent = t('youtubeSearch.button');
    button.addEventListener('click', () => { void run(); });
    input.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); void run(); }
    });
    row.append(input, button);

    status = doc.createElement('p');
    status.id = 'quick-search-status';
    status.className = 'quick-search-status';
    status.setAttribute?.('role', 'status');
    status.hidden = true;

    results = doc.createElement('ul');
    results.id = 'quick-search-results';
    results.className = 'quick-search-results';
    results.hidden = true;

    root.append(label, row, status, results);
    const anchor = host.querySelector?.('.quick-input-row');
    if (anchor && typeof anchor.after === 'function') anchor.after(root);
    else if (typeof host.prepend === 'function') host.prepend(root);
    else host.append?.(root);
    return root;
  }

  function reset() {
    token += 1;
    if (input) input.value = '';
    if (button) button.disabled = false;
    setStatus('');
    clearResults();
  }

  return { mount, run, reset, get root() { return root; } };
}
