// #2566+#2626 1: 찾아서 추가 검색칸 — 낱말 검색과 후보 카드.
// 후보를 누르면 주소 칸에 그 영상 주소가 들어가고 미리보기→담기 흐름으로 그대로 이어진다(setQuickValue 경유).
import { t } from '../i18n/index.mjs';
import { formatVideoDuration, searchYoutubeVideos } from '../youtube-search.mjs';
import { fetchAiAssistStatus, findVideosBySpeech, findResultSubText } from '../ai-assist.mjs';

export function createYoutubeSearch(deps = {}) {
  const doc = deps.document || globalThis.document;
  const fetchImpl = deps.fetchImpl || ((...args) => globalThis.fetch(...args));
  let root = null;
  let input = null;
  let status = null;
  let results = null;
  let button = null;
  let token = 0;
  // #2502: 말로 찾기 칸 — 스위치가 켜졌을 때만 보인다(상태 확인 뒤 연다).
  let findSection = null;
  let findHint = null;
  let findInput = null;
  let findButton = null;
  let findStatusEl = null;
  let findRetry = null;
  let findPasteGuide = null;
  let findResults = null;
  let findToken = 0;

  function setFindStatus(text) {
    if (!findStatusEl) return;
    findStatusEl.textContent = text || '';
    findStatusEl.hidden = !text;
  }

  // #2923: 실패했을 때만 '다시 해 보기'와 그 아래 주소 붙여 넣기 안내를 보인다.
  // #2936: 모호한 요청에는 '다시 해 보기'만 보이고 주소 붙여 넣기 안내는 숨긴다.
  function setFindRetry(show, { paste = show } = {}) {
    if (findRetry) findRetry.hidden = !show;
    if (findPasteGuide) findPasteGuide.hidden = !paste;
  }
  function findClarifyText(answer) {
    const base = t('assist.find.clarify');
    const example = typeof answer?.example === 'string' ? answer.example.trim() : '';
    return example ? `${base} ${t('assist.find.clarifyExample', { example })}` : base;
  }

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
    card.addEventListener('click', () => { deps.onPick?.(item.url, item); });
    li.append(card);
    return li;
  }

  function findCardFor(item) {
    const li = doc.createElement('li');
    const card = doc.createElement('div');
    card.className = 'quick-search-card quick-find-card';
    card.dataset.videoId = item.videoId;
    if (item.thumbnail) {
      const thumb = doc.createElement('img');
      thumb.className = 'quick-search-thumb';
      thumb.alt = '';
      thumb.loading = 'lazy';
      thumb.referrerPolicy = 'no-referrer';
      thumb.src = item.thumbnail;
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
    // #2957: [무대·직캠·쇼츠·클립] · 길이 · 채널 — 도우미 판 카드와 같은 이름표를 쓴다.
    sub.textContent = findResultSubText(item, t);
    meta.append(title, sub);
    if (item.why) {
      const why = doc.createElement('span');
      why.className = 'quick-find-why';
      why.textContent = item.why;
      meta.append(why);
    }
    const pick = doc.createElement('button');
    pick.type = 'button';
    pick.className = 'quick-search-button quick-find-pick';
    pick.textContent = t('assist.find.pick');
    pick.addEventListener('click', () => { deps.onPick?.(item.url, item); });
    card.append(meta, pick);
    li.append(card);
    return li;
  }

  async function runFind() {
    const query = String(findInput?.value ?? '').trim();
    const findCtx = deps.findContext?.() || {};
    if (!query && !findCtx.tree_id) { setFindStatus(t('assistFind.queryNeeded')); return; }
    if (deps.ensureWritable && !deps.ensureWritable()) { setFindStatus(t('assist.find.unavailable')); return; }
    const my = ++findToken;
    setFindStatus(t('assist.find.searching'));
    setFindRetry(false);
    if (findResults) { findResults.replaceChildren(); findResults.hidden = true; }
    if (findButton) findButton.disabled = true;
    const pageLang = String(doc.documentElement?.lang || '').toLowerCase().split('-')[0];
    const locale = pageLang === 'en' || pageLang === 'ja' ? pageLang : 'ko';
    let answer;
    try {
      answer = await findVideosBySpeech({ query, locale, tree_id: findCtx.tree_id }, { fetchImpl, onSlow: () => { if (my === findToken) setFindStatus(t('assist.find.stillSearching')); } });
    } finally {
      if (my === findToken && findButton) findButton.disabled = false;
    }
    if (my !== findToken) return;
    if (!answer.ok) {
      const retryable = answer.reason === 'unavailable' || answer.reason === 'timeout';
      setFindStatus(answer.reason === 'login'
        ? t('assist.find.login')
        : answer.reason === 'limit'
          ? t('assist.notice.limited')
          : answer.reason === 'timeout'
            ? t('assist.notice.timeout')
            : answer.reason === 'invalid'
              ? t('assist.find.invalid')
              : t('assist.find.failed'));
      setFindRetry(retryable);
      return;
    }
    if (answer.clarify) {
      setFindStatus(findClarifyText(answer));
      setFindRetry(true, { paste: false });
      return;
    }
    if (!answer.items.length) { setFindStatus(t('assist.find.empty')); setFindRetry(false); return; }
    setFindStatus(answer.partial ? t('assist.find.partial') : '');
    setFindRetry(false);
    findResults.replaceChildren();
    for (const item of answer.items) findResults.append(findCardFor(item));
    findResults.hidden = false;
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

    // #2502: 말로 찾기 칸 — 낱말 검색과 헷갈리지 않게 한 줄 안내와 함께, 스위치가 켜졌을 때만 연다.
    findHint = doc.createElement('p');
    findHint.className = 'quick-find-hint';
    findHint.textContent = t('assistFind.hint');
    findHint.hidden = true;

    const findLabel = doc.createElement('label');
    findLabel.className = 'quick-search-label';
    findLabel.htmlFor = 'quick-find-input';
    findLabel.textContent = t('assistFind.label');

    const findRow = doc.createElement('div');
    findRow.className = 'quick-search-row';
    findInput = doc.createElement('input');
    findInput.id = 'quick-find-input';
    findInput.type = 'text';
    findInput.maxLength = 300;
    findInput.autocomplete = 'off';
    findInput.spellcheck = false;
    findInput.enterKeyHint = 'search';
    findInput.placeholder = t('assistFind.placeholder');
    findButton = doc.createElement('button');
    findButton.type = 'button';
    findButton.id = 'quick-find-button';
    findButton.className = 'quick-search-button';
    findButton.textContent = t('assistFind.label');
    findButton.addEventListener('click', () => { void runFind(); });
    findInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') { event.preventDefault(); void runFind(); }
    });
    findRow.append(findInput, findButton);

    findStatusEl = doc.createElement('p');
    findStatusEl.id = 'quick-find-status';
    findStatusEl.className = 'quick-search-status';
    findStatusEl.setAttribute?.('role', 'status');
    findStatusEl.hidden = true;

    // #2923: 실패하면 '다시 해 보기'(입력 그대로 다시 보냄), 그 아래 주소 붙여 넣기 안내.
    findRetry = doc.createElement('button');
    findRetry.type = 'button';
    findRetry.id = 'quick-find-retry';
    findRetry.className = 'quick-search-button quick-find-retry';
    findRetry.textContent = t('assist.find.retry');
    findRetry.hidden = true;
    findRetry.addEventListener('click', () => { void runFind(); });

    findPasteGuide = doc.createElement('p');
    findPasteGuide.id = 'quick-find-paste-guide';
    findPasteGuide.className = 'quick-find-paste-guide';
    findPasteGuide.textContent = t('assist.find.pasteGuide');
    findPasteGuide.hidden = true;

    findResults = doc.createElement('ul');
    findResults.id = 'quick-find-results';
    findResults.className = 'quick-search-results';
    findResults.hidden = true;

    findSection = doc.createElement('div');
    findSection.className = 'quick-find';
    findSection.id = 'quick-find';
    findSection.hidden = true;
    findSection.append(findHint, findLabel, findRow, findStatusEl, findRetry, findPasteGuide, findResults);

    root.append(label, row, status, results, findSection);
    const anchor = host.querySelector?.('.quick-input-row');
    if (anchor && typeof anchor.after === 'function') anchor.after(root);
    else if (typeof host.prepend === 'function') host.prepend(root);
    else host.append?.(root);
    // #2502: 상태 확인은 검색칸이 처음 보일 때 한 번만 한다(닫힌 창·손님 화면으로는 창구를 부르지 않는다).
    if (typeof IntersectionObserver === 'function') {
      const watcher = new IntersectionObserver((entries) => {
        if (entries.some((entry) => entry.isIntersecting)) { checkFindStatus(); watcher.disconnect(); }
      }, { threshold: 0 });
      watcher.observe(root);
    } else checkFindStatus();
    return root;
  }

  // #2502: 스위치 확인은 쉬운 추가를 처음 연 뒤에 한 번만 한다(닫힌 채로는 창구를 부르지 않는다).
  let findStatusChecked = false;
  function checkFindStatus() {
    if (findStatusChecked || !findSection) return;
    // 손님·예시 화면에서는 서버를 부르지 않는다(낱말 검색과 같은 규칙).
    if (deps.findStatusReady && !deps.findStatusReady()) return;
    findStatusChecked = true;
    void fetchAiAssistStatus(fetchImpl).then((state) => {
      if (state.findEnabled) { findSection.hidden = false; findHint.hidden = false; }
    }).catch(() => { /* 꺼진 채로 둔다 */ });
  }

  function collapseResults() {
    if (results) results.hidden = true;
    if (findResults) findResults.hidden = true;
  }
  function expandResults() {
    if (results) results.hidden = results.children.length === 0;
    if (findResults) findResults.hidden = findResults.children.length === 0;
  }

  function reset() {
    checkFindStatus();
    token += 1;
    findToken += 1;
    if (input) input.value = '';
    if (button) button.disabled = false;
    setStatus('');
    clearResults();
    if (findInput) findInput.value = '';
    if (findButton) findButton.disabled = false;
    setFindStatus('');
    setFindRetry(false);
    if (findResults) { findResults.replaceChildren(); findResults.hidden = true; }
  }

  return { mount, run, reset, collapseResults, expandResults, get root() { return root; } };
}
