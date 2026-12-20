import { t } from '../../i18n/index.mjs';
import { MSG } from '../../frame-messages.mjs';
import { youtubeIdFrom } from '../../youtube-id.mjs';
import { fetchVideoTitle } from '../../video-title.mjs';
// 첫 여정 페이지 스크립트 (#231 후속, 2026-11-09).
// public/v41/views/first-journey.html 안에 있던 인라인 모듈을 그대로 옮겼다.
// 조건·문구·id·순서·저장 키·lt41-* 메시지 변경 0. node에서 import할 수 있게
// window/document/location/history만 env로 받는다(기본값은 전역).
import {
  JOURNEY_EMOTIONS, JOURNEY_LAST_STEP, emptyJourneyDraft, journeyPreviewTitle, journeyNextPreviewTitle, journeyRestoreQuestion,
  journeyStepProblem, nextJourneyStep, previousJourneyStep,
  readJourneyDraft, persistJourneyDraft, finishJourneyDraft, discardFinishedJourneyDraft,
  clearJourneyDraft, normalizeJourneyDraft,
  journeyRouteHash, parseJourneyRoute,
} from '../../first-journey.mjs';
const emotionKeys = {'설렘': 'journey.emotionExcitement', '위로': 'journey.emotionComfort', '벅참': 'journey.emotionAwe', '그리움': 'journey.emotionLonging', '고마움': 'journey.emotionGratitude', '즐거움': 'journey.emotionJoy'};
const emotionLabel = (value) => Object.hasOwn(emotionKeys, value) ? t(emotionKeys[value]) : value;

export function createJourneyPage(env = {}) {
  const window = env.window ?? globalThis.window;
  const document = env.document ?? globalThis.document;
  const location = env.location ?? globalThis.location;
  const history = env.history ?? globalThis.history;
  const embedded = window.parent && window.parent !== window;
  const $ = id => document.getElementById(id);
  const params = new URLSearchParams(location.search);
  const newTreeMode = params.get('mode') === 'new';
  if (newTreeMode) { try { document.title = t('journey.pageTitleNewTree'); } catch {} }
  const storage = (() => { try { return window.localStorage; } catch { return null; } })();

  const COPY = {
    0: {eyebrow: t('journey.eyebrowSubject'), headline: t('journey.headlineSubject'), lead: t('journey.leadSubject')},
    1: {eyebrow: t('journey.eyebrowFirst'), headline: t('journey.headlineFirst'), lead: t('journey.leadFirst')},
    2: {eyebrow: t('journey.eyebrowMemory'), headline: t('journey.headlineMemory'), lead: t('journey.leadMemory')},
    3: {eyebrow: t('journey.eyebrowNext'), headline: t('journey.headlineNext'), lead: t('journey.leadNext')},
    4: {eyebrow: t('journey.eyebrowGrowth'), headline: t('journey.headlineConnected'), lead: t('journey.leadGrowth')},
  };
  const NEW_TREE_COPY = {eyebrow: t('journey.eyebrowNewTree'), headline: t('journey.headlineNewTree'), lead: t('journey.leadNewTree')};
  const BLOOM = {eyebrow: t('journey.eyebrowBloom'), headline: t('journey.headlineBloom'), lead: t('journey.leadBloom')};
  const CONNECTED = {eyebrow: t('journey.eyebrowConnected'), headline: t('journey.headlineConnected'), lead: t('journey.leadConnected')};
  const ROOTED = {eyebrow: t('journey.eyebrowRooted'), headline: t('journey.headlineRooted'), lead: t('journey.leadRooted')};

  const state = {
    draft: emptyJourneyDraft(),
    step: 0,
    phase: 'form',
    pending: false,
    titleWaiting: false,
    completed: false,
    saved: {treeId: '', momentId: ''},
  };
  let ready = false;
  // #2995: 영상 제목 요청은 저장 전에 잠깐 기다리고, 늦게 오면 저장 뒤 채운다.
  const titleWaitMs = Number.isFinite(env.titleWaitMs) ? Math.max(0, Math.min(2000, env.titleWaitMs)) : 2000;
  const pendingTitles = new Map();   // field -> {url, promise}
  const savedTitles = new Map();     // field -> {treeId, momentId, url, needsFill, sent}
  let sentDraft = null;

  const SAMPLE = {
    subject: '그날의 무대',
    url: 'https://www.youtube.com/watch?v=nqofkzQD19E',
    note: '우연히 보게 됐는데 하루 종일 이 장면이 생각났어.',
    emotion: '설렘',
    date: '2026-11-07',
    reason: '다시 봐도 그 표정이 오래 남아서',
    nextUrl: '',
    nextReason: '댓글을 따라 찾아봤어요',
  };
  // 단독 미리보기에서 단계별로 실제 화면과 같은 양의 입력을 채운다.
  function sampleForStep(step, phase) {
    if (step <= 0) return emptyJourneyDraft({clock: new Date('2026-11-07T00:00:00Z')});
    const draft = emptyJourneyDraft({subject: SAMPLE.subject, clock: new Date('2026-11-07T00:00:00Z')});
    draft.url = SAMPLE.url;
    if (step === 1) return draft;
    draft.note = SAMPLE.note;
    draft.reason = SAMPLE.reason;
    draft.emotion = SAMPLE.emotion;
    draft.date = SAMPLE.date;
    if (step === 2) return draft;
    draft.nextUrl = phase === 'skipped' ? '' : SAMPLE.nextUrl;
    draft.nextReason = SAMPLE.nextReason;
    draft.skipped = phase === 'skipped';
    return draft;
  }

  function snapshotDraft() {
    return normalizeJourneyDraft({...state.draft, step: state.step, savedTreeId: state.saved.treeId, savedMomentId: state.saved.momentId});
  }

  function persistDraft() {
    return persistJourneyDraft(storage, snapshotDraft(), {completed: state.completed});
  }

  function post(message) {
    if (embedded) window.parent.postMessage(message, location.origin);
  }

  // 단계 기록: 셸 안에서는 셸이 #journey/NN을 남기고 화면은 단계만 알려 준다.
  // 단독 미리보기에서는 이 화면이 같은 해시 규칙을 직접 기록해 뒤로가기를 검수할 수 있게 한다.
  function reportStep() {
    if (!embedded) return;
    post({type: MSG.journeyStep, step: state.step});
  }
  function syncHistory(mode = 'push') {
    if (embedded) return;
    const hash = journeyRouteHash(state.step);
    if (location.hash === hash) return;
    const depth = (Number(history.state?.lt41Journey) || 0) + (mode === 'push' ? 1 : 0);
    history[mode === 'replace' ? 'replaceState' : 'pushState']({lt41Journey: depth}, '', hash);
  }

  function setError(message = '') {
    $('error').textContent = message;
  }

  function scrollTop() {
    window.scrollTo({top: 0, behavior: 'auto'});
  }

  /* ---------- render ---------- */

  function renderSteps() {
    for (const item of $('steps').children) {
      const step = Number(item.dataset.step);
      item.classList.toggle('done', step < state.step);
      item.classList.toggle('step-link', step < state.step);
      if (step === state.step) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    }
    document.body.dataset.step = String(state.step);
    document.body.dataset.phase = state.phase;
  }

  function renderCopy() {
    const copy = state.phase === 'bloom' ? BLOOM : state.phase === 'connected' ? CONNECTED : state.step === 0 && newTreeMode ? NEW_TREE_COPY : state.step === 4 && state.draft.skipped ? ROOTED : COPY[state.step];
    $('eyebrow').textContent = copy.eyebrow;
    $('headline').innerHTML = copy.headline;
    $('lead').textContent = copy.lead;
    for (const pane of document.querySelectorAll('[data-pane]')) pane.hidden = Number(pane.dataset.pane) !== state.step || state.phase !== 'form';
    if (state.step === 4) $('finish-note').textContent = state.saved.momentId && state.draft.skipped
      ? t('journey.finishRooted')
      : t('journey.finishConnected');
  }

  function primaryLabel() {
    if (state.phase === 'bloom') return t('journey.actionNextBranch');
    if (state.phase === 'connected') return t('journey.actionGrowth');
    if (state.step === 0 && newTreeMode) return t('journey.actionNewTreeNext');
    return [t('journey.actionPlant'), t('journey.actionMemory'), t('journey.actionBloom'), t('journey.actionConnect'), t('journey.actionOpen')][state.step];
  }

  function renderActions() {
    const primary = $('primary');
    primary.textContent = state.titleWaiting ? t('journey.titleWaiting') : state.pending ? t('journey.saving') : primaryLabel();
    primary.disabled = state.pending || state.titleWaiting;
    $('skip').hidden = !(state.step === 3 && state.phase === 'form');
    const canGoBack = state.step > 0 && state.phase === 'form' && !state.saved.treeId;
    $('back').hidden = !canGoBack;
    $('form').elements.subject.disabled = !!state.saved.treeId;
  }

  function card({no, kicker, title, note, meta = '', url = '', bloom = false}) {
    const article = document.createElement('article');
    article.className = 'moment-card' + (no === '01' ? ' first' : '') + (bloom ? ' bloom' : '');
    const index = document.createElement('span');
    index.className = 'no';
    index.textContent = no;
    const head = document.createElement('span');
    head.className = 'kicker';
    head.textContent = kicker;
    const name = document.createElement('strong');
    name.textContent = title;
    article.append(index, head);
    if (url) {
      const host = document.createElement('div');
      host.className = 'media-host';
      host.innerHTML = window.LTMedia?.markup(url, title) || '';
      if (!host.innerHTML.trim()) {
        const mark = document.createElement('span');
        mark.className = 'seed-mark';
        mark.textContent = '✦';
        host.append(mark);
      }
      article.append(host);
    }
    article.append(name);
    if (note) {
      const body = document.createElement('p');
      body.textContent = note;
      article.append(body);
    }
    if (meta) {
      const small = document.createElement('p');
      small.className = 'meta';
      small.textContent = meta;
      article.append(small);
    }
    return article;
  }

  function slot(text) {
    const div = document.createElement('div');
    div.className = 'slot';
    div.textContent = text;
    return div;
  }

  function renderGrow() {
    const stage = $('grow-stage');
    stage.replaceChildren();
    const draft = state.draft;
    const subject = draft.subject.trim();
    const firstTitle = journeyPreviewTitle(draft);
    const firstNote = draft.reason.trim() || draft.note.trim();
    const hasFirst = draft.url.trim() !== '';
    const hasNext = draft.nextUrl.trim() !== '';
    const bloom = state.phase === 'bloom';
    const connected = state.phase === 'connected' || state.step === 4;
    $('grow-kicker').textContent = state.step === 0 ? t(newTreeMode ? 'journey.growPreviewNew' : 'journey.growPreview') : (subject ? t('journey.growNamed', {subject}) : t('journey.growPreview'));
    $('grow-count').textContent = hasFirst ? (hasNext ? t('journey.growTwo') : t('journey.growOne')) : t('journey.growNone');

    if (!hasFirst) {
      const seed = document.createElement('div');
      seed.className = 'seed';
      const mark = document.createElement('b');
      mark.textContent = '✦';
      const line = document.createElement('p');
      line.textContent = subject ? t('journey.growWaiting', {subject}) : t('journey.growSeed');
      seed.append(mark, line);
      stage.append(seed);
      $('grow-note').textContent = t('journey.growInitial');
      return;
    }

    const meta = [emotionLabel(draft.emotion), draft.date].filter(Boolean).join(' · ');
    stage.append(card({no: '01', kicker: t('journey.stepFirst'), title: firstTitle, note: firstNote, meta: connected ? meta : '', url: draft.url, bloom}));
    if (bloom) {
      const badge = document.createElement('div');
      badge.className = 'badge';
      badge.textContent = t('journey.badgeBloom');
      stage.append(badge);
    }
    if (hasNext || state.step >= 3) {
      const branch = document.createElement('span');
      branch.className = 'branch';
      branch.textContent = '↓';
      branch.setAttribute('aria-hidden', 'true');
      stage.append(branch);
    }
    if (hasNext) {
      stage.append(card({
        no: '02', kicker: t('journey.nextMoment'), title: journeyNextPreviewTitle(draft),
        note: draft.nextReason, meta: connected ? t('journey.growReason', {reason: draft.nextReason || t('journey.reasonEmpty') }) : '', url: draft.nextUrl,
      }));
      if (connected && !draft.skipped) {
        const badge = document.createElement('div');
        badge.className = 'badge';
        badge.textContent = t('journey.badgeConnected');
        stage.append(badge);
      }
    } else if (state.step >= 3) {
      stage.append(slot(draft.skipped ? t('journey.growSlotLater') : t('journey.growSlot')));
    }
    $('grow-note').textContent = state.step === 4
      ? t('journey.growPath')
      : t('journey.growChain');
  }

  function render() {
    renderSteps();
    renderCopy();
    renderActions();
    renderGrow();
    if (!ready) return;
    if (embedded) reportStep();
    else syncHistory();
  }

  // 뒤로가기·앞으로가기로 들어온 단계는 입력값을 그대로 두고 그 단계만 다시 보여 준다.
  function goToStep(value) {
    readForm();
    state.phase = 'form';
    state.step = Math.min(JOURNEY_LAST_STEP, Math.max(0, Number.parseInt(value, 10) || 0));
    setError('');
    persistDraft();
    render();
    scrollTop();
    focusStep();
  }

  /* ---------- form binding ---------- */

  function buildEmotions() {
    const host = $('emotions');
    for (const emotion of JOURNEY_EMOTIONS) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'chip';
      button.dataset.emotion = emotion;
      button.textContent = emotionLabel(emotion);
      button.setAttribute('aria-pressed', String(state.draft.emotion === emotion));
      button.onclick = () => {
        state.draft.emotion = emotion;
        for (const chip of host.children) chip.setAttribute('aria-pressed', String(chip === button));
        setError('');
        persistDraft();
        renderGrow();
      };
      host.append(button);
    }
  }

  function paintVisibility() {
    const value = state.draft.visibility === 'public' ? 'public' : 'private';
    for (const name of ['public', 'private']) {
      const button = $(name === 'public' ? 'visibility-public' : 'visibility-private');
      if (button) button.setAttribute('aria-checked', String(name === value));
    }
  }

  function setVisibility(value) {
    state.draft.visibility = value === 'public' ? 'public' : 'private';
    setError('');
    persistDraft();
    paintVisibility();
  }

  function fillForm() {
    const form = $('form');
    form.elements.subject.value = state.draft.subject;
    form.elements.url.value = state.draft.url;
    form.elements.note.value = state.draft.note;
    form.elements.date.value = state.draft.date;
    form.elements.reason.value = state.draft.reason;
    form.elements.nextUrl.value = state.draft.nextUrl;
    form.elements.nextReason.value = state.draft.nextReason;
    for (const chip of $('emotions').children) chip.setAttribute('aria-pressed', String(chip.dataset.emotion === state.draft.emotion));
    paintVisibility();
    renderMedia();
  }

  function readForm() {
    const form = $('form');
    state.draft.subject = form.elements.subject.value;
    state.draft.url = form.elements.url.value;
    state.draft.note = form.elements.note.value;
    state.draft.date = form.elements.date.value;
    state.draft.reason = form.elements.reason.value;
    state.draft.nextUrl = form.elements.nextUrl.value;
    state.draft.nextReason = form.elements.nextReason.value;
  }

  function confirmMarkup(host, url, title) {
    host.replaceChildren();
    if (!url || !window.LTMedia) return;
    const wrap = document.createElement('div');
    wrap.className = 'url-confirm';
    const media = document.createElement('div');
    // 왼쪽은 링크를 읽었다는 확인만 — 큰 미리보기·재생·원본 링크는 오른쪽 카드가 맡는다.
    media.innerHTML = window.LTMedia.markup(url, title, null, '', null, null, {compact: true});
    const line = document.createElement('span');
    line.className = 'url-confirm-title';
    line.textContent = title;
    wrap.append(media, line);
    host.append(wrap);
  }
  function renderMedia() {
    confirmMarkup($('url-preview'), state.draft.url.trim(), journeyPreviewTitle(state.draft));
    confirmMarkup($('next-preview'), state.draft.nextUrl.trim(), journeyNextPreviewTitle(state.draft));
  }
  function titleFieldValue(field) {
    return field === 'nextUrl' ? state.draft.nextUrl : state.draft.url;
  }
  function titleForField(field, url) {
    if (titleFieldValue(field) !== url) return '';
    const value = field === 'nextUrl' ? state.draft.nextMediaTitle : state.draft.mediaTitle;
    const title = typeof value === 'string' ? value.trim() : '';
    // #2995: 초안에 제목 칸이 없던 시절 undefined를 String()으로 읽어 'undefined' 제목을 저장하던 자리다.
    return /^(undefined|null)$/i.test(title) ? '' : title;
  }
  // #2995: 저장 뒤 제목이 도착하면 그 순간을 자동 제목에서 실제 제목으로 채워 달라고 셸에 알린다.
  function fillSavedTitle(field, url, title) {
    const saved = savedTitles.get(field);
    if (!saved || !saved.needsFill || saved.sent || saved.url !== url) return;
    const text = String(title || '').trim();
    if (!text) return;
    saved.sent = true;
    post({type: MSG.journeyTitle, treeId: saved.treeId, momentId: saved.momentId, url: saved.url, mediaMetadata: {title: text}});
  }
  // oEmbed 영상 제목이 오면 자동 제목으로 쓴다. 못 받으면 빈 값으로 두고 안내 문구를 띄우지 않는다.
  function fillVideoTitle(field) {
    const url = titleFieldValue(field);
    const id = youtubeIdFrom ? youtubeIdFrom(url) : null;
    if (!id || typeof window.fetch !== 'function') return null;
    const existing = pendingTitles.get(field);
    if (existing && existing.url === url) return existing.promise;
    const entry = {url, promise: null};
    entry.promise = (async () => {
      try {
        const title = await fetchVideoTitle(id, (...args) => window.fetch(...args));
        if (!title) return '';
        if (titleFieldValue(field) === url) {
          if (field === 'nextUrl') state.draft.nextMediaTitle = title;
          else state.draft.mediaTitle = title;
          persistDraft(); renderMedia(); renderGrow();
        }
        fillSavedTitle(field, url, title);
        return title;
      } catch { return ''; }
      finally { if (pendingTitles.get(field) === entry) pendingTitles.delete(field); }
    })();
    pendingTitles.set(field, entry);
    return entry.promise;
  }
  function needsTitleWait(field) {
    const url = titleFieldValue(field);
    if (!youtubeIdFrom || !youtubeIdFrom(url) || typeof window.fetch !== 'function') return false;
    return titleForField(field, url) === '';
  }
  // 저장 전에 제목 요청을 잠깐(최대 titleWaitMs) 기다린다. 늦게 오면 저장 뒤 채움 길로 이어진다.
  function waitForTitle(field) {
    const running = fillVideoTitle(field);
    if (!running || titleWaitMs <= 0) return Promise.resolve('');
    return new Promise(resolve => {
      const timer = setTimeout(() => resolve(''), titleWaitMs);
      running.then(title => { clearTimeout(timer); resolve(title || ''); }, () => { clearTimeout(timer); resolve(''); });
    });
  }
  function armSavedTitle(field) {
    const saved = savedTitles.get(field);
    if (!saved || !saved.needsFill || saved.sent) return;
    const title = titleForField(field, saved.url);
    if (title) { fillSavedTitle(field, saved.url, title); return; }
    if (titleFieldValue(field) === saved.url) void fillVideoTitle(field);
  }

  for (const field of ['subject', 'url', 'note', 'date', 'reason', 'nextUrl', 'nextReason']) {
    const element = document.querySelector(`[name="${field}"]`);
    element.addEventListener('input', () => {
      readForm();
      setError('');
      persistDraft();
      if (field === 'url' || field === 'note' || field === 'nextUrl') renderMedia();
      if (field === 'url' || field === 'nextUrl') void fillVideoTitle(field);
      renderGrow();
    });
  }
  const publicButton = $('visibility-public');
  if (publicButton) publicButton.onclick = () => setVisibility('public');
  const privateButton = $('visibility-private');
  if (privateButton) privateButton.onclick = () => setVisibility('private');

  /* ---------- save ---------- */

  function applyResult(result) {
    state.pending = false;
    state.titleWaiting = false;
    if (!result?.ok) {
      sentDraft = null;
      setError(result?.message || t('journey.saveError'));
      renderActions();
      return false;
    }
    const draft = sentDraft || snapshotDraft();
    const treeId = result.treeId || state.saved.treeId;
    const firstId = result.firstMomentId || state.saved.firstMomentId || state.saved.momentId;
    const secondId = result.connected ? (result.momentId || state.saved.secondMomentId || '') : (state.saved.secondMomentId || '');
    state.saved = {treeId, momentId: firstId, firstMomentId: firstId, secondMomentId: secondId};
    if (firstId && (!savedTitles.has('url') || savedTitles.get('url').momentId !== firstId)) {
      savedTitles.set('url', {treeId, momentId: firstId, url: draft.url, needsFill: !String(draft.mediaTitle || '').trim() && !!youtubeIdFrom?.(draft.url), sent: false});
    }
    if (result.connected && result.momentId && result.momentId !== firstId) {
      const old = savedTitles.get('nextUrl');
      if (!old || old.momentId !== result.momentId) {
        savedTitles.set('nextUrl', {treeId, momentId: result.momentId, url: draft.nextUrl, needsFill: !String(draft.nextMediaTitle || '').trim() && !!youtubeIdFrom?.(draft.nextUrl), sent: false});
      }
    }
    sentDraft = null;
    persistDraft();
    armSavedTitle('url');
    armSavedTitle('nextUrl');
    return true;
  }

  function sendSave() {
    const draft = snapshotDraft();
    sentDraft = draft;
    post({type: MSG.journeySave, draft});
  }

  function requestSave() {
    if (state.pending) return;
    state.pending = true;
    state.titleWaiting = false;
    setError('');
    if (!embedded) {
      renderActions();
      const draft = snapshotDraft();
      setTimeout(() => {
        const treeId = state.saved.treeId || 'preview-tree';
        const momentId = state.saved.momentId || 'preview-moment';
        if (state.step === 2) {
          state.saved = {treeId, momentId};
          persistDraft();
          state.phase = 'bloom';
        } else {
          state.saved = {treeId, momentId};
          state.draft.skipped = draft.skipped;
          persistDraft();
          state.phase = 'connected';
        }
        state.pending = false;
        render();
        scrollTop();
      }, 0);
      return;
    }
    // #2995: 저장 대상 영상의 제목이 아직 없으면 제목 요청을 잠깐 기다린다.
    const fields = state.step === 2 ? ['url'] : state.step === 3 ? ['nextUrl'] : [];
    const waiting = fields.filter(needsTitleWait);
    if (waiting.length) {
      state.titleWaiting = true;
      renderActions();
      void Promise.all(waiting.map(waitForTitle)).then(() => {
        state.titleWaiting = false;
        if (!state.pending) return;
        renderActions();
        sendSave();
      });
      return;
    }
    renderActions();
    sendSave();
  }

  window.addEventListener('message', event => {
    if (event.origin !== location.origin || event.source !== window.parent) return;
    if (event.data?.type === MSG.journeyGoto) { goToStep(event.data.step); return; }
    if (event.data?.type !== MSG.journeyResult) return;
    if (!applyResult(event.data)) return;
    state.phase = state.step === 2 ? 'bloom' : 'connected';
    render();
    scrollTop();
  });

  /* ---------- step flow ---------- */

  $('form').addEventListener('submit', event => {
    event.preventDefault();
    if (state.pending) return;
    readForm();
    if (state.phase === 'bloom') { state.phase = 'form'; state.step = 3; persistDraft(); render(); scrollTop(); return; }
    if (state.phase === 'connected') { state.phase = 'form'; state.step = 4; persistDraft(); render(); scrollTop(); return; }
    if (state.step === 2 || state.step === 3) {
      const problem = journeyStepProblem(state.step, state.draft);
      if (problem) { setError(problem); return; }
      requestSave();
      return;
    }
    if (state.step === 4) {
      state.completed = true;
      finishJourneyDraft(storage);
      if (embedded) post({type: MSG.journeyOpenBook, treeId: state.saved.treeId, firstMomentId: state.saved.momentId});
      return;
    }
    const problem = journeyStepProblem(state.step, state.draft);
    if (problem) { setError(problem); return; }
    state.step = nextJourneyStep(state.step);
    persistDraft();
    render();
    scrollTop();
    focusStep();
  });

  $('back').onclick = () => {
    if (state.saved.treeId) return;
    readForm();
    state.step = previousJourneyStep(state.step);
    setError('');
    persistDraft();
    render();
    scrollTop();
    focusStep();
  };

  $('skip').onclick = () => {
    state.draft.skipped = true;
    setError('');
    state.step = 4;
    persistDraft();
    render();
    scrollTop();
  };

  // 단계 탭도 같은 기록 규칙을 따른다. 이미 지나온 단계로만 돌아가고, 그 기록을 새로 남긴다.
  $('steps').addEventListener('click', event => {
    const item = event.target.closest('li[data-step]');
    if (!item || state.pending || state.phase !== 'form') return;
    const step = Number(item.dataset.step);
    if (step >= state.step) return;
    goToStep(step);
  });

  $('close').onclick = () => {
    if (!state.completed) { readForm(); persistDraft(); }
    if (embedded) { post({type: MSG.journeyClose}); return; }
    // 단독 미리보기에서는 닫기가 곷 첫 화면으로 돌아간다(단계 기록은 뒤로가기용으로 남긴다).
    location.assign('/v41/');
  };

  function focusStep() {
    const target = {0: $('subject'), 1: $('url'), 2: $('reason'), 3: $('next-url'), 4: $('primary')}[state.step];
    queueMicrotask(() => target?.focus());
  }

  /* ---------- start ---------- */

  function startFresh(subject = '') {
    state.draft = emptyJourneyDraft({subject});
    state.saved = {treeId: '', momentId: ''};
    state.phase = 'form';
    state.step = 0;
    state.completed = false;
    $('restore').hidden = true;
    fillForm();
    render();
  }

  function restoreDraft(draft) {
    state.draft = normalizeJourneyDraft(draft);
    state.saved = {treeId: state.draft.savedTreeId, momentId: state.draft.savedMomentId};
    state.phase = 'form';
    state.step = state.saved.treeId ? Math.max(3, state.draft.step) : state.draft.step;
    state.completed = false;
    $('restore').hidden = true;
    fillForm();
    render();
  }

  window.addEventListener('popstate', () => {
    if (embedded) return;
    const route = parseJourneyRoute(location.hash);
    if (route) goToStep(route.step);
  });

  function boot() {
    discardFinishedJourneyDraft(storage);
    buildEmotions();
    fillForm();
    render();
    const seeded = params.get('subject') || '';
    if (embedded) {
      const stored = readJourneyDraft(storage);
      // 새로고침·직접 주소: #journey/NN의 단계로 열고, 임시 보관값이 없으면 00으로 간다.
      const routeStep = Number.parseInt(params.get('step') || '', 10);
      if (Number.isFinite(routeStep)) {
        if (stored) restoreDraft(stored);
        else startFresh(seeded);
        state.step = stored
          ? Math.min(JOURNEY_LAST_STEP, Math.max(state.saved.treeId ? 3 : 0, Math.min(JOURNEY_LAST_STEP, Math.max(0, routeStep))))
          : 0;
        persistDraft();
        render();
        focusStep();
        return;
      }
      if (stored && journeyRestoreQuestion(stored)) {
        $('restore-question').textContent = journeyRestoreQuestion(stored);
        $('restore').hidden = false;
        $('restore-yes').onclick = () => restoreDraft(stored);
        $('restore-no').onclick = () => { clearJourneyDraft(storage); startFresh(seeded); };
        // #2645: 버리기는 씨앗(?subject=)까지 비운다 — 새로 시작 뒤 닫아도 씨앗 이름으로 초안이 다시 저장되지 않게.
        if ($('restore-discard')) $('restore-discard').onclick = () => { clearJourneyDraft(storage); startFresh(''); };
        if (seeded) { state.draft.subject = seeded; fillForm(); render(); }
        return;
      }
      startFresh(seeded);
      return;
    }
    // 저장소 밖 단독 미리보기: #journey/NN 또는 ?step=NN으로 단계 화면을 연다.
    const hashRoute = parseJourneyRoute(location.hash);
    const step = hashRoute ? hashRoute.step : Number.parseInt(params.get('step') || '', 10);
    if (hashRoute && !readJourneyDraft(storage)) {
      // 임시 보관값이 없으면 #journey/NN이어도 00부터 시작한다.
      startFresh(seeded);
      render();
      return;
    }
    if (Number.isFinite(step)) {
      const phase = params.get('phase') || 'form';
      const stored = readJourneyDraft(storage);
      const draft = normalizeJourneyDraft(stored || sampleForStep(step, phase));
      if (!stored) {
        draft.savedTreeId = step >= 2 ? 'preview-tree' : '';
        draft.savedMomentId = step >= 2 ? 'preview-moment' : '';
      }
      state.draft = draft;
      state.saved = {treeId: draft.savedTreeId, momentId: draft.savedMomentId};
      state.step = Math.min(4, Math.max(0, step));
      state.phase = stored ? 'form' : ['bloom', 'connected'].includes(phase) ? phase : 'form';
      fillForm();
      render();
      return;
    }
    startFresh(seeded);
  }

  boot();
  if (!embedded) {
    if (parseJourneyRoute(location.hash)) syncHistory('replace');
    else history.replaceState({lt41Journey: 0}, '', '#journey/00');
  }
  ready = true;
  reportStep();

  // 닫기·새로고침 때도 입력을 잃지 않는다. 저장을 마친 뒤에는 완료 플래그가
  // pagehide·visibilitychange의 늦은 저장을 막아 지운 임시값이 되살아나지 않는다.
  function saveDraftBeforeLeave() {
    if (state.completed) return;
    try { readForm(); persistDraft(); } catch {}
  }
  window.addEventListener('pagehide', saveDraftBeforeLeave);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveDraftBeforeLeave(); });

  return {state, render, goToStep, boot, startFresh, restoreDraft, readForm, syncHistory, reportStep};
}
