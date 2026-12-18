// #2237 단계 3 — 길 고정·길 막대·의도 입력·길 재생 칸. tree.js가 화면 상태를 넘겨 주면 이 모듈이 DOM과 흐름을 맡는다.
// 고정한 길은 바깥 여백을 눌러도 풀리지 않고, 길 막대의 ×나 Esc로만 풀린다. 저장은 셸에 부탁만 하고(MSG.pathSave) 셸이 기존 작업 공간 길로 저장한다.
// 길은 내 트리(쓰기 가능)에서만 만들 수 있고, 방문·공유·읽기 전용에서는 '이 길 재생'만 된다(저장·지우기 없음).
import { t } from '/v41/i18n/index.mjs';
import { EMOTIONS } from '/v41/domain.mjs';
import { MSG, isShellMessage } from '/v41/frame-messages.mjs';
import { chainIds, livePathIds, pathDisplayTitle, playItems } from './tree-path.mjs';
import { createPathPlayer } from './tree-path-player.mjs';

const FLOW_STEP_MS = 220; // 지금 재생 중인 카드로 빛이 흐를 때 가지 하나마다 늦추는 시간

export function createTreePaths(ctx) {
  const { $, data, state, findMoment, titleMain, dateText, describe, canWrite, timed } = ctx;
  const el = (tag, cls, text) => { const node = document.createElement(tag); if (cls) node.className = cls; if (text != null) node.textContent = text; return node; };
  const bar = $('treePathBar'), chips = $('treePathChips'), main = $('treePathMain'), form = $('treePathForm'), statusEl = $('treePathStatus');
  const chipsRow = $('treePathChips')?.parentElement;
  const chipsPrev = $('treePathChipsPrev'), chipsNext = $('treePathChipsNext');
  const layoutEl = document.querySelector('.ts-layout'), playEl = $('treePlay'), pinBtn = $('treeDetailPin');
  const origin = location.origin;
  const nodes = () => state.nodes;

  let pinned = null;     // { target, momentIds, pathId, title, reflection, emotion, mode: 'form'|'view', transient }
  let play = null;       // { player, items, index }
  let saving = false, deleting = false, confirming = false;
  let notice = '';
  let skipShown = false; // 건너뛴 칸 안내는 다음 순간으로 넘어간 뒤에도 남긴다(다음 순간이 시작되면 지운다)
  let flow = null;       // { from, to } 지금 재생 중인 카드로 빛이 흐르는 구간
  let current = null;    // 판에 열린 순간

  const paths = () => (Array.isArray(data.paths) ? data.paths : []);
  const labelOf = (path, i) => pathDisplayTitle(path.title) || t('tree.path.untitled', { n: i + 1 });
  let noticeTimer = 0;
  // fade: 성공 안내는 4초 뒤 사라진다(길 막대를 낮게 둔다). 실패 안내는 남는다.
  const setNotice = (text, { fade = false } = {}) => {
    clearTimeout(noticeTimer);
    notice = text || '';
    statusEl.textContent = notice;
    if (fade && notice) noticeTimer = setTimeout(() => { if (notice === text) { notice = ''; renderBar(); } }, 4000);
  };
  // 고정 완료 알림은 길 띠 안 한 줄로 몇 초 띄운다 — 떠 있는 알약은 어느 자리에서도 단추·글을 덮을 수 있다.

  /* ── 글자(ko·en 사전) ── */
  function paintWords() {
    bar.setAttribute('aria-label', t('tree.path.bar'));
    chips.setAttribute('aria-label', t('tree.path.chips'));
    chipsPrev?.setAttribute('aria-label', t('tree.path.chipsPrev'));
    chipsNext?.setAttribute('aria-label', t('tree.path.chipsNext'));
    $('treePathPlay').textContent = t('tree.path.play');
    $('treePathDelete').textContent = t('tree.path.delete');
    $('treePathClose').setAttribute('aria-label', t('tree.path.release'));
    $('treePathConfirmText').textContent = t('tree.path.deleteSure');
    $('treePathConfirmYes').textContent = t('tree.path.deleteYes');
    $('treePathConfirmNo').textContent = t('tree.path.deleteNo');
    $('treePathTitleLabel').textContent = t('tree.path.formTitle');
    $('treePathReflectionLabel').textContent = t('tree.path.formReflection');
    $('treePathEmotionLabel').textContent = t('tree.path.formEmotion');
    $('treePathTitleInput').placeholder = t('tree.path.formTitleHint');
    $('treePathReflectionInput').placeholder = t('tree.path.formReflectionHint');
    $('treePathSubmit').textContent = t('tree.path.save');
    $('treePathCancel').textContent = t('tree.path.cancel');
    const select = $('treePathEmotion');
    select.replaceChildren(Object.assign(el('option', '', t('tree.path.emotionNone')), { value: '' }), ...EMOTIONS.map((emotion) => Object.assign(el('option', '', t(emotion)), { value: emotion })));
    $('treePlayClose').setAttribute('aria-label', t('tree.play.close'));
    $('treePlayPrev').textContent = t('tree.play.prev');
    $('treePlayNext').textContent = t('tree.play.next');
    $('treePlayRestart').textContent = t('tree.play.restart');
    $('treePlayNoEndText').textContent = t('tree.play.noEndHint');
    $('treePlaySetRange').textContent = t('tree.play.setRange');
    $('treePlayRetry').textContent = t('tree.play.retry');
    $('treePlayList').setAttribute('aria-label', t('tree.play.list'));
    paintToggle(play?.player?.playing ? 'playing' : 'paused');
    renderPinButton();
  }
  function paintToggle(stateName) { $('treePlayToggle').textContent = stateName === 'playing' ? t('tree.play.pause') : t('tree.play.resume'); }

  /* ── 판의 '이 길 고정'(내 트리) / '이 길 재생'(읽기 전용) 단추 ── */
  function renderPinButton() {
    const show = !!current && !pinned && !!nodes()?.has(String(current.id));
    pinBtn.hidden = !show;
    if (!show) return;
    const own = canWrite();
    pinBtn.textContent = t(own ? 'tree.path.pin' : 'tree.path.playThis');
    pinBtn.setAttribute('aria-label', t(own ? 'tree.path.pinAria' : 'tree.path.playThisAria'));
    pinBtn.dataset.mode = own ? 'pin' : 'play';
  }

  /* ── 길 막대 ── */
  function renderBar() {
    const list = paths();
    const visible = list.length > 0 || !!pinned || !!notice;
    bar.hidden = !visible;
    chips.hidden = list.length === 0;
    // 대표 결정 12-12: 길 개수에 제한이 없으므로 칩 줄은 가로 스크롤로 넘기고, 최근 만든 길이 먼저 오게 보인다(저장 순서는 그대로).
    const newestFirst = list.map((path, i) => ({ path, i })).sort((a, b) => {
      const ka = String(a.path.createdAt || a.path.updatedAt || ''), kb = String(b.path.createdAt || b.path.updatedAt || '');
      return ka === kb ? b.i - a.i : (ka < kb ? 1 : -1);
    });
    chips.replaceChildren(...newestFirst.map(({ path, i }) => {
      const live = livePathIds(path, nodes());
      const chip = el('button', 'ts-path-chip', labelOf(path, i) + ' · ' + live.length);
      chip.type = 'button';
      chip.dataset.pathId = path.id;
      chip.setAttribute('aria-pressed', String(pinned?.pathId === path.id));
      chip.disabled = live.length === 0;
      return chip;
    }));
    // #2640: 칩이 넘칠 때만 양끝 흐림과 화살표를 보인다 — 화살표는 칩 줄 옆 칸에 있어 칩을 가리지 않는다.
    const paintChipsOverflow = () => {
      const max = chips.scrollWidth - chips.clientWidth;
      const atStart = chips.scrollLeft <= 1;
      const atEnd = max <= 1 || chips.scrollLeft >= max - 1;
      const overflow = max > 1;
      if (chipsRow) chipsRow.hidden = list.length === 0;
      chips.hidden = list.length === 0;
      if (chipsPrev) { chipsPrev.hidden = !overflow || atStart; chipsPrev.disabled = atStart; }
      if (chipsNext) { chipsNext.hidden = !overflow || atEnd; chipsNext.disabled = atEnd; }
      chips.dataset.fade = !overflow ? 'none' : (atStart ? 'right' : atEnd ? 'left' : 'both');
    };
    requestAnimationFrame(paintChipsOverflow);
    const viewing = !!pinned && pinned.mode === 'view';
    bar.dataset.view = pinned ? pinned.mode : 'list';
    main.hidden = !viewing;
    form.hidden = !(pinned && pinned.mode === 'form');
    if (viewing) {
      const own = canWrite() && !!pinned.pathId && !pinned.transient;
      $('treePathTitle').textContent = pinned.title || (pinned.pathId ? t('tree.path.untitledPinned') : t('tree.path.transient'));
      // 알약이 이름을 보여 주면 아래 제목 줄은 빼서 같은 말이 두 번 나오지 않게 한다.
      $('treePathTitle').hidden = !!pinned.pathId && list.some((path) => path.id === pinned.pathId);
      $('treePathMeta').textContent = [t('tree.path.count', { count: pinned.momentIds.length }), pinned.emotion ? t(pinned.emotion) : ''].filter(Boolean).join(' · ');
      const reflection = $('treePathReflection');
      reflection.textContent = pinned.reflection || '';
      reflection.hidden = !pinned.reflection;
      reflection.classList.remove('is-expanded');
      $('treePathDelete').hidden = !own || confirming;
      $('treePathPlay').hidden = confirming;
      $('treePathClose').hidden = confirming;
      $('treePathConfirm').hidden = !confirming;
    }
    statusEl.hidden = !notice;
    statusEl.textContent = notice;
  }

  function relight() { state.pinTarget = pinned ? pinned.target : null; ctx.relight(); }

  /* ── 고정·풀기 ── */
  function beginForm(target) {
    pinned = { target, momentIds: chainIds(target, nodes()), pathId: '', title: '', reflection: '', emotion: '', mode: 'form', transient: false };
    saving = false; confirming = false;
    setNotice('');
    $('treePathTitleInput').value = ''; $('treePathReflectionInput').value = ''; $('treePathEmotion').value = '';
    setFormBusy(false);
    renderPinButton(); renderBar(); relight();
    $('treePathTitleInput').focus({ preventScroll: true });
  }
  function pinTransient(target) {
    pinned = { target, momentIds: chainIds(target, nodes()), pathId: '', title: '', reflection: '', emotion: '', mode: 'view', transient: true };
    setNotice('');
    renderPinButton(); renderBar(); relight();
    openPlay();
  }
  function pinSaved(path) {
    const ids = livePathIds(path, nodes());
    if (!ids.length) { setNotice(t('tree.path.empty')); renderBar(); return; }
    closePlay();
    pinned = { target: ids[ids.length - 1], momentIds: ids, pathId: path.id, title: pathDisplayTitle(path.title), reflection: path.reflection || '', emotion: path.emotion || '', mode: 'view', transient: false };
    saving = false; confirming = false;
    setNotice('');
    renderPinButton(); renderBar();
    // 길의 마지막 순간을 판에 열어 그 순간까지의 금색 길을 켠다(그리기 포함).
    const moment = findMoment(pinned.target);
    if (moment) ctx.showDetail(moment, { play: true });
    relight();
  }
  function unpin() {
    if (!pinned && !play) return;
    closePlay();
    pinned = null; saving = false; confirming = false;
    setNotice('');
    renderPinButton(); renderBar(); relight();
  }

  /* ── 의도 입력(제목·감상·감정, 모두 비워도 된다) → 저장 ── */
  function setFormBusy(busy) {
    for (const node of form.querySelectorAll('input,select,button')) node.disabled = busy;
    form.setAttribute('aria-busy', String(busy));
  }
  function submitForm(event) {
    event.preventDefault();
    if (!pinned || pinned.mode !== 'form' || saving) return;
    saving = true;
    setFormBusy(true);
    setNotice(t('tree.path.saving'));
    renderBar();
    parent.postMessage({
      type: MSG.pathSave, treeId: String(data.treeId), momentIds: pinned.momentIds,
      title: $('treePathTitleInput').value.trim(), reflection: $('treePathReflectionInput').value.trim(), emotion: $('treePathEmotion').value
    }, origin);
  }
  function onSaved(message) {
    if (!saving || String(message.treeId) !== String(data.treeId)) return;
    saving = false;
    if (!message.ok) {
      setFormBusy(false);
      setNotice(message.error || t('tree.path.saveFailed'));
      renderBar();
      return;
    }
    const path = message.path;
    if (path?.id) data.paths = [...paths().filter((item) => item.id !== path.id), path]; else ctx.refreshPaths();
    if (!pinned) { renderBar(); return; }
    Object.assign(pinned, { pathId: path?.id || '', title: pathDisplayTitle(path?.title), reflection: path?.reflection || '', emotion: path?.emotion || '', momentIds: path?.momentIds?.length ? path.momentIds.map(String) : pinned.momentIds, mode: 'view' });
    setNotice(t('tree.path.pinned'), { fade: true });
    renderBar();
    $('treePathPlay').focus({ preventScroll: true });
  }

  /* ── 지우기(내 트리, 저장된 길만) ── */
  function askDelete() { confirming = true; renderBar(); $('treePathConfirmNo').focus({ preventScroll: true }); }
  function cancelDelete() { confirming = false; renderBar(); $('treePathDelete').focus({ preventScroll: true }); }
  function confirmDelete() {
    if (!pinned?.pathId || deleting) return;
    deleting = true;
    parent.postMessage({ type: MSG.pathDelete, treeId: String(data.treeId), pathId: pinned.pathId }, origin);
  }
  function onDeleted(message) {
    if (!deleting || String(message.treeId) !== String(data.treeId)) return;
    deleting = false;
    confirming = false;
    if (!message.ok) { setNotice(message.error || t('tree.path.deleteFailed')); renderBar(); return; }
    data.paths = paths().filter((item) => item.id !== message.pathId);
    unpin();
    setNotice(t('tree.path.deleted'), { fade: true });
    renderBar();
  }

  /* ── 길 재생: 오른쪽(휴대폰은 아래) 칸에 유튜브 공식 재생기로 뿌리부터 순서대로 ── */
  // 재생기를 불러오기 전에는 빈 상자 대신 지금 순간의 썸네일과 불러오는 중 표시를 깐다.
  // 재생기가 만들어지면 createPathPlayer가 이 그림 뒤에 재생기를 붙이고, 준비되면 불러오는 중 표시만 걷는다.
  function paintBackdrop(item) {
    const host = $('treePlayer');
    if (!item || host.querySelector('iframe, .ts-play-live')) return;
    host.replaceChildren();
    if (item.videoId) {
      const image = el('img', 'ts-play-backdrop');
      image.alt = ''; image.referrerPolicy = 'no-referrer'; image.decoding = 'async';
      image.src = 'https://i.ytimg.com/vi/' + encodeURIComponent(item.videoId) + '/hqdefault.jpg';
      image.addEventListener('error', () => image.remove(), { once: true });
      host.append(image);
    }
    host.append(el('span', 'ts-play-loading', t('tree.play.loading')));
  }
  function paintNow(index) {
    const total = play.items.length, item = play.items[index];
    const moment = findMoment(item.id);
    $('treePlayNow').textContent = t('tree.play.now', { index: index + 1, total }) + (moment && dateText(moment) ? ' · ' + dateText(moment) : '');
    [...$('treePlayList').children].forEach((li, i) => {
      const button = li.firstElementChild;
      if (i === index) button.setAttribute('aria-current', 'step'); else button.removeAttribute('aria-current');
      li.classList.toggle('is-current', i === index);
      li.classList.toggle('is-skipped', !!play.items[i].unavailable);
    });
    // 지금 칸이 목록 가운데 오게 스크롤한다 — 앞뒤 칸이 함께 보인다.
    try {
      const scroller = $('treePlayScroll'), row = $('treePlayList').children[index];
      if (scroller && row) {
        const sr = scroller.getBoundingClientRect(), rr = row.getBoundingClientRect();
        scroller.scrollTop += (rr.top + rr.height / 2) - (sr.top + sr.height / 2);
      }
    } catch { /* 스크롤을 못 잡는 환경 */ }
    $('treePlayPrev').disabled = index <= 0;
  }
  function paintNotice(item, reason = '') {
    const note = $('treePlayNotice');
    note.replaceChildren();
    $('treePlayRetry').hidden = true;
    if (!item) { note.hidden = true; return; }
    note.append(document.createTextNode(t(reason === 'stalled' ? 'tree.play.stalled' : 'tree.play.unavailable')));
    if (item.openUrl) {
      const link = el('a', 'ts-play-original', t('tree.play.openOriginal'));
      link.href = item.openUrl; link.target = '_blank'; link.rel = 'noopener noreferrer';
      note.append(document.createTextNode(' · '), link);
    }
    note.hidden = false;
  }
  // 대표 결정 12-12: 끝 초가 없는 순간을 재생할 때만 한 줄 안내를 보인다. '구간 정하기'는 쓸 수 있을 때만(내 트리) 보인다.
  function paintNoEnd(item) {
    const show = !!item && !item.unavailable && (item.end === null || item.end === undefined);
    $('treePlayNoEnd').hidden = !show;
    if (show) $('treePlaySetRange').hidden = !canWrite();
  }
  function openPlay() {
    if (!pinned) return;
    const ids = livePathIds({ momentIds: pinned.momentIds }, nodes());
    const items = playItems(ids, findMoment, describe, titleMain);
    if (!items.some((item) => !item.unavailable)) { setNotice(t('tree.path.nothingPlayable')); renderBar(); return; }
    closePlay(false);
    setNotice('');
    renderBar();
    $('treePlayTitle').textContent = pinned.title || (pinned.pathId ? t('tree.path.untitledPinned') : t('tree.play.title'));
    const reflection = $('treePlayReflection');
    reflection.textContent = pinned.reflection || '';
    reflection.hidden = !pinned.reflection;
    $('treePlayList').replaceChildren(...items.map((item, i) => {
      const li = el('li', 'ts-play-row');
      const button = el('button', 'ts-play-item');
      button.type = 'button'; button.dataset.index = String(i);
      button.append(el('span', 'ts-play-no', String(i + 1)), el('span', 'ts-play-name', item.title || t('tree.untitled')));
      if (item.unavailable) button.append(el('span', 'ts-play-flag', t('tree.play.itemUnavailable')));
      li.append(button);
      return li;
    }));
    paintNoEnd(null);
    skipShown = false;
    paintNotice(null);
    layoutEl.dataset.play = 'on';
    playEl.hidden = false;
    play = {
      items, index: -1,
      player: createPathPlayer({
        host: $('treePlayer'), items,
        onItem: (index, item) => {
          const from = play.index >= 0 ? play.items[play.index].id : null;
          play.index = index;
          flow = from && from !== item.id ? { from, to: item.id } : null;
          state.playingId = item.id;
          if (skipShown) skipShown = false; else paintNotice(null);
          paintNoEnd(item);
          paintBackdrop(item);
          paintNow(index);
          paintToggle('paused');
          ctx.followCard(item.id);
          ctx.markCards();
          ctx.redraw();
        },
        // 미리 아는 재생 불가 칸은 목록 표식으로만 남긴다 — 재생 중인 칸 옆에 안내 글을 띄우지 않는다.
        // 실제로 틀어보다 실패한 칸(시작 안 됨·오류)만 안내를 남긴다.
        onSkip: (item, reason) => { play?.items.forEach((it, i) => { if (it === item) $('treePlayList').children[i]?.classList.add('is-skipped'); }); if (reason) { skipShown = true; paintNotice(item, reason); } },
        onState: (name) => {
          paintToggle(name);
          if (name === 'done') { paintNoEnd(null); $('treePlayNow').textContent = t('tree.play.done'); }
        },
        onFail: () => {
          $('treePlayer').querySelectorAll('.ts-play-loading,.ts-play-backdrop').forEach((node) => node.remove());
          const note = $('treePlayNotice');
          note.textContent = t('tree.play.apiFailed');
          note.hidden = false;
          $('treePlayRetry').hidden = false;
        }
      })
    };
    play.player.start(0);
    $('treePlayToggle').focus({ preventScroll: true });
  }
  function closePlay(restore = true) {
    if (!play) return;
    play.player.destroy();
    play = null;
    flow = null;
    state.playingId = null;
    delete layoutEl.dataset.play;
    playEl.hidden = true;
    if (restore) { ctx.markCards(); ctx.redraw(); }
  }

  /* ── 빛이 흐르는 구간(tree.js가 가지마다 그린다) ── */
  function flowSegments() {
    if (!flow || !state.edgeTo) return [];
    const up = (a, b) => {
      const ids = [];
      for (let id = a; id !== b;) { const edge = state.edgeTo.get(id); if (!edge) return null; ids.push(id); id = edge.from; }
      return ids.reverse();
    };
    let ids = up(flow.to, flow.from), back = false;
    if (!ids) { ids = up(flow.from, flow.to); back = true; }
    if (!ids) return [];
    const ordered = back ? [...ids].reverse() : ids;
    return ordered.map((id, i) => ({ id, back, delay: i * FLOW_STEP_MS }));
  }

  /* ── 바깥·Esc·다시 읽기·셸 알림 ── */
  // 고정하지 않았으면 바깥 여백 누름은 선택만 푼다. 고정한 길은 풀리지 않는다. (끌기·확대 직후의 누름은 tree.js가 이미 거른다.)
  function outsideClick() { if (pinned) return false; return ctx.deselect(); }
  function onKeydown(event) {
    if (event.key !== 'Escape' || event.defaultPrevented || document.fullscreenElement) return;
    if (play) closePlay();
    else if (pinned) unpin();
    else return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  function sync() {
    ctx.refreshPaths();
    if (pinned?.pathId) {
      const path = paths().find((item) => item.id === pinned.pathId);
      const ids = path ? livePathIds(path, nodes()) : [];
      if (!path || !ids.length) { unpin(); return; }
      Object.assign(pinned, { momentIds: ids, target: ids.includes(pinned.target) ? pinned.target : ids[ids.length - 1], title: pathDisplayTitle(path.title), reflection: path.reflection || '', emotion: path.emotion || '' });
      relight();
    } else if (pinned && !nodes()?.has(pinned.target)) { unpin(); return; }
    renderBar();
  }
  // 셸이 보내는 저장·삭제 결과는 이 모듈이 직접 받는다(#1061: 받는 이름은 message 리스너 안에서 가른다).
  addEventListener('message', (event) => {
    if (!isShellMessage(event)) return;
    const type = event.data.type;
    if (type === MSG.pathSaved) onSaved(event.data);
    else if (type === MSG.pathDeleted) onDeleted(event.data);
  });

  /* ── 단추 ── */
  const onPin = timed('pin', () => {
    if (!current || pinned) return;
    const target = String(current.id);
    if (!canWrite()) { pinTransient(target); return; }
    beginForm(target);
  });
  pinBtn.addEventListener('click', onPin);
  form.addEventListener('submit', submitForm);
  $('treePathCancel').addEventListener('click', timed('unpin', unpin));
  $('treePathClose').addEventListener('click', timed('unpin', unpin));
  // 줄인 감상은 누르면 전체를 보인다.
  $('treePathReflection').addEventListener('click', () => { $('treePathReflection').classList.toggle('is-expanded'); });
  $('treePathPlay').addEventListener('click', timed('play', openPlay));
  $('treePathDelete').addEventListener('click', askDelete);
  $('treePathConfirmNo').addEventListener('click', cancelDelete);
  $('treePathConfirmYes').addEventListener('click', confirmDelete);
  chips.addEventListener('click', timed('pin', (event) => {
    const chip = event.target.closest?.('.ts-path-chip');
    const path = chip && paths().find((item) => item.id === chip.dataset.pathId);
    if (path) pinSaved(path);
  }));
  // #2640: 칩 줄 화살표 — 칩을 가리지 않게 옆 칸에서 스크롤하고, 스크롤 뒤 흐림·화살표를 다시 그린다.
  const stepChips = (dir) => {
    const page = Math.max(120, Math.floor(chips.clientWidth * 0.8));
    chips.scrollBy({ left: dir * page, behavior: 'smooth' });
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const max = chips.scrollWidth - chips.clientWidth;
      const atStart = chips.scrollLeft <= 1;
      const atEnd = max <= 1 || chips.scrollLeft >= max - 1;
      const overflow = max > 1;
      if (chipsPrev) { chipsPrev.hidden = !overflow || atStart; chipsPrev.disabled = atStart; }
      if (chipsNext) { chipsNext.hidden = !overflow || atEnd; chipsNext.disabled = atEnd; }
      chips.dataset.fade = !overflow ? 'none' : (atStart ? 'right' : atEnd ? 'left' : 'both');
    }));
  };
  chipsPrev?.addEventListener('click', timed('step', () => stepChips(-1)));
  chipsNext?.addEventListener('click', timed('step', () => stepChips(1)));
  chips.addEventListener('scroll', () => {
    const max = chips.scrollWidth - chips.clientWidth;
    const atStart = chips.scrollLeft <= 1;
    const atEnd = max <= 1 || chips.scrollLeft >= max - 1;
    const overflow = max > 1;
    if (chipsPrev) { chipsPrev.hidden = !overflow || atStart; chipsPrev.disabled = atStart; }
    if (chipsNext) { chipsNext.hidden = !overflow || atEnd; chipsNext.disabled = atEnd; }
    chips.dataset.fade = !overflow ? 'none' : (atStart ? 'right' : atEnd ? 'left' : 'both');
  }, { passive: true });
  addEventListener('resize', () => { renderBar(); });
  $('treePlayClose').addEventListener('click', () => { closePlay(); });
  $('treePlayPrev').addEventListener('click', timed('step', () => play?.player.prev()));
  $('treePlayNext').addEventListener('click', timed('step', () => play?.player.next()));
  $('treePlayToggle').addEventListener('click', () => play?.player.toggle());
  $('treePlayRestart').addEventListener('click', timed('step', () => play?.player.restart()));
  $('treePlayRetry').addEventListener('click', () => play?.player.retry());
  // '구간 정하기': 지금 재생 중인 순간의 고치기(셸의 순간 고치기 판)를 여는 기존 길(MSG.write edit)을 쓴다.
  $('treePlaySetRange').addEventListener('click', () => {
    const item = play?.items[play.index];
    if (!item || !canWrite()) return;
    const momentId = String(item.id);
    closePlay();
    parent.postMessage({ type: MSG.write, treeId: String(data.treeId), momentId, mode: 'edit' }, origin);
  });
  $('treePlayList').addEventListener('click', timed('step', (event) => {
    const button = event.target.closest?.('.ts-play-item');
    if (button && play) play.player.jump(Number(button.dataset.index));
  }));
  document.addEventListener('keydown', onKeydown, true);
  paintWords();

  return {
    paintWords, sync, outsideClick, flowSegments,
    isPinned: () => !!pinned,
    isPlaying: () => !!play,
    litTarget: () => (pinned ? pinned.target : null),
    onDetailShown(moment) { current = moment; renderPinButton(); },
    onDetailHidden() { current = null; renderPinButton(); },
    snapshot: () => ({ pinned: pinned && { ...pinned, momentIds: [...pinned.momentIds] }, playing: !!play, index: play?.index ?? -1, notice })
  };
}
