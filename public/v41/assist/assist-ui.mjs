// #2501: 도우미 판(PC 오른쪽 약 400px · 휴대폰 아래 반/전체)과 작은 대화창 — 같은 대화 기록·같은 엔진을 쓰는 두 겉모습.
// 판은 화면(#stage) 안에 놓여 아래 화면을 덮지 않고 그만큼 줄인다(body[data-lt-assist]와 assist.css). 영상 위에 아무것도 올리지 않는다.
// #2794: 쉬운 추가 판의 글 질문도 자유 질문과 같은 도우미 ask로 보내고, 영상 찾기는 도우미 쪽 찾기 도구로 잇는다.
import { formatVideoDuration } from '../youtube-search.mjs';
import { toolCard } from './tool-card.mjs';
import { createMapLayoutTool } from './map-layout-tool.mjs';
import { findVideosBySpeech, findResultSubText } from '../ai-assist.mjs';
const PHONE = '(max-width:780px), (max-width:1000px) and (max-height:520px) and (orientation:landscape)';
const TREE_SUGGEST_FEATURES = Object.freeze([['tree_tidy', 'assist.suggest.tree.tidy'], ['intro', 'assist.suggest.tree.intro'], ['tree_check', 'assist.suggest.tree.check'], ['more_videos', 'assist.suggest.tree.more'], ['tree_review', 'assist.suggest.tree.review']]);
const isHomeScreen = (current) => current === 'home.html' || current === 'src064-orbit.html';

// #2675: 추천 단추 문장을 입력칸에 그대로 쳐서 보낸 글도 그 기능을 부른다. 앞뒤 공백·끝 마침표/물음표·영어 대소문자만 무시하고, 조금이라도 다르면 맞추지 않는다(추측해서 부르지 않는다).
export function normalizeSuggestSentence(text) {
  return String(text ?? '').trim().replace(/[.?\s]+$/u, '').toLowerCase();
}
// #2688: 인사 제안에 대한 짧은 긍정 대답만 받는다 — 앞뒤 공백·끝 구두점과 띄어쓰기 차이만 무시하고 그 밖의 글은 받지 않는다(AI 없이 가른다).
const SHORT_AFFIRMATIVE = new Set(['응', '네', '네네', '예', '좋아', '좋아요', '그래', '알겠어', '알겠어요', '오케이', 'ㅇㅇ', 'ㅇㅋ', '해', '해줘', '해주', '해요', '해주세요', '부탁해', '부탁해요', '부탁드립니다', '부탁', 'yes', 'ok', 'okay', 'sure', 'please', 'doit', 'goahead']);
export function matchShortAffirmative(text) {
  const raw = String(text ?? '').normalize('NFC').replace(/[​-‍﻿]/g, '').trim();
  // #2688 후속: 물음표로 끝나는 입력은 묻는 말이라 긍정으로 보지 않는다.
  if (/[?？]$/.test(raw)) return false;
  const compact = raw.replace(/[.?!。\s]+$/u, '').replace(/\s+/g, '').toLowerCase();
  if (!compact || compact.length > 20) return false;
  return SHORT_AFFIRMATIVE.has(compact);
}
// #2731: 자유 질문에서 영상을 찾아 달라는 부탁만 가른다. 사용법 물음·과거형은 일반 질문으로 남긴다.
export function matchFindIntent(text) {
  const raw = String(text ?? '').normalize('NFC').trim();
  if (!raw) return false;
  return /찾아\s*(?:줘|주세요|주시겠어요|줄래|봐|볼래|줄\s*수\s*있어)/u.test(raw)
    || /검색\s*해\s*(?:줘|주세요|줄래|봐|볼래)/u.test(raw)
    || /\b(?:can|could)\s+you\s+(?:please\s+)?find\b/i.test(raw)
    || /\bfind\b[\s\S]*\bfor\s+me\b/i.test(raw)
    || /\b(?:search|look)\s+for\b/i.test(raw);
}

export function matchSuggestSentence(text, entries) {
  const needle = normalizeSuggestSentence(text);
  if (!needle) return null;
  for (const entry of entries || []) {
    if (entry?.label != null && normalizeSuggestSentence(entry.label) === needle) return entry;
  }
  return null;
}
export function createAssistUi({ document = globalThis.document, store, engine, a2ui, getContext, t, isPhone = () => globalThis.matchMedia?.(PHONE)?.matches, stage = document.getElementById('stage') || document.body, toggleButton = null, onPanelClose = null }) {
  const views = { panel: null, mini: null };
  let size = 'half'; // 휴대폰 판: half | full
  let opener = null;
  let miniAnchor = null;
  let miniFeatures = null;
  let miniExpand = null;
  let lastCount = 0;
  let initialContent = null;
  let activeCard = null;
  let draftRevision = 0;
  let inputModality = 'pointer'; // 마지막 입력 방식 — 판을 열 때 제목 테두리를 그릴지 가르는 기준.
  let suggestOpen = true; // #2613: 추천 칸 펼침 상태 — 처음 열면 펼치고 첫 질문·추천 선택·바깥누름에 접는다.
  let quickDismissed = false; // #2688: 첫 인사 빠른 답에서 '나중에'를 눌렀는지.
  let pendingOffer = ''; // #2688: 판에 지금 보이는 첫 인사 빠른 답이 기다리는 기능 id — 그려 둔 것을 기억하고, 짧은 긍정은 이것으로 받는다.
  let findMode = false; // #2502: 켜져 있으면 입력칸 전송이 말로 찾기로 간다(추천 단추로 켠다).
  let findBusy = false; // 말로 찾기 대기 중 — 보내기 단추를 막는다.
  let momentId = ''; // #2502: 순간 화면에서 연 때의 순간 id — 말로 찾기 문맥으로만 쓴다(질문 페이로드에는 섞지 않는다).
  toggleButton?.setAttribute('aria-pressed', 'false'); // #2688: 처음부터 눌리지 않은 상태로 시작한다.

  const h = (tag, attrs = {}, ...kids) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (key === 'class') node.className = value; else if (key === 'text') node.textContent = value; else node.setAttribute(key, value === true ? '' : String(value));
    }
    for (const kid of kids) if (kid) node.append(kid);
    return node;
  };

  const mapLayout = createMapLayoutTool({ h, t, engine, store, getContext, close: () => closePanel() });

  // #2960: 넓은 화면(판에 자리가 충분한 붙이기·1100px 이상)에서는 입력 중에도 추천을 그대로 두고,
  // 좁은 화면·휴대폰 자판이 올라올 때만 한 줄 가로 스크롤 칩으로 줄인다(완전히 접지 않는다).
  const isCompactSuggest = () => isPhone() || globalThis.matchMedia?.('(max-width:1099px)')?.matches === true || !!views.panel?.root?.hasAttribute('data-keyboard');
  function syncSuggestMode() {
    const view = views.panel;
    if (!view?.composer || !view.root) return;
    const compact = isCompactSuggest();
    const card = !!activeCard;
    view.root.toggleAttribute('data-suggest-compact', compact);
    const show = !card && (compact || suggestOpen);
    view.suggest.hidden = !show;
    view.composer.suggestToggle.setAttribute('aria-expanded', String(show));
    view.composer.suggestToggle.disabled = card || compact;
    if (view.suggestFolded) view.suggestFolded.hidden = card || compact || suggestOpen;
    view.suggestHead?.querySelector('.lt-assist-suggest-fold')?.setAttribute('aria-expanded', String(show));
  }

  // #2961: 진행 단계 줄 — 도구 이름은 짧은 이름표로 바꾸고, 모르는 이름은 '도구'로만 적는다(내부 이름을 지어내지 않는다).
  const TOOL_LABEL_KEYS = {
    createTree: 'assist.toolName.create_tree', addMoment: 'assist.toolName.add_moment',
    editMoment: 'assist.toolName.edit_moment', moveMoment: 'assist.toolName.move_moment',
    linkMoments: 'assist.toolName.link_moments', createPath: 'assist.toolName.create_path',
    trashMoment: 'assist.toolName.trash_moment', openWrite: 'assist.toolName.open_write',
    openScreen: 'assist.toolName.open_screen', openFirstJourney: 'assist.toolName.open_first_journey',
    openTreePanel: 'assist.toolName.open_tree_panel', openGuide: 'assist.toolName.open_guide',
    openFeedback: 'assist.toolName.open_feedback', treeTidy: 'assist.toolName.tree_tidy'
  };
  function stepLabel(step) {
    if (step?.key === 'screen') return t('assist.steps.screen');
    if (step?.key === 'choose') return t('assist.steps.choose');
    if (step?.key === 'retry') return t('assist.steps.retry');
    if (step?.key === 'write') return t('assist.steps.writing');
    if (step?.key === 'tool') {
      const key = TOOL_LABEL_KEYS[step.tool] || '';
      const tool = key ? t(key) : t('assist.steps.toolUnknown');
      return t('assist.steps.tool', { tool: tool && tool !== key ? tool : t('assist.steps.toolUnknown') });
    }
    return '';
  }
  function stepLines(steps, { live = false, elapsedSec = 0 } = {}) {
    return steps.map((step, index) => {
      const label = stepLabel(step);
      const last = index === steps.length - 1;
      const text = live && last ? t('assist.progress.elapsed', { stage: label, sec: Number(elapsedSec) || 0 }) : label;
      return h('p', {
        class: 'lt-assist-step' + (live && last ? ' lt-assist-step-current' : ''),
        'data-step': step.key,
        ...(step.tool ? { 'data-tool': step.tool } : {})
      }, text);
    });
  }
  function doneSteps(message, { partial = false } = {}) {
    if (!Array.isArray(message.steps) || !message.steps.length) return null;
    const summaryText = partial ? t('assist.progress.partial', { sec: Number(message.doneSec) || 0 }) : t('assist.progress.done', { sec: Number(message.doneSec) || 0 });
    const summary = h('summary', { class: 'lt-assist-steps-summary' },
      h('span', {
        class: 'lt-assist-progress ' + (partial ? 'lt-assist-progress-partial' : 'lt-assist-progress-done'),
        ...(partial ? { 'data-end-reason': message.endReason || message.timeoutKind || '' } : {}),
        text: summaryText
      }),
      h('span', { class: 'lt-assist-steps-show', text: t('assist.steps.show') }));
    const list = h('div', { class: 'lt-assist-steps-list' }, ...stepLines(message.steps));
    return h('details', { class: 'lt-assist-steps-done' }, summary, list);
  }

  // #2641 후속: 자유 질문 답 오류 문구는 카드 제안용 문구와 가른다. 받은 글자가 있으면 끊긴 사유를, 없으면 못 받은 사유를 쓴다.
  function askNoticeText(result) {
    if (result?.partial || result?.status === 'partial') return t('assist.question.stopped');
    if (['unavailable', 'timeout', 'failed'].includes(result?.status)) return t('assist.error.aiUnavailable');
    return t('assist.notice.' + result?.status);
  }

  // #2675: 지금 판에 실제로 보이는 기능 단추와 같은 목록으로 입력 문장을 맞춘다. 숨긴 기능은 단추 자체가 없으므로 빼고, 꺼진 단추는 이유 안내를 그대로 돌려준다.
  function typedFeatureEntries() {
    const typed = initialContent?.type || '';
    const all = engine.suggestions();
    const byId = new Map(all.map((entry) => [entry.feature.id, entry]));
    const out = [];
    const push = (id, label) => {
      const entry = byId.get(id);
      if (!entry || entry.availability.hidden) return;
      out.push({ id, label, ok: !!entry.availability.ok, reason: entry.availability.reason || '' });
    };
    if (typed === 'tree') {
      for (const [id, key] of TREE_SUGGEST_FEATURES) push(id, t(key));
    } else if (!['translate', 'help', 'quickadd', 'board', 'book'].includes(typed)) {
      for (const entry of all) if (!entry.availability.hidden) push(entry.feature.id, entry.feature.label());
    }
    const findEntry = byId.get('find');
    if (findEntry?.availability.ok && !findEntry.availability.hidden && !out.some((item) => item.id === 'find')) {
      out.push({ id: 'find', label: t('assist.suggest.find'), ok: true, reason: '' });
    }
    return out;
  }

  function buildComposer() {
    const input = h('textarea', { rows: 2, maxlength: 500, enterkeyhint: 'send', 'aria-label': t('assist.question.label'), placeholder: t('assist.question.placeholder') });
    const send = h('button', { type: 'submit', class: 'lt-assist-send', 'aria-label': t('assist.question.send'), text: '↑', disabled: true });
    const notice = h('p', { class: 'lt-assist-send-notice', role: 'status' });
    const suggestToggle = h('button', { type: 'button', class: 'lt-assist-suggest-toggle', 'aria-expanded': 'true', text: t('assist.suggest.toggle') });
    suggestToggle.addEventListener('click', (event) => {
      suggestOpen = !suggestOpen;
      if (views.panel) renderView(views.panel);
      // 키보드로 열면 포커스가 단추에 남고 테두리는 :focus-visible가 그린다. 마우스·터치로 열면 초점을 빼 테두리를 그리지 않는다(#2585).
      if (event.detail !== 0) suggestToggle.blur();
    });
    const form = h('form', { class: 'lt-assist-compose' }, notice, suggestToggle, input, send);
    const sync = () => {
      const busy = engine.isRunning() || findBusy || mapLayout.busy();
      send.disabled = busy || !input.value.trim();
      input.readOnly = busy;
      send.textContent = busy ? '…' : '↑';
      send.setAttribute('aria-label', t(busy ? 'assist.question.sending' : 'assist.question.send'));
    };
    input.addEventListener('input', () => { notice.textContent = ''; sync(); });
    input.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return;
      event.preventDefault();
      if (!send.disabled) form.requestSubmit(send);
    });
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (send.disabled) return;
      const offered = pendingOffer; // 접기가 판을 다시 그리기 전에 보이던 제안을 잡아 둔다.
      const revision = draftRevision;
      notice.textContent = '';
      if (activeCard) initialContent.text = activeCard.context();
      if (findMode) {
        const found = await runFindSpeech(input.value.trim());
        if (revision !== draftRevision) return;
        if (found) input.value = '';
        sync();
        return;
      }
      // #2794: 순간 추가 창의 질문도 자유 질문과 같은 도우미 ask로 보낸다 — 화면 문맥(순간 추가 상태)이 함께 실린다.
      // 영상 찾기는 도우미 쪽 찾기(/api/ai-assist/find)로 잇는다(다음 제안 '찾기'나 말로 찾기).
      // #2688: 인사 제안 바로 뒤의 짧은 긍정은 AI 없이 첫 제안 기능을 부른다. '나중에'를 눌렀거나 다른 말이 이미 오간 뒤면 받지 않는다.
      if (offered && !quickDismissed && matchShortAffirmative(input.value)) {
        const entry = engine.suggestions().find((item) => item.feature.id === offered);
        if (!entry || !entry.availability.ok) { notice.textContent = entry?.availability.reason || t('assist.notice.unavailable'); sync(); return; }
        input.value = '';
        void engine.run(offered);
        sync();
        return;
      }
      // #2675: 추천 단추 문장과 똑같은 글을 쳐서 보내면 그 기능을 부른다(단추를 눌렀을 때와 같은 길). 꺼진 기능은 단추의 이유 안내를 그대로 보인다.
      const hit = matchSuggestSentence(input.value, typedFeatureEntries());
      if (hit) {
        if (!hit.ok) { notice.textContent = hit.reason || t('assist.notice.unavailable'); sync(); return; }
        if (hit.id === 'find') { setFindMode(true); input.focus(); sync(); return; }
        input.value = '';
        void engine.run(hit.id);
        sync();
        return;
      }
      const question = input.value.trim();
      if (!activeCard && mapLayout.ask(question)) {
        input.value = '';
        sync();
        return;
      }
      const findEntry = engine.suggestions().find((entry) => entry.feature.id === 'find');
      if (matchFindIntent(question) && findEntry?.availability.ok && !findEntry.availability.hidden) {
        store.add({ role: 'user', kind: 'text', text: question, featureId: 'find' });
        store.add({ role: 'assistant', kind: 'find-offer', query: question });
        input.value = '';
        sync();
        return;
      }
      const result = await engine.ask(question, initialContent);
      if (revision !== draftRevision) return;
      if (result.status === 'ok') input.value = '';
      else notice.textContent = askNoticeText(result);
      sync();
    });
    return { form, input, notice, sync, suggestToggle };
  }

  // #2502: 말로 찾기 켜기/끄기 — 입력 안내만 바꾸고, 전송 길은 위 전송에서 가른다.
  function setFindMode(on) {
    findMode = on === true;
    const composer = views.panel?.composer;
    if (composer) composer.input.placeholder = t(findMode ? 'assist.find.placeholder' : 'assist.question.placeholder');
  }

  function findClarifyText(answer) {
    const base = t('assist.find.clarify');
    const example = typeof answer?.example === 'string' ? answer.example.trim() : '';
    return example ? `${base} ${t('assist.find.clarifyExample', { example })}` : base;
  }

  // 말로 찾기 한 번. 순간에서 열었으면 moment_id도 함께 보내 서버가 그 순간의 문맥으로 찾는다.
  async function runFindSpeech(query, { addUser = true } = {}) {
    if (findBusy) return false;
    const ctx = getContext() || {};
    const pageLang = String(document.documentElement?.lang || '').toLowerCase().split('-')[0];
    const locale = ['en', 'ja', 'es', 'pt', 'th'].includes(pageLang) ? pageLang : 'ko';
    const payload = { query: String(query || '').trim().slice(0, 300), locale };
    if (ctx.treeId) payload.tree_id = ctx.treeId;
    if (momentId) payload.moment_id = momentId;
    findBusy = true;
    views.panel?.composer?.sync();
    if (addUser) store.add({ role: 'user', kind: 'text', text: payload.query || t('assist.find.otherStage') });
    const pending = store.add({ role: 'assistant', kind: 'text', text: t('assist.find.searching') });
    const answer = await findVideosBySpeech(payload, { onSlow: () => { store.update(pending.id, { text: t('assist.find.stillSearching') }); } });
    findBusy = false;
    if (!answer.ok) {
      const key = answer.reason === 'login' ? 'assist.find.login'
        : answer.reason === 'limit' ? 'assist.notice.limited'
          : answer.reason === 'timeout' ? 'assist.notice.timeout'
            : answer.reason === 'invalid' ? 'assist.find.invalid'
              : 'assist.find.unavailable';
      store.update(pending.id, { text: t(key), state: 'notice' });
      views.panel?.composer?.sync();
      return false;
    }
    if (answer.clarify) {
      // #2936: 더 자세히 알려 달라는 안내와 같은 문장을 고칠 수 있는 '다시 해 보기' 단추를 남긴다.
      store.update(pending.id, { text: findClarifyText(answer), state: 'notice', findRetryQuery: payload.query });
      views.panel?.composer?.sync();
      return false;
    }
    if (!answer.items.length) {
      store.update(pending.id, { text: t('assist.find.empty'), state: 'notice' });
      views.panel?.composer?.sync();
      return false;
    }
    store.update(pending.id, { kind: 'find-candidates', text: '', items: answer.items, partial: answer.partial });
    views.panel?.composer?.sync();
    return true;
  }

  function candidateThumbFallback() {
    return h('span', { class: 'lt-assist-candidate-thumb lt-assist-candidate-thumb-fallback', 'aria-hidden': 'true', text: '▶' });
  }

  function candidateNode(item) {
    const button = h('button', { type: 'button', class: 'lt-assist-candidate', 'data-quickadd-url': item.url });
    if (item.thumbnailUrl) {
      const thumb = h('img', { class: 'lt-assist-candidate-thumb', alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', src: item.thumbnailUrl });
      thumb.addEventListener('error', () => { thumb.replaceWith(candidateThumbFallback()); }, { once: true });
      button.append(thumb);
    } else button.append(candidateThumbFallback());
    const duration = formatVideoDuration(item.durationSeconds);
    button.append(h('span', { class: 'lt-assist-candidate-meta' },
      h('span', { class: 'lt-assist-candidate-title', text: item.title || item.url }),
      h('span', { class: 'lt-assist-candidate-sub', text: [item.channelTitle, duration].filter(Boolean).join(' · ') })));
    return button;
  }

  // 말로 찾기 후보 한 장: 썸네일·제목·채널·이유와 '담기'(담기는 기존 쉬운 추가 확인 흐름으로 넘긴다).
  function findCandidateNode(item) {
    const card = h('div', { class: 'lt-assist-candidate lt-assist-find-card' });
    if (item.thumbnail) {
      const thumb = h('img', { class: 'lt-assist-candidate-thumb', alt: '', loading: 'lazy', referrerpolicy: 'no-referrer', src: item.thumbnail });
      thumb.addEventListener('error', () => { thumb.replaceWith(candidateThumbFallback()); }, { once: true });
      card.append(thumb);
    } else card.append(candidateThumbFallback());
    const meta = h('span', { class: 'lt-assist-candidate-meta' },
      h('span', { class: 'lt-assist-candidate-title', text: item.title || item.url }),
      // #2957: [무대·직캠·쇼츠·클립] · 길이 · 채널 — 쉬운 추가 말로 찾기 카드와 같은 이름표를 쓴다.
      h('span', { class: 'lt-assist-candidate-sub', text: findResultSubText(item, t) }));
    if (item.why) meta.append(h('span', { class: 'lt-assist-find-why', text: item.why }));
    const pick = h('button', { type: 'button', class: 'lt-assist-find-pick', 'data-quickadd-url': item.url, text: t('assist.find.pick') });
    card.append(meta, pick);
    return card;
  }

  function build(kind) {
    const id = kind === 'panel' ? 'assist-panel' : 'assist-mini';
    const titleId = id + '-title';
    const root = h(kind === 'panel' ? 'aside' : 'div', { id, class: 'lt-assist lt-assist-' + kind, 'aria-labelledby': titleId, hidden: true });
    if (kind === 'mini') root.setAttribute('role', 'dialog');
    const title = h('h2', { id: titleId, tabindex: '-1' }, h('span', { 'aria-hidden': 'true', class: 'lt-assist-mark', text: '✦' }), h('span', { text: ' ' + t(kind === 'panel' ? 'assist.title' : 'assist.mini.title') }));
    const head = h('header', { class: 'lt-assist-head' }, title);
    if (kind === 'mini') head.append(h('button', { type: 'button', class: 'lt-assist-expand', text: t('assist.mini.expand') }));
    else head.append(h('button', { type: 'button', class: 'lt-assist-size', 'aria-pressed': 'false', 'aria-label': t('assist.size.full'), text: '⤢' }));
    head.append(h('button', { type: 'button', class: 'lt-assist-close', 'aria-label': t(kind === 'panel' ? 'assist.close' : 'assist.mini.close'), text: '×' }));
    const log = h('div', { class: 'lt-assist-log', role: 'log', 'aria-live': 'polite', 'aria-label': t('assist.log'), tabindex: '0' });
    const suggest = h('div', { id: id + '-suggest', class: 'lt-assist-suggest', role: 'group', 'aria-label': t('assist.suggest.group') });
    const suggestFold = h('button', { type: 'button', class: 'lt-assist-suggest-fold', 'aria-expanded': 'true', 'aria-controls': suggest.id, text: t('assist.suggest.fold') });
    suggestFold.addEventListener('click', (event) => { foldSuggest({ keyboard: event.detail === 0 }); });
    const suggestHead = h('div', { class: 'lt-assist-suggest-head' },
      h('p', { class: 'lt-assist-suggest-title', text: t('assist.suggest.title') }), suggestFold);
    const suggestFolded = kind === 'panel'
      ? h('button', { type: 'button', class: 'lt-assist-suggest-open', 'aria-expanded': 'false', 'aria-controls': suggest.id, text: t('assist.suggest.expand'), hidden: true })
      : null;
    suggestFolded?.addEventListener('click', (event) => {
      const keyboard = event.detail === 0;
      suggestOpen = true;
      if (views.panel) renderView(views.panel);
      if (keyboard) views.panel?.suggestHead?.querySelector('.lt-assist-suggest-fold')?.focus({ preventScroll: true });
      else if (document.activeElement === suggestFolded) suggestFolded.blur();
    });
    root.append(head, log, ...(suggestFolded ? [suggestFolded] : []), suggest);
    const composer = kind === 'panel' ? buildComposer() : null;
    if (composer) {
      composer.suggestToggle.setAttribute('aria-controls', suggest.id);
      root.append(composer.form);
    }
    root.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
      event.preventDefault();
      event.stopPropagation();
      if (kind === 'panel') closePanel(); else closeMini();
    });
    // 글 위를 눌러도 초점이 판 안에 있게 한다 — 그래야 Esc가 판에 닿는다.
    root.setAttribute('tabindex', '-1');
    root.addEventListener('pointerdown', (event) => { if (!event.target.closest?.('button,input,textarea,select,a,label,[tabindex]:not(#' + id + ')')) root.focus({ preventScroll: true }); });
    root.querySelector('.lt-assist-close').addEventListener('click', () => (kind === 'panel' ? closePanel() : closeMini()));
    if (kind === 'mini') root.querySelector('.lt-assist-expand').addEventListener('click', () => expandMini());
    else root.querySelector('.lt-assist-size').addEventListener('click', () => { size = size === 'full' ? 'half' : 'full'; applyMode(); });
    suggest.addEventListener('click', (event) => {
      const quick = event.target.closest?.('button[data-assist-question]');
      if (quick && !quick.disabled && composer) {
        // 쉬운 추가 '무대 영상 찾아 줘'는 질문을 보내지 않고 글 칸에 초점을 준다(낱말을 적어 보내면 검색한다).
        if (quick.dataset.assistStage) { composer.input.focus(); return; }
        void engine.ask(quick.dataset.assistQuestion, initialContent).then((result) => {
          if (result.status === 'ok') return;
          composer.notice.textContent = askNoticeText(result);
          composer.sync();
        });
        return;
      }
      const otherStage = event.target.closest?.('button[data-find-other]');
      if (otherStage && !otherStage.disabled) { void runFindSpeech(''); return; }
      const button = event.target.closest?.('button[data-feature]');
      if (button && !button.disabled) {
        // 말로 찾기는 질문이 아니라 문장을 받는 자리 — 켜고 입력칸으로 초점을 옮긴다(작은 창이면 판으로 이어 간다).
        if (button.dataset.feature === 'find') {
          setFindMode(true);
          if (composer) composer.input.focus();
          else { expandMini(); views.panel?.composer?.input.focus({ preventScroll: true }); }
          return;
        }
        void engine.run(button.dataset.feature);
      }
    });
    log.addEventListener('click', (event) => {
      // #2688: 첫 인사 빠른 답 — 누른 기능만 바로 부르고, '나중'은 줄만 접는다.
      const quick = event.target.closest?.('button[data-quick-feature]');
      if (quick && !quick.disabled) {
        if (quick.dataset.quickFeature === 'later') { quickDismissed = true; render(); return; }
        void engine.run(quick.dataset.quickFeature);
        return;
      }
      // #2731: 원래 부탁은 이미 대화에 있으므로 선택하면 그 문장을 다시 넣지 않고 find만 부른다.
      const findOffer = event.target.closest?.('button[data-find-offer]');
      if (findOffer && !findOffer.disabled) {
        store.remove(findOffer.dataset.messageId);
        void runFindSpeech(findOffer.dataset.findOffer, { addUser: false });
        return;
      }
      // #2688: 다음 제안 단추 — 누를 때만 부른다(자동 호출 금지).
      const nextAction = event.target.closest?.('button[data-next-action]');
      if (nextAction && !nextAction.disabled) {
        if (nextAction.dataset.nextAction === 'find') {
          setFindMode(true);
          if (views.panel?.composer) views.panel.composer.input.focus();
          else { expandMini(); views.panel?.composer?.input?.focus({ preventScroll: true }); }
          return;
        }
        const ctx = getContext();
        const treeId = nextAction.dataset.nextScope === 'collected' ? (ctx.inboxTreeId || '') : (ctx.treeId || '');
        void engine.run(nextAction.dataset.nextAction, treeId ? { treeId } : {});
        return;
      }
      // #2912: 첫 화면 답 아래의 트리 고르기 단추 — 첫 화면의 서재(내 트리 고르기) 길을 연다.
      const pickTree = event.target.closest?.('button[data-pick-tree]');
      if (pickTree && !pickTree.disabled) {
        getContext().openTreePicker?.();
        return;
      }
      // #2932: 첫 화면 추천 글 아래의 '순간 추가' 단추 — 순간 추가 판을 연다.
      const openAdd = event.target.closest?.('button[data-open-write]');
      if (openAdd && !openAdd.disabled) {
        const ctx = getContext();
        if (typeof ctx.openAddPanel === 'function') ctx.openAddPanel();
        else ctx.toolHost?.$?.('write-menu')?.click?.();
        return;
      }
      const retry = event.target.closest?.('button[data-retry-question]');
      if (retry && !retry.disabled) {
        // #2641: 받다 만 글의 다시 묻기는 같은 질문을 그대로 다시 보낸다.
        void engine.ask(retry.dataset.retryQuestion, initialContent).then((result) => {
          if (!views.panel?.composer) return;
          if (result.status === 'ok') {
            views.panel.composer.notice.textContent = '';
            views.panel.composer.input.value = '';
          } else {
            views.panel.composer.notice.textContent = askNoticeText(result);
          }
          views.panel.composer.sync();
        });
        return;
      }
      const retryFeature = event.target.closest?.('button[data-retry-feature]');
      if (retryFeature && !retryFeature.disabled) {
        void engine.run(retryFeature.dataset.retryFeature);
        return;
      }
      const retryFind = event.target.closest?.('button[data-find-retry]');
      if (retryFind && !retryFind.disabled) {
        // #2936: 모호한 말로 찾기 안내 뒤 같은 문장을 다시 보낸다(입력칸에서 고쳐 보낼 수도 있다).
        void runFindSpeech(retryFind.dataset.findRetry || '');
        return;
      }
      if (event.target.closest?.('.lt-assist-stop')) {
        if (mapLayout.busy()) mapLayout.dismiss();
        else engine.cancel();
      }
      const pick = event.target.closest?.('button[data-quickadd-url]');
      if (pick && !pick.disabled) {
        // 후보를 고르면 쉬운 추가 창 주소 칸에 넣고(저장은 사용자가 담기를 눌러야 한다) 판을 닫는다.
        (document.defaultView || globalThis).dispatchEvent(new CustomEvent('lt41-quickadd-pick', { detail: { url: pick.dataset.quickaddUrl } }));
        closePanel({ restoreFocus: false });
      }
    });
    (kind === 'panel' ? stage : (miniAnchor?.closest?.('dialog[open]') || document.body)).append(root);
    return { root, log, suggest, suggestHead, suggestFolded, title, kind, composer };
  }

  function ensure(kind) {
    if (!views[kind]) views[kind] = build(kind);
    if (kind === 'mini') {
      const host = miniAnchor?.closest?.('dialog[open]') || document.body;
      if (views.mini.root.parentElement !== host) host.append(views.mini.root);
    }
    return views[kind];
  }

  // #2688: ask 응답의 다음 제안 단추 하나. 지금 쓸 수 없으면 만들지 않는다.
  function nextActionButton(action, labelKey = '') {
    const ctx = getContext();
    const entry = engine.suggestions().find((item) => item.feature.id === action.mode);
    if (!entry || entry.availability.hidden) return null;
    const attrs = { type: 'button', class: 'lt-assist-suggest-btn', 'data-next-action': action.mode, 'data-next-scope': action.scope };
    if (action.mode === 'find') {
      return entry.availability.ok ? h('button', { ...attrs, text: t(labelKey || 'assist.suggest.find') }) : null;
    }
    const treeId = action.scope === 'collected' ? (ctx.inboxTreeId || '') : (ctx.treeId || '');
    const okForTree = entry.availability.ok || (action.scope === 'collected' && !!ctx.inboxTreeId && !!ctx.owned && !!ctx.writable);
    if (!treeId || !okForTree) return null;
    const text = action.mode === 'tree_tidy'
      ? (action.scope === 'collected' ? t('assist.quick.collectedTidy') : (ctx.treeTitle ? t('assist.quick.tidy', { title: ctx.treeTitle }) : t('assist.suggest.tree.tidy')))
      : t('assist.quick.review');
    return h('button', { ...attrs, text });
  }

  // 이어지는 답 묶음의 첫 줄에만 붙이는 이름(✦ + 러브트리 AI).
  function speakerNode() {
    return h('div', { class: 'lt-assist-speaker' },
      h('span', { class: 'lt-assist-mark', 'aria-hidden': 'true', text: '✦' }),
      h('span', { text: ' ' + t('assist.speaker') }));
  }

  function progressText(message) {
    const stages = {
      accepted: 'assist.progress.accepted',
      model_started: 'assist.progress.modelStarted',
      rank_fallback: 'assist.progress.rankFallback',
      tool_selected: 'assist.progress.toolSelected',
      writing: 'assist.progress.writing',
      proposal: 'assist.progress.proposal',
      reviewing: 'assist.progress.reviewing',
      waiting: 'assist.progress.waiting'
    };
    const stage = stages[message.stage] || (message.featureId === 'ask' ? 'assist.progress.waiting' : 'assist.progress.proposal');
    return t('assist.progress.elapsed', { stage: t(stage), sec: Number(message.elapsedSec) || 0 });
  }

  function partialReasonKey(message) {
    const reason = String(message.endReason || '').toLowerCase();
    const timeoutKind = String(message.timeoutKind || '').toLowerCase();
    if (reason === 'timeout' || reason.includes('timeout') || ['budget', 'attempt_total', 'first_content'].includes(timeoutKind)) {
      return 'assist.partial.reason.timeout';
    }
    if (reason === 'fallback' || reason.includes('fallback') || reason.includes('rank')) return 'assist.partial.reason.fallback';
    return reason ? 'assist.partial.reason.other' : '';
  }

  function messageNode(message, { superseded = false, showSpeaker = false } = {}) {
    const role = message.role === 'user' ? 'user' : 'assistant';
    const box = h('div', { class: 'lt-assist-msg', 'data-role': role, 'data-kind': message.kind, 'data-state': message.state || false, 'data-id': message.id });
    if (showSpeaker && role === 'assistant') box.append(speakerNode());
    if (message.kind === 'pending') {
      // 진행 줄: 질문은 실제 단계를 짧은 줄로 쌓아 보여 주고(생각 원문 없음), 카드형 기능은 지금 단계 한 마디와 지난 초를 쓴다.
      if (Array.isArray(message.steps) && message.steps.length) {
        box.append(h('div', {
          class: 'lt-assist-progress lt-assist-steps', role: 'status',
          'aria-label': t('assist.steps.aria')
        }, ...stepLines(message.steps, { live: true, elapsedSec: message.elapsedSec })));
      } else {
        box.append(h('div', { class: 'lt-assist-progress', role: 'status', text: progressText(message) }));
      }
      if (message.text) box.append(h('p', { text: message.text }));
      if (message.slow) box.append(h('p', { class: 'lt-assist-reason', role: 'status', text: t('assist.question.slow') }));
      box.append(h('button', { type: 'button', class: 'lt-assist-stop', text: t('assist.pending.cancel') }));
      box.setAttribute('aria-busy', 'true');
    } else if (message.kind === 'card' && message.surface) {
      if (message.doneSec !== undefined) box.append(h('div', { class: 'lt-assist-progress lt-assist-progress-done', text: t('assist.progress.done', { sec: Number(message.doneSec) || 0 }) }));
      engine.ensureSurface(message);
      const card = a2ui.element(message.surface.id);
      if (card) box.append(card);
    } else if (message.kind === 'find-candidates') {
      const wrap = h('div', { class: 'lt-assist-find' });
      if (message.partial) wrap.append(h('p', { class: 'lt-assist-find-partial', role: 'status', text: t('assist.find.partial') }));
      const list = h('div', { class: 'lt-assist-candidates' });
      for (const item of message.items || []) list.append(findCandidateNode(item));
      wrap.append(list);
      box.append(wrap);
    } else if (message.kind === 'find-offer') {
      if (!superseded && message.query) {
        const button = h('button', {
          type: 'button', class: 'lt-assist-suggest-btn', 'data-find-offer': message.query,
          'data-message-id': message.id, text: t('assist.find.offer'), disabled: findBusy || engine.isRunning()
        });
        box.append(h('div', { class: 'lt-assist-quick-row' }, button));
      }
    } else if (message.kind === 'next-action') {
      // 뒤에 사용자 말이 오갔으면 지난 제안 단추는 보이지 않는다.
      if (!superseded && message.nextAction) {
        const button = nextActionButton(message.nextAction, message.labelKey);
        if (button) box.append(h('div', { class: 'lt-assist-quick-row' }, button));
      }
    } else if (message.kind === 'quickadd-candidates') {
      const list = h('div', { class: 'lt-assist-candidates' });
      for (const item of message.items || []) list.append(candidateNode(item));
      box.append(list);
    } else {
      if (role === 'assistant' && message.state === 'partial') {
        const done = doneSteps(message, { partial: true });
        if (done) box.append(done);
        else box.append(h('div', {
          class: 'lt-assist-progress lt-assist-progress-partial', role: 'status',
          'data-end-reason': message.endReason || message.timeoutKind || '',
          text: t('assist.progress.partial', { sec: Number(message.doneSec) || 0 })
        }));
        const reasonKey = partialReasonKey(message);
        if (reasonKey) box.append(h('p', {
          class: 'lt-assist-reason', role: 'status',
          'data-end-reason': message.endReason || message.timeoutKind || '',
          text: t(reasonKey)
        }));
      } else if (role === 'assistant' && message.doneSec !== undefined) {
        const done = doneSteps(message);
        if (done) box.append(done);
        else box.append(h('div', { class: 'lt-assist-progress lt-assist-progress-done', text: t('assist.progress.done', { sec: Number(message.doneSec) || 0 }) }));
      }
      box.append(h('p', { text: message.text || '' }));
      // #2641: 받다 만 글에는 다시 묻기 단추를 붙인다. #2895: 끝내 실패한 요청에는 다시 하기 단추를 붙인다.
      if (message.retryQuestion) box.append(h('button', { type: 'button', class: 'lt-assist-stop', 'data-retry-question': message.retryQuestion, text: t(message.retryLabel || 'assist.question.retry') }));
      if (message.retryFeature) box.append(h('button', { type: 'button', class: 'lt-assist-stop', 'data-retry-feature': message.retryFeature, text: t(message.retryLabel || 'assist.error.retry') }));
      if (message.findRetryQuery !== undefined) box.append(h('button', { type: 'button', class: 'lt-assist-stop', 'data-find-retry': message.findRetryQuery, text: t('assist.find.retry'), disabled: findBusy || engine.isRunning() }));
      // #2932: 첫 화면 추천 답에는 글 아래에 '순간 추가' 단추를 먼저 붙인다.
      if (role === 'assistant' && !superseded && message.kind === 'text' && !message.state && message.recommendation && isHomeScreen(getContext().current)) {
        box.append(h('div', { class: 'lt-assist-quick-row' },
          h('button', { type: 'button', class: 'lt-assist-suggest-btn', 'data-open-write': '', text: t('assist.openWrite'), disabled: engine.isRunning() || findBusy || mapLayout.busy() })));
      }
      // #2912: 첫 화면 답에는 트리 고르기 단추를 함께 보인다(첫 화면 한계 안내 뒤 더 자세히 보려면 트리를 연다).
      if (role === 'assistant' && !superseded && message.kind === 'text' && !message.state && isHomeScreen(getContext().current)) {
        box.append(h('div', { class: 'lt-assist-quick-row' },
          h('button', { type: 'button', class: 'lt-assist-suggest-btn', 'data-pick-tree': '', text: t('assist.pickTree'), disabled: engine.isRunning() || findBusy || mapLayout.busy() })));
      }
    }
    return box;
  }

  // #2688: 첫 인사 빠른 답을 보일 수 있는지 — 사용자가 아직 아무 말도 하지 않았고, 첫 제안(tree_tidy)이 꺼지지 않았을 때만.
  function greetingQuickNow() {
    if (quickDismissed) return false;
    if (store.list().some((message) => message.role === 'user')) return false;
    const ctx = getContext();
    if (!ctx.treeId || !ctx.owned || !ctx.writable) return false;
    const entry = engine.suggestions().find((item) => item.feature.id === 'tree_tidy');
    return !!(entry && entry.availability.ok && !entry.availability.hidden);
  }

  function quickRow() {
    if (!greetingQuickNow()) return null;
    const ctx = getContext();
    const review = engine.suggestions().find((item) => item.feature.id === 'tree_review');
    return h('div', { class: 'lt-assist-quick-row', role: 'group', 'aria-label': t('assist.suggest.group') },
      h('button', { type: 'button', class: 'lt-assist-suggest-btn', 'data-quick-feature': 'tree_tidy', text: ctx.treeTitle ? t('assist.quick.tidy', { title: ctx.treeTitle }) : t('assist.suggest.tree.tidy') }),
      review && review.availability.ok && !review.availability.hidden
        ? h('button', { type: 'button', class: 'lt-assist-suggest-btn', 'data-quick-feature': 'tree_review', text: t('assist.quick.review') })
        : null,
      h('button', { type: 'button', class: 'lt-assist-suggest-btn', 'data-quick-feature': 'later', text: t('assist.quick.later') }));
  }

  function greeting(type = '') {
    const key = { translate: 'translate', help: 'help', quickadd: 'quickadd', tree: 'treeAsk', board: 'board', book: 'book', moment: 'moment' }[type];
    const ctx = getContext();
    const text = key ? t('assist.greeting.' + key) : (ctx.treeId && ctx.owned && ctx.writable ? t('assist.greeting.tree', { title: ctx.treeTitle || '' }) : t('assist.greeting.other'));
    const box = h('div', { class: 'lt-assist-greeting', 'data-kind': 'greeting' }, h('p', { text }));
    // #2688: 트리 정리 인사일 때만 첫 말 바로 아래 빠른 답을 붙인다.
    if (!key || type === 'tree') { const row = quickRow(); if (row) box.append(row); }
    return h('div', { class: 'lt-assist-msg', 'data-role': 'assistant' }, speakerNode(), box);
  }

  // #2613: 추천 칸 접기 — 키보드로 보낸 질문·추천 선택일 때만 '✦ 추천' 단추에 포커스를 옮긴다(테두리는 :focus-visible가 가른다).
  function foldSuggest({ keyboard = false } = {}) {
    if (!suggestOpen || isCompactSuggest()) return;
    suggestOpen = false;
    if (views.panel) renderView(views.panel);
    const toggle = views.panel?.composer?.suggestToggle;
    if (keyboard) toggle?.focus({ preventScroll: true });
    else if (toggle && document.activeElement === toggle) toggle.blur();
  }

  // 판을 다시 그려도 입력 중인 값과 확인 단계는 유지하되 다음 질문으로 넘기지 않는다.
  const toolNodes = new WeakMap();
  function pendingTool(offer) {
    if (!toolNodes.has(offer)) {
      const close = () => {
        closeMini({ restoreFocus: false });
        closePanel({ restoreFocus: false });
      };
      const finish = text => {
        if (!offer.current()) return;
        engine.dismissTool();
        if (text) store.add({ role: 'assistant', kind: 'text', text });
        else render();
      };
      toolNodes.set(offer, toolCard(offer, { h, t, close, finish }));
    }
    return toolNodes.get(offer);
  }

  function renderView(view, { features = null } = {}) {
    const messages = store.list();
    const card = view.composer && activeCard;
    const typed = view.composer && ['translate', 'help', 'quickadd', 'tree', 'board', 'book', 'moment'].includes(initialContent?.type || '') ? initialContent.type : '';
    const translate = typed === 'translate';
    const help = typed === 'help';
    const quickadd = typed === 'quickadd';
    const nodes = card ? [card.element] : [greeting(typed)];
    const context = getContext();
    const screened = context.screenContextEnabled === true;
    // 휴대폰에서 인사·추천 아래가 잘려도 안내는 질문 입력 전부터 읽을 수 있게 한다.
    if (view.composer) {
      const warn = screened && !card && (context.owned || document.querySelector('#community-panel[open] #community-moments-panel:not([hidden])'));
      const line = view.root.querySelector('[data-private-notice]');
      if (warn && !line) view.log.before(h('p', { class: 'lt-assist-privacy lt-assist-context', 'data-private-notice': '', text: t('assist.question.private') }));
      if (!warn) line?.remove();
    }
    if (!screened && view.composer && initialContent && !card) {
      const summary = t('assist.question.context', { title: initialContent.title || initialContent.id || '' });
      const preview = translate && initialContent.text ? ' · ' + initialContent.text.slice(0, 80) + (initialContent.text.length > 80 ? '…' : '') : '';
      nodes.push(h('details', { class: 'lt-assist-context' },
        h('summary', { text: summary + preview }),
        h('p', { text: initialContent.text || '' })));
    }
    // 이어지는 답 묶음의 첫 말에만 이름을 붙인다. 인사(greeting)가 첫 묶음의 시작이다.
    let previousRole = card ? null : 'assistant';
    for (let index = 0; index < messages.length; index += 1) {
      const message = messages[index];
      if (card && card.previous.has(message.id)) continue;
      if (message.question) {
        nodes.push(messageNode({ role: 'user', kind: 'text', text: message.question }));
        previousRole = 'user';
      }
      const role = message.role === 'user' ? 'user' : 'assistant';
      nodes.push(messageNode(message, { superseded: messages.slice(index + 1).some((later) => later.role === 'user'), showSpeaker: role === 'assistant' && previousRole !== 'assistant' }));
      previousRole = role;
    }
    const offer = !card && engine.proposal?.();
    if (offer) nodes.push(pendingTool(offer));
    const placement = !card && view.composer && mapLayout.card();
    if (placement) nodes.push(placement);
    view.log.replaceChildren(...nodes);
    if (view.composer) pendingOffer = card ? '' : (nodes[0]?.querySelector?.('button[data-quick-feature="tree_tidy"]') ? 'tree_tidy' : '');
    const busy = engine.isRunning() || mapLayout.busy();
    if (messages.length !== lastCount || busy || offer || placement) view.log.scrollTop = view.log.scrollHeight;
    if (view.composer) syncSuggestMode();
    else view.suggest.hidden = !!card;
    const treeEntry = typed === 'tree';
    const screenIds = typed === 'board' ? ['order', 'title', 'share'] : typed === 'book' ? ['first', 'chapter', 'moment'] : null;
    // 번역 판: 원문에 한글이 있으면 영어로, 없으면(영어 원문) 한국어로 묻는다.
    const englishId = /[\uAC00-\uD7A3]/.test(initialContent?.text || '') ? 'english' : 'korean';
    const quickIds = translate ? [englishId, 'tone', 'explain'] : help ? ['moment', 'tree', 'share'] : quickadd ? ['stage', 'tree', 'memo'] : screenIds;
    const quickPrefix = translate ? 'translate' : quickadd ? 'quickadd' : help ? 'help' : typed;
    const entries = quickIds && !treeEntry ? [] : engine.suggestions().filter((entry) => !features || features.includes(entry.feature.id));
    // #2502: 꺼진 스위치의 기능은 숨긴다(Let게 하지 않는다) — 말로 찾기가 대표 예.
    const visibleEntries = entries.filter((entry) => !entry.availability.hidden);
    let buttons = treeEntry ? [
      ...TREE_SUGGEST_FEATURES.map(([id, key]) => {
        const entry = entries.find((item) => item.feature.id === id);
        const button = h('button', { type: 'button', class: 'lt-assist-suggest-btn', 'data-feature': id, text: t(key) });
        if (busy || !entry || !entry.availability.ok) button.disabled = true;
        if (entry && !entry.availability.ok && entry.availability.reason) button.title = entry.availability.reason;
        return button;
      }),
      h('button', { type: 'button', class: 'lt-assist-suggest-btn', 'data-assist-question': t('assist.suggest.tree.branches'), text: t('assist.suggest.tree.branches'), disabled: busy }),
    ] : quickIds ? quickIds.map((id) => {
      const question = t('assist.suggest.' + quickPrefix + '.' + id);
      const attrs = { type: 'button', class: 'lt-assist-suggest-btn', 'data-assist-question': question, text: question, disabled: busy };
      if (quickadd && id === 'stage') attrs['data-assist-stage'] = 'true';
      return h('button', attrs);
    }) : visibleEntries.map(({ feature, availability }) => {
      const button = h('button', { type: 'button', class: 'lt-assist-suggest-btn', 'data-feature': feature.id, text: feature.label() });
      if (busy || !availability.ok) button.disabled = true;
      if (!availability.ok && availability.reason) button.title = availability.reason;
      return button;
    });
    // #2502: 기본·쉬운 추가·트리 판에는 말로 찾기 단추를 더하고, 순간 문맥이 있으면 '이 노래 다른 무대 찾기'를 맨 앞에 둔다.
    const findEntry = visibleEntries.find((entry) => entry.feature.id === 'find') || engine.suggestions().find((entry) => entry.feature.id === 'find');
    const findOk = !!(findEntry && findEntry.availability.ok && !findEntry.availability.hidden && (!features || features.includes('find')));
    if (findOk && !buttons.some((button) => button.dataset?.feature === 'find')) {
      buttons.push(h('button', { type: 'button', class: 'lt-assist-suggest-btn', 'data-feature': 'find', text: t('assist.suggest.find'), disabled: busy || findBusy }));
    }
    if (findOk && momentId) {
      buttons.unshift(h('button', { type: 'button', class: 'lt-assist-suggest-btn', 'data-find-other': 'true', text: t('assist.suggest.findOther'), disabled: busy || findBusy }));
    }
    // #2521 2단계 A: 분류 점검 단추는 스위치가 꺼져 있으면 숨긴다(꺼진 단추를 보여 주지 않는다).
    if (treeEntry) {
      const reviewEntry = entries.find((entry) => entry.feature.id === 'tree_review');
      if (reviewEntry?.availability.hidden) buttons = buttons.filter((button) => button.dataset?.feature !== 'tree_review');
    }
    const reasons = entries.filter((entry) => !entry.availability.ok && !entry.availability.hidden && (!treeEntry || ['tree_tidy', 'intro', 'tree_check', 'more_videos', 'tree_review'].includes(entry.feature.id))).map((entry) => entry.availability.reason);
    view.suggest.replaceChildren(...[
      view.suggestHead,
      h('div', { class: 'lt-assist-suggest-list' }, ...buttons),
      reasons.length ? h('p', { class: 'lt-assist-reason', text: [...new Set(reasons)].join(' ') }) : null
    ].filter(Boolean));
    view.composer?.sync();
  }

  function render() {
    if (views.panel && !views.panel.root.hidden) renderView(views.panel);
    if (views.mini && !views.mini.root.hidden) renderView(views.mini, { features: miniFeatures });
    lastCount = store.list().length;
  }

  // #2794: 390 반 화면 판이 화면 아래를 덮어도 주요 단추에 스크롤로 닿게, 판 위 화면을 내리는 여백을 둔다.
  let screenEnd = null;
  function ensureScreenEnd() {
    if (!screenEnd || !screenEnd.isConnected) {
      screenEnd = document.createElement('div');
      screenEnd.className = 'lt-assist-screen-end';
      screenEnd.setAttribute('aria-hidden', 'true');
      stage.append(screenEnd);
    }
    return screenEnd;
  }
  function syncScreenPan() {
    const view = views.panel;
    const root = document.documentElement;
    if (!view || view.root.hidden) return;
    root.style.setProperty('--lt-assist-stage-h', Math.round(stage.getBoundingClientRect().height) + 'px');
    if (view.root.parentElement === stage && isPhone()) ensureScreenEnd();
    // 판 높이는 CSS가 정한다(반 화면 = 화면 높이의 절반). 잰 값을 여백 높이로 넘겨 가린 부분까지 스크롤되게 한다.
    root.style.setProperty('--lt-assist-panel-h', Math.round(view.root.getBoundingClientRect().height) + 'px');
  }

  function applyMode() {
    const view = views.panel;
    if (!view || view.root.hidden) return;
    if (stage.scrollTop) stage.scrollTop = 0;
    const mode = isPhone() ? size : 'side';
    document.body.setAttribute('data-lt-assist', mode);
    view.root.dataset.mode = mode;
    const button = view.root.querySelector('.lt-assist-size');
    button.setAttribute('aria-pressed', String(mode === 'full'));
    button.setAttribute('aria-label', t(mode === 'full' ? 'assist.size.half' : 'assist.size.full'));
    view.root.setAttribute('aria-modal', 'false');
    syncScreenPan();
    syncViewport();
  }

  function syncViewport() {
    const panel = views.panel?.root;
    syncScreenPan();
    const viewport = globalThis.visualViewport;
    if (!panel || panel.hidden || !viewport) return;
    const rect = stage.getBoundingClientRect();
    const bottom = viewport.offsetTop + viewport.height;
    const inset = isPhone() && viewport.scale === 1 ? Math.max(0, rect.bottom - bottom) : 0;
    panel.toggleAttribute('data-keyboard', inset > 1);
    panel.style.setProperty('--lt-assist-vv-inset', `${inset}px`);
    panel.style.setProperty('--lt-assist-vv-height', `${Math.max(0, bottom - Math.max(rect.top, viewport.offsetTop))}px`);
    syncSuggestMode();
  }

  function setToggle(open) {
    toggleButton?.setAttribute('aria-expanded', String(open));
    toggleButton?.setAttribute('aria-pressed', String(open));
  }

  function openPanel({ from = null, initialContent: content, card, keyboardFocus, host = null } = {}) {
    if (activeCard?.busy()) return;
    closeMini({ restoreFocus: false });
    if (content === undefined && initialContent?.section) resetComposer();
    const view = ensure('panel');
    // 창 안 입구는 열린 창(dialog) 안에 판을 옮겨 붙인다 — 모달 창(top layer) 위에서도 판을 만질 수 있고 창은 그대로 남는다.
    if (host && view.root.parentElement !== host) host.append(view.root);
    else if (!host && view.root.parentElement !== stage) stage.append(view.root);
    if (content !== undefined) {
      suggestOpen = true;
      resetComposer();
      if (card) {
        activeCard = { ...card, previous: new Set(store.list().map(message => message.id)), previousSize: size };
        size = 'full';
      }
      initialContent = content ? Object.fromEntries(['type', 'id', 'title', 'text'].map((key) => [key, typeof content[key] === 'string' ? content[key] : ''])) : null;
      momentId = typeof content?.momentId === 'string' ? content.momentId : '';
      // #2794: 번역은 원문이 어디서 왔는지(kind)와 그 공개 항목(shareId)도 화면 문맥으로 읽는다.
      if (initialContent && getContext().screenContextEnabled) Object.assign(initialContent, { momentId, section: content.section, kind: content.kind, shareId: content.shareId });
    }
    opener = from || (document.activeElement && document.activeElement !== document.body ? document.activeElement : toggleButton);
    // #2688: 대화가 비어 있으면 접혀 있던 추천 목록도 펼친 채로 보인다.
    if (!store.list().length) suggestOpen = true;
    view.root.hidden = false;
    document.body.classList.add('lt-assist-open');
    applyMode();
    renderView(view);
    if (content) {
      // 첫 말부터 보이게 맨 위에서 시작한다. 문맥 줄까지 다 보이게 하는 높이는 assist.css가 맡는다(첫 말을 밀어 올리지 않는다).
      view.log.scrollTop = 0;
    }
    setToggle(true);
    // 마우스·터치로 열면 제목 테두리를 그리지 않고, 키보드로 열면 남긴다(테두리는 assist.css가 그린다).
    // 처음 여는 판은 여는 쪽이 재둔 방식을 넘기고, 그 뒤로는 이 모듈의 기록을 쓴다.
    const keyboardOpen = keyboardFocus ?? inputModality === 'keyboard';
    view.root.toggleAttribute('data-keyboard-focus', keyboardOpen);
    view.title.focus({ preventScroll: true, focusVisible: keyboardOpen });
  }

  function resetComposer() {
    mapLayout.dismiss();
    engine.dismissTool?.();
    if (activeCard) size = activeCard.previousSize;
    activeCard?.onClose();
    activeCard = null;
    quickDismissed = false;
    pendingOffer = '';
    draftRevision += 1;
    initialContent = null;
    const composer = views.panel?.composer;
    if (!composer) return;
    findMode = false;
    findBusy = false;
    momentId = '';
    composer.input.value = '';
    composer.input.placeholder = t('assist.question.placeholder');
    composer.notice.textContent = '';
    composer.sync();
  }

  function closePanel({ restoreFocus = true } = {}) {
    const view = views.panel;
    if (!view || view.root.hidden) return;
    if (activeCard?.busy()) return;
    if (activeCard) resetComposer();
    mapLayout.dismiss();
    engine.dismissTool?.();
    view.root.hidden = true;
    if (stage.scrollTop) stage.scrollTop = 0;
    document.body.classList.remove('lt-assist-open');
    document.body.removeAttribute('data-lt-assist');
    view.root.removeAttribute('data-keyboard-focus');
    setToggle(false);
    // 창에 붙였던 판은 닫을 때 원래 자리(#stage)로 돌려놓는다.
    if (view.root.parentElement !== stage) stage.append(view.root);
    try { onPanelClose?.(); } catch { /* 무시 */ }
    const target = opener?.isConnected && opener.getClientRects().length ? opener : toggleButton;
    opener = null;
    if (restoreFocus) target?.focus({ preventScroll: true });
  }

  function togglePanel(from, keyboardFocus) { if (views.panel && !views.panel.root.hidden) closePanel(); else openPanel({ from, keyboardFocus }); }

  // 단추 오른쪽에 자리가 있으면 그 옆에, 없으면(오른쪽 끝 단추) 단추 아래에 오른쪽 끝을 맞춰 단추 줄을 가리지 않게 연다.
  function placeMini(view, anchor) {
    const rect = anchor.getBoundingClientRect();
    const width = Math.min(360, globalThis.innerWidth - 16);
    const height = Math.min(440, globalThis.innerHeight - 16);
    const beside = globalThis.innerWidth - rect.right - 12 >= width;
    const left = beside ? rect.right + 12 : rect.right - width;
    const below = rect.bottom + 8 + height <= globalThis.innerHeight - 8;
    const top = beside ? rect.top : below ? rect.bottom + 8 : rect.top - 8 - height;
    view.root.style.setProperty('--lt-assist-mini-left', Math.round(Math.max(8, Math.min(left, globalThis.innerWidth - width - 8))) + 'px');
    view.root.style.setProperty('--lt-assist-mini-top', Math.round(Math.max(8, Math.min(top, globalThis.innerHeight - height - 8))) + 'px');
  }

  /** anchor 단추 옆에 작은 대화창을 연다. features: 이 자리에서 보일 제안(없으면 전부). */
  function openMini({ anchor, features = null, onExpand = null } = {}) {
    if (!anchor) return;
    closePanel({ restoreFocus: false });
    miniAnchor = anchor;
    miniFeatures = features;
    miniExpand = onExpand;
    const view = ensure('mini');
    view.root.hidden = false;
    placeMini(view, anchor);
    anchor.setAttribute('aria-expanded', 'true');
    renderView(view, { features });
    (view.suggest.querySelector('button:not(:disabled)') || view.title).focus({ preventScroll: true });
  }

  function closeMini({ restoreFocus = true } = {}) {
    const view = views.mini;
    if (!view || view.root.hidden) return;
    engine.dismissTool?.();
    view.root.hidden = true;
    miniAnchor?.setAttribute('aria-expanded', 'false');
    const anchor = miniAnchor;
    miniAnchor = null;
    if (restoreFocus && anchor?.isConnected) anchor.focus({ preventScroll: true });
  }

  /** '크게 보기': 같은 대화 그대로 도우미 판으로 이어 간다. 모달 창 안의 자리라면 그 창을 먼저 닫게 한다. */
  function expandMini() {
    const anchor = miniAnchor;
    closeMini({ restoreFocus: false });
    try { miniExpand?.(anchor); } catch { /* 무시 */ }
    openPanel({ from: anchor });
  }

  store.subscribe(render);
  engine.onChange(render);
  document.addEventListener('pointerdown', (event) => {
    inputModality = 'pointer';
  }, true);
  document.addEventListener('keydown', (event) => { if (event.key === 'Tab' || event.key === 'Enter' || event.key === ' ') inputModality = 'keyboard'; }, true);
  globalThis.matchMedia?.(PHONE)?.addEventListener?.('change', applyMode);
  globalThis.addEventListener?.('resize', syncViewport);
  globalThis.visualViewport?.addEventListener('resize', syncViewport);
  globalThis.visualViewport?.addEventListener('scroll', syncViewport);

  return {
    openPanel, closePanel, togglePanel, openMini, closeMini, expandMini, render, resetComposer,
    isPanelOpen: () => !!views.panel && !views.panel.root.hidden,
    isMiniOpen: () => !!views.mini && !views.mini.root.hidden,
    elements: () => ({ panel: views.panel?.root || null, mini: views.mini?.root || null })
  };
}
