// #792 3단계: 책의 YouTube 순간을 책 순서대로 이어 보는 화면. #791: TikTok 순간도 같은 흐름이고, 순간마다 재생기만 바뀐다.
// 첫 재생은 '이어 보기'를 누른 사용자 동작으로 시작하고, 그다음 순간부터는 같은 재생기에서 이어 간다.
import {formatRange} from '/v41/domain.mjs';
import {loadYouTubeIframeApi} from '/v41/segment-capture.mjs';
import {createTiktokQueuePlayer, fetchTiktokVideo} from '/v41/tiktok-player.mjs';
import {createVimeoQueuePlayer} from '/v41/vimeo-player.mjs';
import {buildPlaybackQueue, stepPlayable, firstPlayable, playbackChipText, segmentReached, playbackStatusOf, STATUS_PLAYING, STATUS_PAUSED, STATUS_BUFFERING, STATUS_SKIPPED} from '/v41/playback-core.mjs';
import {youtubeContinueFromMoments} from '/v41/youtube-continue.mjs';
import {buildReelItems} from '/v41/reel.mjs';
import {parseSelectionRoute} from '/v41/selection-location.mjs';
import {escapeHtml, fallbackCardMarkup, thumbFallbackAttrs, thumbnailCandidates} from '/v41/thumb-fallback.mjs';

const $ = (selector) => document.querySelector(selector);
// #2562 후속: 화면 글은 공용 사전(book.* 등)을 따른다. 사전이 없으면 한국어 문구 그대로.
const bt=(key,ko,params)=>{try{const api=globalThis.LT41_I18N;const v=api?.t?.(key,params);if(typeof v==='string'&&v&&v!==key)return v;}catch{} let s=ko; if(params)for(const [k,val] of Object.entries(params))s=s.split('{'+k+'}').join(String(val??'')); return s;};
// 재생 상태 상수(비교용)는 playback-core가 그대로 두고, 보이는 글만 사전으로 바꾼다.
const statusTextOf=(text)=>{ if(text===STATUS_PLAYING) return bt('book.playbackPlaying','지금 구간 재생 중이에요.'); if(text===STATUS_BUFFERING) return bt('book.playbackBuffering','영상을 불러오는 중이에요.'); if(text===STATUS_SKIPPED) return bt('book.playbackSkippedStatus','볼 수 없는 순간을 건너뛰었어요. 다음 순간으로 넘어갈게요.'); if(text===STATUS_PAUSED) return bt('tree.play.pause','멈춤'); return text; };
const overlay = $('#playback');
const playAllBtn = $('#playAllBtn');
if (!overlay || !playAllBtn) throw new Error('playback markup missing');

let items = [];
let playbackMode = 'book';
let index = -1;
let player = null;
let token = 0;
let open = false;
let advancing = false;
let tickTimer = 0;
let statusTimer = 0;
let skippedCount = 0;
let playerApiFailed = false;

// #1695: 건너뛴 순간 수는 재생 상태 문구가 바뀌어도 남겨 둔다.
function paintSkippedCount() {
  const note = $('#pbSkipCount');
  if (!note) return;
  note.hidden = skippedCount === 0;
  note.textContent = skippedCount ? bt('book.playbackSkippedCount','볼 수 없는 순간 {count}개를 건너뛰었어요.',{count:skippedCount}) : '';
}
function showPlayerRetry(failed) {
  playerApiFailed = failed;
  const retry = $('#pbRetry');
  if (retry) { retry.hidden = !failed; retry.disabled = false; }
  const next = $('#pbNext');
  if (next) next.textContent = failed ? bt('media.nextMoment','다음 순간') : bt('book.playbackNextArrow','다음 →');
}

const titleOf = (moment) => {
  try { return window.__BOOK_USABILITY__?.titleView?.(moment)?.main || moment?.title || bt('shelf.momentFallback','순간'); } catch { return moment?.title || bt('shelf.momentFallback','순간'); }
};
const dateOf = (moment) => {
  try { return window.__BOOK_USABILITY__?.date?.(moment?.date) || moment?.date || ''; } catch { return moment?.date || ''; }
};
const itemsForBook = () => {
  const moments = (typeof window.__TRACK59__?.playbackMoments === 'function' ? window.__TRACK59__.playbackMoments() : []) || [];
  return buildPlaybackQueue(moments, window.LTMedia?.describe, titleOf, dateOf);
};
const itemsForReel = () => {
  const moments = (typeof window.__TRACK59__?.playbackMoments === 'function' ? window.__TRACK59__.playbackMoments() : []) || [];
  return buildReelItems(moments, window.LTMedia?.describe, titleOf, dateOf);
};
const currentItem = () => items[index] || null;
// #791: 항목의 플랫폼(없으면 유튜브) — 재생기 고르기는 playback-core(moment-source)가 이미 정했고, 여기서는 그 값을 따른다.
const platformOf = (item) => item?.platform || 'youtube';
const markStagePlatform = (item) => { const stage = $('.playback-stage'); if (stage) stage.dataset.platform = platformOf(item); };
const setStatus = (text) => { const node = $('#pbStatus'); if (node) node.textContent = text || ''; };
const setRange = (item) => {
  const node = $('#pbRange');
  if (!node) return;
  node.textContent = item ? bt('book.playbackRange','{range} · {duration}초',{range:formatRange(item.start, item.end),duration:item.duration}) : '';
};

function chipMarkup(item) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'playback-chip';
  button.setAttribute('role', 'tab');
  button.setAttribute('aria-selected', 'false');
  button.dataset.playbackIndex = String(items.indexOf(item));
  button.textContent = playbackChipText(item);
  button.title = playbackChipText(item);
  if (item.unavailable) {
    button.classList.add('is-unavailable');
    button.setAttribute('aria-disabled', 'true');
  }
  button.addEventListener('click', () => {
    if (item.unavailable) { setStatus(bt('book.playbackUnavailable','이 순간은 볼 수 없어요.')); return; }
    goTo(items.indexOf(item));
  });
  return button;
}

function renderChips() {
  const host = $('#pbChips');
  if (!host) return;
  host.replaceChildren(...items.map(chipMarkup));
  markChip();
}

function markChip() {
  const host = $('#pbChips');
  if (!host) return;
  [...host.children].forEach((chip, i) => {
    chip.setAttribute('aria-selected', String(i === index));
    chip.classList.toggle('is-current', i === index);
  });
  const active = host.children[index];
  if (active) active.scrollIntoView({block: 'nearest', inline: 'center'});
}

function renderCurrent() {
  const item = currentItem();
  if (!item) return;
  $('#pbTitle').textContent = item.title;
  $('#pbMeta').textContent = `${item.date || bt('book.noDate','날짜 없음')} · ${index + 1} / ${items.length}`;
  setRange(item);
  // #2251 2단계: 릴에서는 지금 순간의 제목·한마디를 재생기 아래에 보인다(영상 위에 올리지 않는다).
  const reelNote = $('#pbReelNote');
  if (reelNote) {
    const showReelNote = playbackMode === 'reel';
    reelNote.hidden = !showReelNote;
    if (showReelNote) reelNote.textContent = item.note ? `${item.title} · ${item.note}` : item.title;
  }
  markChip();
  const previous = stepPlayable(items, index, -1);
  const next = stepPlayable(items, index, 1);
  // #1468: 자동 이어 보기는 못 보는 순간을 건너뛰지만, 직접 '이전'을 누르면 표지는 다시 볼 수 있다.
  $('#pbPrev').disabled = previous < 0 && !(playerApiFailed && !player && index > 0);
  $('#pbNext').disabled = next < 0;
}

function showDone() {
  $('#pbDone').hidden = false;
  $('#pbToggle').textContent = bt('tree.play.resume','재생');
  $('#pbPrev').disabled = stepPlayable(items, index, -1) < 0;
  $('#pbNext').disabled = true;
  setStatus(bt('book.playbackDone','마지막 순간까지 봤어요.'));
}

function hideDone() {
  $('#pbDone').hidden = true;
}

function resetPlayerHost() {
  if (player) {
    try { player.destroy(); } catch {}
    player = null;
  }
  const stage = $('.playback-stage');
  let host = $('#pbPlayer');
  if (!host || host.tagName === 'IFRAME') {
    host = document.createElement('div');
    host.id = 'pbPlayer';
    const before = $('#pbGuardBefore');
    if (before) before.after(host);
    else stage?.prepend(host);
  } else {
    host.replaceChildren();
  }
  syncPlayerGuards();
}

/* #1785: 재생기가 있을 때만 앞뒤 초점 받이를 보인다(재생기 안에서 Tab으로 나올 길을 준다). */
function syncPlayerGuards() {
  const frame = $('#pbPlayer');
  const on = !!frame && frame.tagName === 'IFRAME';
  for (const id of ['#pbGuardBefore', '#pbGuardAfter']) {
    const guard = $(id);
    if (guard) guard.hidden = !on;
  }
}

/* #1468: 재생 줄 항목 → 그 순간 기록. 표지·글 카드는 순간 기록으로 그린다. */
function momentFor(item) {
  const moments = typeof window.__TRACK59__?.playbackMoments === 'function' ? window.__TRACK59__.playbackMoments() : [];
  return (Array.isArray(moments) ? moments : []).find((moment) => String(moment?.id) === String(item?.id)) || null;
}
/* #1468: 재생기 없이 순간을 보일 때 무대에 그 순간의 표지를 그린다 — 책 쪽과 같은 규칙(#1435).
   내 기록은 썸네일을 먼저 보이고 공유·예시는 외부 요청을 하지 않는다(#327). 썸네일이 없거나 깨지면
   제목 글 카드와 '영상을 볼 수 없어요'로 내려간다(mountThumbFallback의 길 그대로). */
function paintStageCover(item) {
  const host = $('#pbPlayer');
  if (!host || host.tagName === 'IFRAME' || !item) return;
  const moment = momentFor(item);
  const media = window.LTMedia || null;
  const context = typeof media?.currentContext === 'function' ? media.currentContext() : { source: '', owned: false };
  const autoLoad = typeof media?.autoLoadMedia === 'function' && !!media.autoLoadMedia(context.source, context.owned);
  const vertical = moment && media ? media.verticalVideo?.(moment.url, moment.mediaMetadata) : null;
  const candidates = moment && autoLoad ? thumbnailCandidates(moment, { vertical, autoLoad }) : [];
  const options = { writable: false, videoUnavailable: true, variant: 'playback', momentId: item.id };
  const card = fallbackCardMarkup(moment || { id: item.id, title: item.title, date: item.date }, options);
  host.innerHTML = candidates.length
    ? `<div class="playback-cover" data-lt-thumb-host>${card}<img src="${escapeHtml(candidates[0])}" alt="" referrerpolicy="no-referrer" decoding="async"${thumbFallbackAttrs(moment, { candidates, ...options })}></div>`
    : `<div class="playback-cover">${card}</div>`;
}
function loadItem(item) {
  if (!item || !open) return;
  hideDone();
  // #1468: 재생기를 받지 못했어도 이전·다음은 멈추지 않는다 — 순간마다 그 표지로 바꾼다(빈 검은 틀 그대로 두지 않는다).
  markStagePlatform(item);
  // #791: 다음 순간의 재생기가 지금 것과 다르면(YouTube ↔ TikTok) 재생기를 바꿔 끼운다.
  if (player && (player.platform || 'youtube') !== platformOf(item)) { switchPlayer(); return; }
  if (!player) { paintStageCover(item); return; }
  const myToken = token;
  setStatus(bt('book.playbackContinuing','이어 보는 중이에요.'));
  if (platformOf(item) === 'tiktok') {
    void playTiktokItem(item, myToken);
  } else {
    try {
      player.loadVideoById({videoId: item.videoId, startSeconds: item.start, endSeconds: item.end});
      player.playVideo();
    } catch {
      if (myToken === token) markUnavailable(index);
    }
  }
  $('#pbToggle').textContent = bt('tree.play.pause','멈춤');
  renderCurrent();
}

// #791: 틱톡 항목 재생. 번호가 없는 짧은 주소는 서버 조회로 번호를 얻고, 얻지 못하면 볼 수 없는 순간으로 건너뛴다.
async function playTiktokItem(item, myToken) {
  if (!item.videoId) {
    const found = await fetchTiktokVideo(item.url);
    if (!open || myToken !== token || !player) return;
    if (!found) { markUnavailable(items.indexOf(item)); return; }
    item.videoId = found.videoId;
  }
  if (currentItem() !== item) return;
  try {
    player.loadVideoById({videoId: item.videoId, startSeconds: item.start, endSeconds: item.end});
    player.playVideo();
  } catch {
    if (myToken === token) markUnavailable(items.indexOf(item));
  }
}

// #791: 재생기 종류가 바뀌는 순간 — 지금 재생기를 거두고 그 순간의 표지를 보이다가 새 재생기를 만든다.
function switchPlayer() {
  renderCurrent();
  resetPlayerHost();
  paintStageCover(currentItem());
  void connectPlayer(token);
}

function markUnavailable(at, {autoAdvance = true} = {}) {
  const item = items[at];
  if (!item || item.unavailable) return;
  item.unavailable = true;
  skippedCount += 1;
  paintSkippedCount();
  const chip = $('#pbChips')?.children[at];
  if (chip) {
    chip.classList.add('is-unavailable');
    chip.setAttribute('aria-disabled', 'true');
    chip.textContent = playbackChipText(item);
    chip.title = playbackChipText(item);
  }
  setStatus(bt('book.playbackSkippedStatus','볼 수 없는 순간을 건너뛰었어요. 다음 순간으로 넘어갈게요.'));
  clearTimeout(statusTimer);
  if (autoAdvance) statusTimer = setTimeout(() => { if (open) advance(1); }, 650);
}

function advance(delta) {
  if (!open || advancing) return;
  const next = stepPlayable(items, index, delta);
  // #1468: 재생기 없이는 아무것도 보지 못했다 — '다 봤어요' 대신 마지막 순간임만 알린다.
  if (next < 0) { if (player) showDone(); else setStatus(bt('book.playbackLast','마지막 순간이에요.')); return; }
  advancing = true;
  index = next;
  renderCurrent();
  loadItem(currentItem());
  setTimeout(() => { advancing = false; }, 550);
}

function goTo(next) {
  if (!open || next < 0 || next >= items.length || items[next].unavailable) return;
  index = next;
  hideDone();
  renderCurrent();
  loadItem(currentItem());
}

function finishAll() {
  if (!player) { setStatus(bt('book.playbackLast','마지막 순간이에요.')); return; }
  try { player?.pauseVideo?.(); } catch {}
  showDone();
}

function closePlayback() {
  if (!open) return;
  closeBookHistory('playback');
  open = false;
  playbackMode = 'book';
  token += 1;
  showPlayerRetry(false);
  skippedCount = 0;
  paintSkippedCount();
  clearInterval(tickTimer);
  clearTimeout(statusTimer);
  $('.playback-stage')?.classList.remove('player-focus');
  try { player?.pauseVideo?.(); } catch {}
  overlay.classList.remove('open');
  overlay.setAttribute('inert', '');
  document.documentElement.removeAttribute('data-playback-open');
  hideDone();
  if (document.documentElement.dataset.ltA11y !== 'on') playAllBtn.focus?.({preventScroll: true});
}

function onStateChange(event) {
  if (!open) return;
  const state = event?.data;
  if (state === 0) { advance(1); return; }
  if (state === 1) $('#pbToggle').textContent = bt('tree.play.pause','멈춤');
  if (state === 2) $('#pbToggle').textContent = bt('tree.play.resume','재생');
  const text = playbackStatusOf(state);
  if (text) setStatus(statusTextOf(text));
}

function onError(event) {
  if (!open) return;
  // 150·153처럼 이 자리에서 재생할 수 없는 영상은 다음 순간으로 건너뛴다.
  if (event?.data !== undefined) console.info?.('playback skip', event.data);
  markUnavailable(index);
}

function tick() {
  if (!open || !player || advancing) return;
  const item = currentItem();
  if (!item) return;
  let state = -1;
  try { state = Number(player.getPlayerState?.()) || -1; } catch {}
  if (state === 1) {
    // 상태 이벤트를 놓쳐 '불러오는 중'이 남은 경우를 되살린다 — 사용자가 멈춘 문구는 그대로 둔다.
    const now = $('#pbStatus')?.textContent;
    if (now === STATUS_BUFFERING || now === statusTextOf(STATUS_BUFFERING)) setStatus(bt('book.playbackPlaying','지금 구간 재생 중이에요.'));
    $('#pbToggle').textContent = bt('tree.play.pause','멈춤');
  }
  let now2 = 0;
  try { now2 = Number(player.getCurrentTime()) || 0; } catch { return; }
  if (segmentReached(now2, item.end)) advance(1);
}

async function openPlayback(mode = 'book') {
  playbackMode = mode;
  items = playbackMode === 'reel' ? itemsForReel() : itemsForBook();
  if (items.length) playAllBtn.hidden = false;
  const first = firstPlayable(items);
  if (first < 0) {
    setStatus(bt('book.playbackNoVideos','이어 볼 수 있는 영상 순간이 없어요.'));
    return;
  }
  if (open) return;
  recordBookOpen('playback');
  open = true;
  token += 1;
  const myToken = token;
  index = first;
  advancing = false;
  skippedCount = 0;
  paintSkippedCount();
  showPlayerRetry(false);
  overlay.classList.add('open');
  overlay.removeAttribute('inert');
  document.documentElement.setAttribute('data-playback-open', '1');
  renderChips();
  renderCurrent();
  resetPlayerHost();
  const host = $('#pbPlayer');
  host.replaceChildren();
  // #1468: 재생기를 기다리는 동안도 무대는 비어 있지 않다 — 먼저 그 순간의 표지를 그리고, 재생기를 받으면 그 자리를 플레이어가 대신한다.
  paintStageCover(currentItem());
  $('#pbToggle').disabled = false;
  await connectPlayer(myToken);
}

// #1695: 실패 뒤에도 같은 이어 보기 창에서 재생기 요청을 다시 시도할 수 있다.
async function connectPlayer(myToken) {
  const first = currentItem();
  markStagePlatform(first);
  if (platformOf(first) === 'tiktok') { connectTiktokPlayer(myToken); return; }
  if (platformOf(first) === 'vimeo') { connectVimeoPlayer(myToken); return; }
  try {
    const YT = await loadYouTubeIframeApi();
    if (!open || myToken !== token || !currentItem() || currentItem().unavailable) return;
    const host = $('#pbPlayer');
    const item = currentItem();
    player = new YT.Player(host, {
      host: 'https://www.youtube-nocookie.com',
      videoId: item.videoId,
      playerVars: {
        autoplay: 1,
        start: item.start,
        end: item.end,
        rel: 0,
        playsinline: 1,
        origin: location.origin
      },
      events: {
        onReady: () => {
          if (!open || myToken !== token) return;
          syncPlayerGuards();
          try { player.getIframe?.()?.setAttribute?.('referrerpolicy', 'strict-origin-when-cross-origin'); } catch {}
          try { player.getIframe?.()?.setAttribute?.('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share'); } catch {}
          player.playVideo();
          setStatus(bt('book.playbackContinuing','이어 보는 중이에요.'));
        },
        onStateChange,
        onError
      }
    });
    showPlayerRetry(false);
    $('#pbToggle').disabled = false;
    clearInterval(tickTimer);
    tickTimer = setInterval(tick, 200);
    if (document.documentElement.dataset.ltA11y !== 'on') $('#pbClose').focus();
  } catch {
    if (open && myToken === token) {
      player = null;
      $('#pbToggle').disabled = true;
      $('#pbToggle').textContent = bt('tree.play.resume','재생');
      paintStageCover(currentItem());
      showPlayerRetry(true);
      setStatus(bt('book.playbackLoadFailed','영상을 불러오지 못했어요. 다시 시도하거나 다음 순간으로 넘어가세요.'));
    }
  }
}

// #791 2단계: 비메오 재생기도 바로 만든다(iframe은 재생할 순간을 불러올 때 만들어진다).
function connectVimeoPlayer(myToken) {
  if (!open || myToken !== token || !currentItem() || currentItem().unavailable) return;
  player = createVimeoQueuePlayer($('#pbPlayer'), {onStateChange, onError});
  showPlayerRetry(false);
  $('#pbToggle').disabled = false;
  clearInterval(tickTimer);
  tickTimer = setInterval(tick, 200);
  syncPlayerGuards();
  loadItem(currentItem());
  if (document.documentElement.dataset.ltA11y !== 'on') $('#pbClose').focus();
}

// #791: 틱톡 재생기는 외부 스크립트가 없어 바로 만든다(iframe은 재생할 순간을 불러올 때 만들어진다).
function connectTiktokPlayer(myToken) {
  if (!open || myToken !== token || !currentItem() || currentItem().unavailable) return;
  player = createTiktokQueuePlayer($('#pbPlayer'), {onStateChange, onError});
  showPlayerRetry(false);
  $('#pbToggle').disabled = false;
  clearInterval(tickTimer);
  tickTimer = setInterval(tick, 200);
  syncPlayerGuards();
  loadItem(currentItem());
  if (document.documentElement.dataset.ltA11y !== 'on') $('#pbClose').focus();
}

function restart() {
  const first = firstPlayable(items);
  if (first < 0) { showDone(); return; }
  hideDone();
  index = first;
  renderCurrent();
  loadItem(currentItem());
}

function togglePlay() {
  if (!player) return;
  let state = -1;
  try { state = player.getPlayerState(); } catch {}
  if (state === 1) { try { player.pauseVideo(); } catch {} }
  else { try { player.playVideo(); } catch {} }
}

function updateAvailability() {
  items = itemsForBook();
  playAllBtn.hidden = false;
  paintYoutubeContinue();
  paintReelItem();
  if (!items.length && open) closePlayback();
}

// #2251 1단계: 공용 더보기 메뉴에 유튜브 이어 보기 링크 하나를 넣는다(기존 '이어 보기'와 구분).
// 순서는 책 화면에 보이는 순간 순서(playbackMoments) 그대로 넘긴다. 주소가 없으면 숨긴다.
function paintYoutubeContinue() {
  const bar = document.querySelector('.lt-screen-toolbar');
  const menu = bar?.querySelector('.lt-toolbar-menu');
  if (!bar || !menu) return;
  let link = menu.querySelector('#bookYoutubeContinue');
  let note = menu.querySelector('#bookYoutubeContinueNote');
  const moments = (typeof window.__TRACK59__?.playbackMoments === 'function' ? window.__TRACK59__.playbackMoments() : []) || [];
  const result = youtubeContinueFromMoments(moments);
  if (!result.url) {
    link?.remove();
    note?.remove();
    return;
  }
  if (!link) {
    link = document.createElement('a');
    link.id = 'bookYoutubeContinue';
    link.className = 'lt-toolbar-youtube-continue';
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.textContent = bt('book.youtubeContinue','유튜브에서 이어 보기');
    menu.append(link);
  }
  link.href = result.url;
  if (result.truncated) {
    if (!note) {
      note = document.createElement('span');
      note.id = 'bookYoutubeContinueNote';
      note.className = 'lt-toolbar-youtube-note';
      note.textContent = bt('book.youtubeContinueNote','앞의 50개만 이어 봅니다');
      link.after(note);
    }
  } else note?.remove();
}

// #2251 2단계: 공용 더보기 메뉴에 '릴로 보기' 하나를 유튜브 이어 보기 바로 위에 넣는다.
// 낼 릴 순간이 없으면 항목을 숨긴다(메뉴에 남기지 않는다).
function paintReelItem() {
  const bar = document.querySelector('.lt-screen-toolbar');
  const menu = bar?.querySelector('.lt-toolbar-menu');
  if (!bar || !menu) return;
  let item = menu.querySelector('#bookReelOpen');
  const moments = (typeof window.__TRACK59__?.playbackMoments === 'function' ? window.__TRACK59__.playbackMoments() : []) || [];
  const reelItems = buildReelItems(moments, window.LTMedia?.describe, titleOf, dateOf);
  if (!reelItems.length) {
    item?.remove();
    return;
  }
  if (!item) {
    item = document.createElement('button');
    item.id = 'bookReelOpen';
    item.type = 'button';
    item.className = 'lt-toolbar-youtube-continue';
    item.textContent = bt('book.reelView','릴로 보기');
    item.addEventListener('click', () => { void openPlayback('reel'); });
  }
  const youtube = menu.querySelector('#bookYoutubeContinue');
  if (youtube && item !== youtube) menu.insertBefore(item, youtube);
  else menu.append(item);
}

// #1365 2차: 첫 쪽을 그린 뒤 브라우저가 한가할 때 API를 미리 받는다.
// 첫 쪽이 그려지기 전에는 요청이 0번이고, 영상 순간이 없는 책은 미리 받지 않는다.
// 이미 받기 시작했으면 같은 Promise를 다시 쓰므로 재생에서 요청이 늘지 않는다.
let prefetchArmed = false;
const firstPageDrawn = () => !!(document.querySelector('#leftPage')?.children.length || document.querySelector('#mobileContent')?.children.length);
function armApiPrefetch() {
  // #791: 틱톡만 있는 책은 유튜브 재생기 스크립트를 미리 받지 않는다(외부 요청을 만들지 않는다).
  if (prefetchArmed || !firstPageDrawn() || !items.some((item) => platformOf(item) === 'youtube')) return;
  prefetchArmed = true;
  const fetchWhenIdle = () => { void loadYouTubeIframeApi().catch(() => {}); };
  if (typeof requestIdleCallback === 'function') requestIdleCallback(fetchWhenIdle, {timeout: 1500});
  else setTimeout(fetchWhenIdle, 0);
}
let reelAddressOpened = false;
// #2251 2단계: 릴 주소(?reel=1)로 들어오면 첫 쪽이 그려진 뒤 릴을 한 번 연다.
// 주소가 릴에서 벗어나면 다시 열 수 있게 표시를 푼다(hashchange에서 다시 본다).
function reelRouteRequested() {
  let hash = '';
  try { hash = (window.parent !== window ? window.parent.location.hash : window.location.hash) || ''; } catch { hash = ''; }
  if (!hash) { try { hash = window.location.hash || ''; } catch { hash = ''; } }
  try { return parseSelectionRoute(hash)?.reel === true; } catch { return false; }
}
function openReelWhenReady() {
  if (open) { reelAddressOpened = true; return; }
  if (firstPageDrawn() && itemsForReel().length) {
    reelAddressOpened = true;
    void openPlayback('reel');
    return;
  }
  const observer = new MutationObserver(() => {
    if (!firstPageDrawn() || !itemsForReel().length || open) return;
    observer.disconnect();
    reelAddressOpened = true;
    void openPlayback('reel');
  });
  observer.observe(document.documentElement, {childList: true, subtree: true});
}
function maybeOpenReelFromAddress() {
  if (!reelRouteRequested()) { reelAddressOpened = false; return; }
  if (reelAddressOpened) return;
  openReelWhenReady();
}
function watchFirstPage() {
  if (firstPageDrawn()) { armApiPrefetch(); maybeOpenReelFromAddress(); return; }
  const observer = new MutationObserver(() => {
    if (!firstPageDrawn()) return;
    observer.disconnect();
    armApiPrefetch();
    maybeOpenReelFromAddress();
  });
  bookScope.observe(observer, document.documentElement, {childList: true, subtree: true});
}

// 390에서는 머리줄 도구가 넘치지 않도록 '이어 보기'를 책 아래 이동 줄로 옮긴다.
function placePlayButton() {
  const phone = document.documentElement.dataset.bookShape === 'phone';
  const tools = document.querySelector('.lt-toolbar-tools');
  const nav = document.querySelector('.nav-pill');
  if (phone && nav && playAllBtn.parentElement !== nav) {
    playAllBtn.classList.add('playback-launch');
    nav.append(playAllBtn);
  } else if (!phone && tools && playAllBtn.parentElement !== tools) {
    playAllBtn.classList.remove('playback-launch');
    tools.append(playAllBtn);
  }
}

function wire() {
  updateAvailability();
  // #2251: 메뉴를 열 때마다 최신 순서로 다시 그린다(reflow가 메뉴를 비우는 때 포함).
  document.querySelector('.lt-toolbar-more')?.addEventListener('click', () => { paintYoutubeContinue(); paintReelItem(); });
  placePlayButton();
  bookScope.on(window, 'resize', placePlayButton);
  bookScope.observe(new MutationObserver(placePlayButton), document.documentElement, {attributes: true, attributeFilter: ['data-book-shape']});
  bookScope.on(window, 'load', armApiPrefetch, {once: true});
  watchFirstPage();
  playAllBtn.addEventListener('click', () => { void openPlayback(); });
  // #2251 2단계: 셸 주소가 릴 주소로 바뀌면(붙여 넣기·뒤로 가기) 같은 순서로 릴을 연다.
  try {
    const addressTarget = window.parent !== window ? window.parent : window;
    addressTarget.addEventListener('hashchange', () => maybeOpenReelFromAddress());
  } catch {}
  $('#pbClose').addEventListener('click', closePlayback);
  $('#pbCloseBottom').addEventListener('click', closePlayback);
  overlay.addEventListener('click', event => { if (event.target === overlay) closePlayback(); });
  /* #1712 후속: 재생기는 바깥 iframe이라 초점이 가도 :focus·:focus-visible이 맞지 않는다(실측).
     초점이 재생기 iframe으로 들어가고 나가는 것은 overlay의 focusin·focusout 위임으로 받는다 —
     iframe은 resetPlayerHost에서 다시 만들어지므로 요소에 직접 달지 않고, 리스너는 모듈 초기화 때 한 번만 단다. */
  const stage1712 = $('.playback-stage');
  const paintPlayerFocus = (target) => {
    stage1712?.classList.toggle('player-focus', open && !!target && target.id === 'pbPlayer');
  };
  overlay.addEventListener('focusin', (event) => paintPlayerFocus(event.target));
  overlay.addEventListener('focusout', () => {
    // focusout 시점에는 다음 초점이 아직 정해지지 않았다 — 한 박자 뒤 활성 요소로 다시 판정한다.
    setTimeout(() => paintPlayerFocus(document.activeElement), 0);
  });
  /* #1785: 재생기(다른 출처 iframe)에 초점이 있으면 책 문서의 Esc 처리기가 돌지 않는다. 그래서 재생기를 나오는 길을 분명히 준다:
     재생기에서 Shift+Tab으로 나오면 창 머리의 닫기(×)로, Tab으로 나오면 '닫기 (Esc)' 단추로 간다.
     재생기 밖에서 앞뒤 받이로 들어오면 재생기로 넘긴다. 키를 재생기 안에서 가로채지는 않는다(다른 출처라 불가). */
  // 재생기 안에 있었는지는 재생기의 focusin으로 기억한다. 받이의 focusin 순서와 상관없도록 받이는 기억을 바꾸지 않는다.
  let inPlayer = false;
  overlay.addEventListener('focusin', (event) => {
    const target = event.target;
    if (target === $('#pbPlayer')) inPlayer = true;
    else if (!target?.matches?.('.pb-focus-guard')) inPlayer = false;
  });
  const enterFromGuard = (exitSelector) => () => {
    const fromPlayer = inPlayer;
    inPlayer = false;
    const target = fromPlayer ? $(exitSelector) : $('#pbPlayer');
    target?.focus?.({ preventScroll: true });
  };
  $('#pbGuardBefore')?.addEventListener('focus', enterFromGuard('#pbClose'));
  $('#pbGuardAfter')?.addEventListener('focus', enterFromGuard('#pbCloseBottom'));
  $('#pbRetry').addEventListener('click', () => {
    if (!open || !playerApiFailed) return;
    $('#pbRetry').disabled = true;
    setStatus(bt('book.playerReloading','재생기를 다시 불러오는 중이에요.'));
    resetPlayerHost();
    paintStageCover(currentItem());
    void connectPlayer(token);
  });
  $('#pbPrev').addEventListener('click', () => {
    if (playerApiFailed && !player && index > 0) {
      index -= 1;
      renderCurrent();
      paintStageCover(currentItem());
      setStatus(bt('book.playbackLoadFailed','영상을 불러오지 못했어요. 다시 시도하거나 다음 순간으로 넘어가세요.'));
      return;
    }
    const previous = stepPlayable(items, index, -1);
    if (previous >= 0) goTo(previous);
    else if (currentItem() && player) {
      try { player?.seekTo?.(currentItem().start, true); player?.playVideo?.(); } catch {}
      setStatus(bt('book.backToMomentStart','이 순간의 처음으로 돌아갔어요.'));
    }
  });
  $('#pbNext').addEventListener('click', () => {
    if (playerApiFailed && !player) {
      const next = stepPlayable(items, index, 1);
      markUnavailable(index, {autoAdvance:false});
      if (next >= 0) {
        goTo(next);
        setStatus(bt('book.playbackLoadFailed','영상을 불러오지 못했어요. 다시 시도하거나 다음 순간으로 넘어가세요.'));
      } else {
        $('#pbNext').disabled = true;
        setStatus(bt('book.playbackNoMore','더 이어 볼 순간이 없어요. 다시 시도할 수 있어요.'));
      }
      return;
    }
    if (stepPlayable(items, index, 1) >= 0) advance(1);
    else finishAll();
  });
  $('#pbToggle').addEventListener('click', togglePlay);
  $('#pbRestart').addEventListener('click', restart);
  bookScope.on(document, 'keydown', (event) => {
    if (!open || document.querySelector('.lt-lightbox')) return;
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); closePlayback(); return; }
    if (['ArrowLeft', 'ArrowRight', ' ', 'Spacebar'].includes(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'ArrowLeft') $('#pbPrev').click();
      else if (event.key === 'ArrowRight') $('#pbNext').click();
      else togglePlay();
    }
  }, true);
  addEventListener('pagehide', () => { try { player?.destroy?.(); } catch {} }, {once: true});
  // #1375: 기본 보기를 정리할 때(destroy)도 재생 시계를 멈추고 플레이어를 놓는다.
  bookScope.track(() => { clearInterval(tickTimer); try { player?.destroy?.(); } catch {} });
  if (window.__TRACK59__) {
    window.__TRACK59__.openPlayback = openPlayback;
    window.__TRACK59__.closePlayback = closePlayback;
    window.__TRACK59__.playbackItems = () => items.map((item) => ({...item}));
  }
}

// YouTube IFrame API는 책을 열 때(첫 쪽 그려지기 전) 받지 않고, 첫 쪽 뒤 한가할 때 미리 받는다(#1365).
// 재생은 이미 받은 것을 그대로 쓰고, 미리 받지 못했으면 그때 다시 시도한다.
wire();
