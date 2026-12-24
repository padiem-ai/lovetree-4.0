'use strict';
// #3115 5.1 찾아서 담기: 담기 창에서 유튜브를 찾아 고르고, 장면 후보(다른 팬이 담은 장면·영상 챕터)로 구간을 넣는다.
// 서버 길(/api/youtube/search · /api/youtube/scene-candidates)만 부르고, 5.1 의 담기 흐름(주소 → 구간 → 느낌 → 한 줄 → 담을 트리)을 그대로 쓴다.
// 새 코드는 여기 한 파일에 두고, /v5/ 담기에는 싣지 않는다(/v51/index.html 에서만 부른다).
(() => {
  const byId = (id) => document.getElementById(id);
  const composer = byId('composer');
  const inputs = byId('inputs');
  const videoSource = composer && composer.querySelector('.videoSource');
  const address = byId('address');
  if (!composer || !inputs || !videoSource || !address) return;

  const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
  const YTIMG_HOST = /^(?:img\.youtube\.com|(?:[a-z0-9-]+\.)*ytimg\.com)$/i;
  const MAX_QUERY = 200;
  const MAX_ITEMS = 25;
  const MAX_FAN_SCENES = 5;
  const MAX_CHAPTERS = 30;
  const MAX_TITLE = 200;
  const MAX_CHANNEL = 120;
  const MAX_CHAPTER_TITLE = 120;

  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const textOf = (value, most) => (typeof value === 'string' ? Array.from(value.trim()).slice(0, most).join('') : '');
  const safeThumbnail = (value) => {
    const raw = typeof value === 'string' ? value.trim() : '';
    if (!raw || raw.length > 2048) return '';
    try {
      const url = new URL(raw);
      if (url.protocol !== 'https:' || url.username || url.password) return '';
      return YTIMG_HOST.test(url.hostname) ? url.href : '';
    } catch { return ''; }
  };
  const durationText = (seconds) => {
    if (!Number.isSafeInteger(seconds) || seconds < 0) return '';
    const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60;
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  };
  const timeText = (seconds) => {
    const total = Number.isSafeInteger(seconds) && seconds >= 0 ? seconds : 0;
    const h = Math.floor(total / 3600), m = Math.floor((total % 3600) / 60), s = total % 60;
    const ss = String(s).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  };
  const signedIn = () => typeof Store === 'object' && !!Store.nick;
  const myTrees = () => (typeof Store === 'object' && Array.isArray(Store.trees) ? Store.trees : []);
  const inMyTrees = (videoId) => myTrees().some((tree) => (tree?.moments || []).some((m) => m && (!m.kind || m.kind === 'youtube') && m.id === videoId));

  function cleanSearch(data) {
    const seen = new Set(), items = [];
    for (const raw of Array.isArray(data?.items) ? data.items : []) {
      const videoId = typeof raw?.videoId === 'string' ? raw.videoId.trim() : '';
      if (!VIDEO_ID.test(videoId) || seen.has(videoId)) continue;
      seen.add(videoId);
      const duration = Number(raw?.durationSeconds);
      items.push({
        videoId,
        title: textOf(raw?.title, MAX_TITLE) || videoId,
        channelTitle: textOf(raw?.channelTitle ?? raw?.channel, MAX_CHANNEL),
        thumbnailUrl: safeThumbnail(raw?.thumbnailUrl) || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        durationSeconds: Number.isSafeInteger(duration) && duration >= 0 ? duration : null,
        url: `https://www.youtube.com/watch?v=${videoId}`
      });
      if (items.length >= MAX_ITEMS) break;
    }
    return items;
  }

  function cleanScenes(data) {
    const fanScenes = (Array.isArray(data?.fanScenes) ? data.fanScenes : [])
      .filter((scene) => Number.isSafeInteger(scene?.startSeconds) && scene.startSeconds > 0 && Number.isSafeInteger(scene?.fanCount) && scene.fanCount > 0)
      .slice(0, MAX_FAN_SCENES)
      .map((scene) => ({ startSeconds: scene.startSeconds, fanCount: scene.fanCount }));
    const chapters = (Array.isArray(data?.chapters) ? data.chapters : [])
      .filter((chapter) => Number.isSafeInteger(chapter?.startSeconds) && chapter.startSeconds >= 0 && typeof chapter?.title === 'string' && chapter.title.trim())
      .slice(0, MAX_CHAPTERS)
      .map((chapter) => ({ startSeconds: chapter.startSeconds, title: textOf(chapter.title, MAX_CHAPTER_TITLE) }))
      .filter((chapter) => chapter.title);
    return { fanScenes, chapters, chaptersTruncated: data?.chaptersTruncated === true };
  }

  // ---------- 화면 ----------
  const row = el('div', 'faRow');
  const findVideo = byId('findVideo');
  if (findVideo) {
    findVideo.before(row);
    row.append(findVideo, ...(byId('findTok') ? [byId('findTok')] : []));
  } else {
    videoSource.append(row);
  }
  const trigger = el('button', 'faTrigger', T('fa_open'));
  trigger.type = 'button';
  trigger.id = 'findAdd';
  trigger.setAttribute('aria-expanded', 'false');
  trigger.setAttribute('aria-controls', 'findAddPanel');
  row.append(trigger);

  const panel = el('section', 'faPanel');
  panel.id = 'findAddPanel';
  panel.hidden = true;
  panel.setAttribute('aria-labelledby', 'findAddTitle');

  const head = el('div', 'faHead');
  const heading = el('strong', '', T('fa_open'));
  heading.id = 'findAddTitle';
  const closeBtn = el('button', 'faX', '✕');
  closeBtn.type = 'button';
  closeBtn.id = 'findAddClose';
  closeBtn.setAttribute('aria-label', T('close'));
  closeBtn.title = T('close');
  head.append(heading, closeBtn);

  const form = el('form', 'faForm');
  form.id = 'findAddForm';
  form.setAttribute('role', 'search');
  form.noValidate = true;
  const q = el('input', 'faQ');
  q.id = 'findAddQ';
  q.type = 'search';
  q.maxLength = MAX_QUERY;
  q.autocomplete = 'off';
  q.autocapitalize = 'off';
  q.spellcheck = false;
  q.enterKeyHint = 'search';
  q.placeholder = T('fa_placeholder');
  q.setAttribute('aria-label', T('fa_label'));
  const go = el('button', 'faGo', T('fa_search'));
  go.type = 'submit';
  go.id = 'findAddGo';
  form.append(q, go);

  const statusEl = el('p', 'faStatus');
  statusEl.id = 'findAddStatus';
  statusEl.setAttribute('role', 'status');
  statusEl.setAttribute('aria-live', 'polite');
  statusEl.hidden = true;

  const acts = el('div', 'faActs');
  acts.id = 'findAddActs';
  acts.hidden = true;
  const retry = el('button', 'faBtn', T('loadFailedRetry'));
  retry.type = 'button';
  retry.id = 'findAddRetry';
  retry.hidden = true;
  const paste = el('button', 'faBtn', T('fa_paste'));
  paste.type = 'button';
  paste.id = 'findAddPaste';
  paste.hidden = true;
  acts.append(retry, paste);

  const results = el('ul', 'faResults');
  results.id = 'findAddResults';
  results.hidden = true;
  results.setAttribute('aria-label', T('fa_results'));

  panel.append(head, form, statusEl, acts, results);

  const note = el('p', 'faNote');
  note.id = 'findAddNote';
  note.setAttribute('role', 'status');
  note.setAttribute('aria-live', 'polite');
  note.hidden = true;

  const scenesHost = el('section', 'faScenes');
  scenesHost.id = 'findAddScenes';
  scenesHost.hidden = true;
  scenesHost.setAttribute('aria-label', T('fa_scenesLabel'));

  videoSource.after(panel, note, scenesHost);

  // ---------- 검색 ----------
  let searchSeq = 0;
  let panelOpen = false;
  let composing = false;

  function setStatus(message, state) {
    statusEl.textContent = message || '';
    statusEl.hidden = !message;
    if (state) statusEl.dataset.state = state;
    else delete statusEl.dataset.state;
  }
  function showActs(kind) {
    acts.hidden = !kind;
    retry.hidden = kind !== 'error';
    paste.hidden = kind !== 'limit';
  }
  function clearResults() {
    results.replaceChildren();
    results.hidden = true;
  }
  function clearNote() {
    note.textContent = '';
    note.hidden = true;
  }
  function resetSearch() {
    searchSeq += 1;
    q.value = '';
    clearResults();
    setStatus('');
    showActs('');
  }
  function closePanel({ restoreFocus = false } = {}) {
    if (!panelOpen) return;
    panelOpen = false;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    resetSearch();
    if (restoreFocus && trigger.getClientRects().length) trigger.focus({ preventScroll: true });
  }
  function openPanel() {
    if (!signedIn()) { LT.login(); return; }
    resetSearch();
    panelOpen = true;
    panel.hidden = false;
    trigger.setAttribute('aria-expanded', 'true');
    q.focus({ preventScroll: true });
    panel.scrollIntoView({ block: 'nearest' });
  }
  function showFailure(message) {
    clearResults();
    setStatus(message, 'error');
    showActs('error');
  }

  function renderResults(items) {
    results.replaceChildren(...items.map((item) => {
      const li = el('li', 'faResultRow');
      const button = el('button', 'faResult');
      button.type = 'button';
      button.dataset.videoId = item.videoId;
      const img = el('img', 'faThumb');
      img.alt = '';
      img.loading = 'lazy';
      img.referrerPolicy = 'no-referrer';
      img.src = item.thumbnailUrl;
      img.addEventListener('error', () => { img.hidden = true; }, { once: true });
      const meta = el('span', 'faMeta');
      const title = el('strong', 'faTitle', item.title);
      const sub = el('span', 'faSub', [item.channelTitle, durationText(item.durationSeconds)].filter(Boolean).join(' · '));
      meta.append(title, sub);
      if (inMyTrees(item.videoId)) meta.append(el('span', 'faWas', T('fa_already')));
      button.append(img, meta);
      button.addEventListener('click', () => pickResult(item));
      li.append(button);
      return li;
    }));
    results.hidden = false;
  }

  // 유튜브 찾기 한 번. 부른 때에만 나간다. { state: ok · empty · limit · login · fail, items }
  async function askYoutube(query) {
    let res = null, data = null;
    try {
      res = await fetch('/api/youtube/search?q=' + encodeURIComponent(String(query || '').trim().replace(/\s+/g, ' ').slice(0, MAX_QUERY)), { headers: { accept: 'application/json' }, credentials: 'same-origin' });
      try { data = await res.json(); } catch { data = null; }
    } catch { return { state: 'fail', items: [] }; }
    if (res.status === 401) return { state: 'login', items: [] };
    if (res.status === 429 && data?.error?.code === 'youtube_search_limit') return { state: 'limit', items: [] };
    if (!res.ok || !data || typeof data !== 'object' || !Array.isArray(data.items)) return { state: 'fail', items: [] };
    const items = cleanSearch(data);
    return { state: items.length ? 'ok' : data.items.length ? 'fail' : 'empty', items };
  }

  async function runSearch() {
    if (!signedIn()) { if (panelOpen) closePanel(); LT.login(); return; }
    const query = String(q.value ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_QUERY);
    if (!query) {
      clearResults();
      showActs('');
      setStatus(T('fa_query'), 'query');
      q.focus({ preventScroll: true });
      return;
    }
    const mine = ++searchSeq;
    clearResults();
    showActs('');
    clearNote();
    setStatus(T('fa_searching'), 'searching');
    const { state, items } = await askYoutube(query);
    if (mine !== searchSeq) return;
    if (state === 'login') { showFailure(T('pleaseLogInAgain')); return; }
    if (state === 'limit') { clearResults(); setStatus(T('fa_limit'), 'limit'); showActs('limit'); return; }
    if (state === 'fail') { showFailure(T('fa_fail')); return; }
    if (state === 'empty') { clearResults(); showActs(''); setStatus(T('fa_empty'), 'empty'); return; }
    setStatus('');
    showActs('');
    renderResults(items);
  }

  function pickResult(item) {
    const id = String(item?.videoId || '');
    if (!VIDEO_ID.test(id)) return;
    const was = inMyTrees(id);
    closePanel();
    clearNote();
    if (was) {
      note.textContent = T('fa_already');
      note.hidden = false;
    }
    address.value = `https://www.youtube.com/watch?v=${id}`;
    address.dispatchEvent(new Event('input', { bubbles: true }));
    address.focus({ preventScroll: true });
  }

  // ---------- 장면 후보 ----------
  let sceneSeq = 0;
  let sceneFor = '';
  let sceneData = null;
  let sceneLoaded = false;
  let applySeq = 0;

  function hideScenes() {
    scenesHost.replaceChildren();
    scenesHost.hidden = true;
  }

  function renderScenes() {
    if (!sceneData || (!sceneData.fanScenes.length && !sceneData.chapters.length)) { hideScenes(); return; }
    const headEl = el('p', 'faScenesHead', T('fa_scenesLabel'));
    const parts = [headEl];
    if (sceneData.fanScenes.length) {
      const group = el('div', 'faSceneGroup');
      group.dataset.kind = 'fan';
      group.append(el('p', 'faSceneTitle', T('fa_fanTitle')));
      const list = el('div', 'faSceneList');
      for (const scene of sceneData.fanScenes) {
        const b = el('button', 'faScene', T('fa_fanItem', { count: scene.fanCount, time: timeText(scene.startSeconds) }));
        b.type = 'button';
        b.dataset.kind = 'fan';
        b.dataset.seconds = String(scene.startSeconds);
        b.addEventListener('click', () => { void applyScene(scene.startSeconds, 'fan', null, sceneFor); });
        list.append(b);
      }
      group.append(list);
      parts.push(group);
    }
    if (sceneData.chapters.length) {
      const group = el('div', 'faSceneGroup');
      group.dataset.kind = 'chapter';
      group.append(el('p', 'faSceneTitle', T('fa_chapterTitle')));
      const list = el('div', 'faSceneList');
      sceneData.chapters.forEach((chapter, index) => {
        const next = index + 1 < sceneData.chapters.length ? sceneData.chapters[index + 1].startSeconds : null;
        const b = el('button', 'faScene', T('fa_chapterItem', { time: timeText(chapter.startSeconds), title: chapter.title }));
        b.type = 'button';
        b.dataset.kind = 'chapter';
        b.dataset.seconds = String(chapter.startSeconds);
        if (next !== null) b.dataset.next = String(next);
        b.addEventListener('click', () => { void applyScene(chapter.startSeconds, 'chapter', next, sceneFor); });
        list.append(b);
      });
      group.append(list);
      parts.push(group);
    }
    scenesHost.replaceChildren(...parts);
    scenesHost.hidden = false;
  }

  async function fetchScenes(id, token) {
    let raw = null;
    try {
      const res = await fetch('/api/youtube/scene-candidates?v=' + encodeURIComponent(id), { headers: { accept: 'application/json' }, credentials: 'same-origin' });
      if (token !== sceneSeq) return;
      if (!res.ok) { sceneLoaded = true; hideScenes(); return; }
      raw = await res.json();
    } catch {
      if (token === sceneSeq) { sceneLoaded = true; hideScenes(); }
      return;
    }
    if (token !== sceneSeq) return;
    sceneData = cleanScenes(raw);
    sceneLoaded = true;
    if (sceneFor === id) renderScenes();
  }

  function currentVideo() {
    const raw = String(address.value || '').trim();
    if (!raw) return null;
    try { return typeof parseVideo === 'function' ? parseVideo(raw) : null; } catch { return null; }
  }

  function syncScenes() {
    if (composer.hidden) return;
    if (inputs.dataset.has !== 'video') { hideScenes(); return; }
    const video = currentVideo();
    if (!video || !VIDEO_ID.test(video.id) || video.vertical) { hideScenes(); return; }
    if (panelOpen) closePanel();
    if (sceneFor === video.id) {
      if (sceneData) renderScenes(); else hideScenes();
      return;
    }
    sceneSeq += 1;
    const token = sceneSeq;
    sceneFor = video.id;
    sceneData = null;
    sceneLoaded = false;
    hideScenes();
    void fetchScenes(video.id, token);
  }

  async function waitForDeck(id) {
    const d = typeof decks !== 'undefined' && decks ? decks[0] : null;
    if (!d) return null;
    const until = Date.now() + 10000;
    while (Date.now() < until) {
      if (d.ready && d.id === id && Number.isFinite(d.duration) && d.duration > 0) return d;
      if (d.error && d.id === id) return null;
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    return null;
  }

  async function applyScene(seconds, kind, nextSeconds, videoId) {
    const mine = ++applySeq;
    const d = await waitForDeck(videoId);
    if (!d || mine !== applySeq) return;
    if (composer.hidden || sceneFor !== videoId) return;
    const now = currentVideo();
    if (!now || now.id !== videoId) return;
    const duration = Math.round(d.duration * 100) / 100;
    if (!(duration > 0)) return;
    let start = Math.max(0, Math.min(Number(seconds) || 0, Math.max(0, duration - 0.01)));
    let end;
    if (kind === 'chapter' && nextSeconds !== null && nextSeconds !== undefined) {
      end = Math.min(duration, Math.max(0, Number(nextSeconds) || 0));
    } else if (kind === 'chapter') {
      end = duration;
    } else {
      end = Math.min(duration, start + 8);
    }
    if (!(end > start)) end = Math.min(duration, start + 8);
    if (!(end > start)) end = duration;
    start = Math.round(start * 100) / 100;
    end = Math.round(end * 100) / 100;
    if (!(end > start)) return;
    const hit = Math.round(Math.min(start, Math.max(0, end - 0.01)) * 100) / 100;
    try {
      d.player?.pauseVideo?.();
      d.player?.seekTo?.(start, true);
    } catch { /* 재생기 준비 전이면 구간만 넣는다 */ }
    const none = typeof CapFeel === 'object' && CapFeel && typeof CapFeel.none === 'number' ? CapFeel.none : 0;
    try {
      // range.js·compose.js 가 읽는 같은 이름(전역 어휘)을 그대로 쓴다.
      draft = { ...(draft || { id: videoId, vertical: false }), duration, whole: false, start, hit, end };
      showCut(none);
    } catch { return; }
    const firstPick = document.querySelector('#pick button');
    if (typeof Reach === 'object' && Reach?.put) Reach.put(firstPick || byId('sentence'));
    else (firstPick || byId('sentence'))?.focus?.({ preventScroll: true });
  }

  // ---------- 이벤트 ----------
  trigger.addEventListener('click', () => {
    if (!signedIn()) { LT.login(); return; }
    if (panelOpen) closePanel({ restoreFocus: true });
    else openPanel();
  });
  closeBtn.addEventListener('click', () => closePanel({ restoreFocus: true }));

  q.addEventListener('compositionstart', () => { composing = true; });
  q.addEventListener('compositionend', () => { composing = false; });
  q.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      if (event.isComposing || composing || event.keyCode === 229) { event.preventDefault(); return; }
      event.preventDefault();
      void runSearch();
      return;
    }
    if (event.key === 'ArrowDown' && !results.hidden) {
      const first = results.querySelector('.faResult');
      if (first) { event.preventDefault(); first.focus({ preventScroll: true }); }
    }
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (composing) return;
    void runSearch();
  });
  retry.addEventListener('click', () => { void runSearch(); });
  paste.addEventListener('click', () => {
    closePanel();
    address.focus({ preventScroll: true });
    try { address.select(); } catch { /* 선택이 안 되면 초점만 둔다 */ }
  });

  function rove(container, selector) {
    container.addEventListener('keydown', (event) => {
      if (!['ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
      const list = [...container.querySelectorAll(selector)].filter((node) => node.getClientRects().length > 0);
      if (!list.length) return;
      const at = list.indexOf(document.activeElement);
      let next;
      if (event.key === 'Home') next = 0;
      else if (event.key === 'End') next = list.length - 1;
      else {
        const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1;
        next = at < 0 ? (step > 0 ? 0 : list.length - 1) : (at + step + list.length) % list.length;
      }
      event.preventDefault();
      list[next].focus({ preventScroll: true });
      list[next].scrollIntoView({ block: 'nearest' });
    });
  }
  rove(results, '.faResult');
  rove(scenesHost, '.faScene');

  address.addEventListener('input', () => { queueMicrotask(syncScenes); });

  // 패널을연 채 Esc 를 누르면 먼저 패널만 닫고 원래 단추([찾아서 담기])로 초점을 돌린다.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !panelOpen) return;
    if (document.querySelector('dialog[open]')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    closePanel({ restoreFocus: true });
  }, true);

  // 담기 창이 열리고 닫힐 때: 찾은 말·결과·장면은 남기지 않는다.
  let wasHidden = composer.hidden;
  function resetAll() {
    panelOpen = false;
    panel.hidden = true;
    trigger.setAttribute('aria-expanded', 'false');
    resetSearch();
    clearNote();
    composing = false;
    applySeq += 1;
    sceneSeq += 1;
    sceneFor = '';
    sceneData = null;
    sceneLoaded = false;
    hideScenes();
  }
  new MutationObserver(() => {
    const hidden = composer.hidden;
    if (hidden === wasHidden) return;
    wasHidden = hidden;
    if (hidden) resetAll();
    else {
      panelOpen = false;
      panel.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      resetSearch();
      clearNote();
      queueMicrotask(syncScenes);
    }
  }).observe(composer, { attributes: true, attributeFilter: ['hidden'] });

  new MutationObserver(() => { syncScenes(); }).observe(inputs, { attributes: true, attributeFilter: ['data-has'] });

  // 재생목록 창(playlist-import.js)이 뜰 때 찾기 칸을 닫는다 — 두 창이 함께 보이지 않는다.
  // open(text): 밖(리모네 찾기)에서 담기 창을 열고 찾기 칸에 찾는 말만 채운다. 저절로 찾지 않는다 — 사람이 [찾기]를 눌러야 유튜브 찾기가 나간다(하루 허용량이 적다).
  function openWith(text) {
    if (!signedIn()) { LT.login(); return false; }
    const seed = textOf(String(text ?? ''), MAX_QUERY);
    const show = () => {
      resetSearch();
      if (seed) q.value = seed;
      panelOpen = true;
      panel.hidden = false;
      trigger.setAttribute('aria-expanded', 'true');
      q.focus({ preventScroll: true });
      panel.scrollIntoView({ block: 'nearest' });
    };
    const opening = !(typeof Composer === 'object' && Composer && Composer.on);
    if (opening) {
      Composer.open();
      setTimeout(show, 0);      // 담기 창을 열 때의 빈 칸 초기화가 끝난 뒤에 찾는 말을 채운다
    } else show();
    return true;
  }
  globalThis.FindAdd = { close: () => closePanel(), open: openWith, ask: askYoutube, get on() { return panelOpen; } };
})();
