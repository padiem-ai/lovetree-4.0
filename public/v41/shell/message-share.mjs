import {displayTreeTitle} from '../tree-name.mjs';
import {formatDisplayDate} from '../book-usability.mjs';
import {thumbnailCandidates} from '../thumb-fallback.mjs';
import {askAppConfirm} from '../confirm.mjs';
import {uploadsEnabled} from '../private-upload.mjs';
import {shareUrlFor,shareCopyFailure} from '../share-link.mjs';
import {lazyPanelStyle} from './lazy-panel.mjs';
import {t} from '../i18n/index.mjs';

// #1865 3단계: 공유·공개 상태가 바뀌면 내 화면이 기억한 '내 공개 트리 주소'를 지워 다음 화면이 새로 묻게 한다.
const forgetOwnPublicTrees=()=>void import('../same-moment-appeal.mjs').then(m=>m.forgetMyPublicShares(window)).catch(()=>{});

export function createSharePanel(deps) {
  const {$, getSource, getMember, shareApi, notify, panel} = deps;
  // #480 L13: 계정 설정의 날짜 표기. 셸이 넘겨 주지 않으면 기본(dot)으로 적는다 — 새로 만드는 규칙 아님.
  const getDateStyle = deps.getDateStyle || (() => 'dot');
  // #368 3차: 공유 창 시작값(처음 열 보기)은 계정 설정에서 온다. #538: 둘러보기 올림 기본 설정은 공개 기본으로 정리됐다.
  const getShareDefaults = deps.getShareDefaults || (() => ({view: 'book'}));

  const loadShareStyle = lazyPanelStyle($('lt-share-style-source'));
  let sharePreviewKey = '';
  let sharePreviewToken = '';
  let sharePreviewRequestId = 0;
  // 창을 다시 열거나 나만 보기를 고른 뒤에는 이전 공개 확인·미리보기·주소 응답을 쓰지 않는다.
  let shareSession = 0;
  let sharePanelTreeId = null, shareVisibilityPaintId = 0, visibilityAction = 0;
  const discoverPaints = new Map();

  function sharePayload() {
    return {treeId: window.LT41?.tree.id || '', entryMomentId: $('share-moment').value, view: $('share-view').value};
  }
  function shareFailure(answer) {
    return answer.status === 401 ? t('share.feedback.login') : answer.code === 'timeout' ? t('share.feedback.timeout') : answer.message || t('share.feedback.generic');
  }
  // #369: 단계를 눈에 보이게 — ① 보여 줄 것 고르기 ② 미리보기 ③ 링크 만들기.
  // 지금 단계와 다음에 할 일을 #share-steps·#share-next에 그린다.
  const SHARE_STAGES = {
    choose: {current: 1, next: t('share.nextChoose')},
    ready: {current: 3, next: t('share.nextReady')},
    done: {current: 0, next: t('share.nextDone')}
  };
  function paintShareSteps(stage) {
    const stageInfo = SHARE_STAGES[stage] || SHARE_STAGES.choose;
    for (const li of $('share-steps').children) {
      const step = Number(li.dataset.step);
      li.dataset.state = stageInfo.current === 0 || step < stageInfo.current ? 'done' : step === stageInfo.current ? 'current' : 'todo';
    }
    $('share-next').textContent = stageInfo.next;
    // '링크 만들기'가 눌리지 않는 이유를 버튼 옆에 보여 준다.
    $('share-create-reason').hidden = !$('share-create').disabled;
  }
  let shareRowsCache = [], shareNextCursor = null, shareListRequestId = 0;
  let shareNewMode = false;
  // #3063: 지금 주소로 쓰는 것은 메모 링크만. 영상만 링크는 목록에서 그 주소만 따로 취소한다.
  const liveMemoShare = item => item.origin !== 'auto' && item.status === 'active' && item.mode !== 'video';
  function clearCreatedShare() {
    $('share-created').hidden = true;
    $('share-url').value = '';
    delete $('share-url').dataset.shareId;
    $('share-open').removeAttribute?.('href');
    $('share-reel-open').removeAttribute?.('href');
    delete $('share-reel-copy').dataset.url;
    $('share-copy-note').textContent = '';
  }
  // #2129: 이미 만든 주소는 링크 생성 단계보다 먼저 보여 준다.
  function paintShareActive(shares) {
    const treeId = window.LT41?.tree?.id;
    const active = shares.filter(item => item.treeId === treeId && liveMemoShare(item))
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))[0];
    const hasActive = !!active;
    $('share-current').hidden = !hasActive;
    if (hasActive) $('share-created').hidden = true;
    if (active) {
      const url = shareUrlFor(active.id, active.view);
      const reelUrl = shareUrlFor(active.id, active.view, {reel: true});
      $('share-current-url').textContent = url;
      $('share-current-url').title = url;
      $('share-current-open').href = url;
      $('share-current-copy').dataset.url = url;
      $('share-current-reel-open').href = reelUrl;
      $('share-current-reel-copy').dataset.url = reelUrl;
    } else {
      $('share-current-url').textContent = $('share-current-url').title = '';
      $('share-current-open').removeAttribute?.('href');
      $('share-current-reel-open').removeAttribute?.('href');
      delete $('share-current-copy').dataset.url;
      delete $('share-current-reel-copy').dataset.url;
    }
    paintShareLineCopy();
    const showFlow = !hasActive || shareNewMode;
    // #2962: 이미 공유 주소가 있어도 공개 여부·둘러보기 소개 칸은 첫 화면에 바로 보인다. 새 주소의 단계·폼만 숨긴다.
    $('share-intro').hidden = false;
    $('share-visibility').hidden = false;
    for (const id of ['share-steps', 'share-next', 'share-form']) $(id).hidden = !showFlow;
    if (!showFlow) $('share-preview-result').hidden = true;
    $('share-start-new').hidden = !hasActive || shareNewMode;
    $('share-new-note').hidden = !hasActive;
  }
  // #2501: 공유 한 줄(shareLine) — 링크와 함께 보낼 기본 문구. 내 트리(쓰기 가능)에서만 보이고, 옆의 ✦ 단추가 작은 대화창을 연다.
  const shareTree = () => deps.getModel?.()?.trees?.find(item => item.id === window.LT41?.tree?.id) || null;
  const shareLineUrl = () => $('share-current-copy').dataset.url || ($('share-created').hidden ? '' : $('share-url').value) || '';
  function paintShareLineCopy() { const button = $('share-line-copy'); if (button) button.disabled = !shareLineUrl(); }
  function paintShareLine() {
    const field = $('share-line-field');
    if (!field) return;
    const member = getMember();
    field.hidden = !(getSource() === 'server' && member?.snapshot?.().owned && member.snapshot().writable && shareTree());
    $('share-line').value = shareTree()?.shareLine || '';
    paintShareLineCopy();
  }
  function saveShareLine() {
    const tree = shareTree();
    if (!tree) return true;
    const value = $('share-line').value.trim();
    if ((tree.shareLine || '') === value) return true;
    try { getMember().apply('editTreeBlurbs', {shareLine: value}, {treeId: tree.id}); $('share-line-note').textContent = t('assist.share.lineSaved'); return true; }
    catch (error) { $('share-line-note').textContent = error?.message || t('assist.card.saveFailed'); return false; }
  }
  $('share-line').onchange = saveShareLine;
  $('share-line-copy').onclick = async () => {
    if (!saveShareLine()) return;
    const line = $('share-line').value.trim(), url = shareLineUrl();
    try { await navigator.clipboard.writeText(line ? line + '\n' + url : url); $('share-feedback').textContent = t('assist.share.copied'); }
    catch { $('share-feedback').textContent = shareCopyFailure(); }
  };
  // 도우미가 소개글을 저장하면 열려 있는 공유 창의 한 줄도 같이 바뀐다.
  globalThis.addEventListener?.('lt41-blurbs-saved', paintShareLine);
  $('share-current-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('share-current-copy').dataset.url || '');
      $('share-feedback').textContent = t('share.feedback.copied');
    } catch { $('share-feedback').textContent = shareCopyFailure(); }
  };
  $('share-current-reel-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('share-current-reel-copy').dataset.url || '');
      $('share-feedback').textContent = t('share.feedback.reelCopied');
    } catch { $('share-feedback').textContent = shareCopyFailure(); }
  };
  $('share-start-new').onclick = () => {
    shareNewMode = true;
    paintShareActive(shareRowsCache);
    paintShareSteps('choose');
  };
  function renderShareList(shares = shareRowsCache) {
    const host = $('share-list'), treeId = window.LT41?.tree.id;
    host.replaceChildren();
    // #538: 둘러보기 소개는 서버가 자동으로 판단한다(공개 && 순간 최소 수 이상). 소유자 목록에는
    // 주인이 만든 링크만 보여 주고, 예전 자동 공개 행(origin='auto')은 숨긴다(2026-11-30부터 새로 만들지 않는다) — 공개 상태는 위의 안내가 대신한다.
    const selected = shares.filter(item => item.treeId === treeId && item.origin !== 'auto');
    paintShareActive(selected);
    if (!selected.length) {
      const p = document.createElement('p');
      p.textContent = shareNextCursor ? t('share.listMoreHint') : t('share.listEmpty');
      host.append(p);
      if (!shareNextCursor) return;
    }
    // #369: 살아 있는 주소만 위에, 취소된 주소는 '지난 주소 N개' 접힘 안에 둔다.
    const active = selected.filter(item => item.status === 'active');
    const past = selected.filter(item => item.status !== 'active');
    for (const item of active) host.append(shareRow(item));
    if (past.length) {
      const details = document.createElement('details');
      details.className = 'share-past';
      const summary = document.createElement('summary');
      summary.textContent = t('share.pastCount', {count: past.length});
      details.append(summary);
      for (const item of past) details.append(sharePastRow(item));
      host.append(details);
    }
    if (shareNextCursor) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'share-more';
      more.textContent = t('share.more');
      more.onclick = async () => {
        more.disabled = true;
        try { await loadShareList(shareNextCursor); }
        finally { more.disabled = false; }
      };
      host.append(more);
    }
  }
  function shareLabel(item) {
    // 예전에는 toLocaleDateString('ko-KR')이라 세 표기(점·줄표·한글) 어디에도 맞지 않았다.
    const view = item.view === 'board' ? t('share.viewBoard') : item.view === 'network' ? t('share.viewNetwork') : t('share.viewBook');
    return t('share.createdOn', {view, date: formatDisplayDate(item.createdAt, getDateStyle())});
  }
  function shareRow(item) {
    const row = document.createElement('div');
    row.className = 'share-item';
    const text = document.createElement('div'), strong = document.createElement('strong'), small = document.createElement('small');
    strong.textContent = t('share.itemActive');
    small.textContent = t('share.itemMeta', {label: shareLabel(item), count: Number(item.saveCount) || 0});
    const address = document.createElement('span');
    address.className = 'share-row-address';
    address.textContent = shareUrlFor(item.id, item.view);
    address.title = address.textContent;
    text.append(strong, small, address);
    row.append(text);
    {
        const actions = document.createElement('div');
        actions.className = 'share-item-actions';
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.textContent = t('share.copy');
        copy.onclick = async () => {
          try {
            await navigator.clipboard.writeText(shareUrlFor(item.id, item.view));
            $('share-feedback').textContent = t('share.feedback.copied');
          } catch {
            $('share-feedback').textContent = shareCopyFailure();
          }
        };
        const revoke = document.createElement('button');
        revoke.type = 'button';
        revoke.textContent = t('share.revoke');
        revoke.onclick = async () => {
          if (!(await askAppConfirm(t('share.revokeConfirm')))) return;
          revoke.disabled = true;
          const answer = await shareApi.revoke(item.id);
          if (!answer.ok) { $('share-feedback').textContent = shareFailure(answer); revoke.disabled = false; return; }
          forgetOwnPublicTrees();
          // #2990: 마지막 링크를 취소하면 서버가 둘러보기 소개도 끈다 — 그 사실을 한 줄로 알리고 스위치·서재 표시를 맞춘다.
          const discoverStopped = answer.discoverStopped === true;
          $('share-feedback').textContent = discoverStopped ? t('share.feedback.revokedDiscoverOff') : t('share.feedback.revoked');
          if (discoverStopped) void paintShareDiscover();
          if ($('share-url').dataset.shareId === item.id) clearCreatedShare();
          // 이어 불러온 오래된 주소도 화면에 남기고 '지난 주소'로 이동시킨다.
          shareRowsCache = shareRowsCache.map(row => row.id === item.id ? {...row,status:'revoked'} : row);
          renderShareList();
        };
        actions.append(copy, revoke);
        row.append(actions);
      }
      return row;
  }
  function sharePastRow(item) {
    const row = document.createElement('div');
    row.className = 'share-item share-revoked';
    const text = document.createElement('div'), strong = document.createElement('strong'), small = document.createElement('small');
    strong.textContent = t('share.itemRevoked');
    small.textContent = t('share.itemMeta', {label: shareLabel(item), count: Number(item.saveCount) || 0});
    text.append(strong, small);
    row.append(text);
    return row;
  }
  async function loadShareList(cursor = null) {
    const requestId = ++shareListRequestId, treeId = window.LT41?.tree?.id;
    if (!cursor) { shareRowsCache = []; shareNextCursor = null; }
    const answer = await shareApi.list(cursor);
    if (requestId !== shareListRequestId || treeId !== window.LT41?.tree?.id) return;
    if (!answer.ok) {
      if (cursor) $('share-feedback').textContent = shareFailure(answer);
      else $('share-list').textContent = shareFailure(answer);
      return;
    }
    const ids = new Set(shareRowsCache.map(item => item.id));
    for (const item of answer.shares || []) if (!ids.has(item.id)) {
      shareRowsCache.push(item);
      ids.add(item.id);
    }
    shareNextCursor = typeof answer.nextCursor === 'string' && answer.nextCursor ? answer.nextCursor : null;
    renderShareList();
  }
  // #1285 5번: 그림 없는 고르기 칸 옆에 고른 순간의 작은 표지를 붙인다.
  function paintShareMomentThumb() {
    const img = $('share-moment-thumb');
    if (!img) return;
    const chosen = window.LT41?.tree?.moments?.find((m) => m.id === $('share-moment')?.value);
    const src = chosen ? (thumbnailCandidates(chosen)[0] || '') : '';
    img.onerror = () => { img.hidden = true; };
    const show = /^https?:\/\//.test(src);
    img.hidden = !show;
    img.src = show ? src : '';
  }
  function resetSharePreview() {
    ++sharePreviewRequestId;
    sharePreviewKey = ''; sharePreviewToken = '';
    $('share-preview').disabled = false;
    $('share-create').disabled = true;
    $('share-preview-result').hidden = true;
    paintShareSteps('choose');
  }
  function invalidateSharePreview() {
    paintShareMomentThumb();
    resetSharePreview();
    $('share-feedback').textContent = t('share.feedback.selectionChanged');
  }
  async function openSharePanel() {
    if (getSource() !== 'server' || !getMember()?.snapshot().owned || !window.LT41) {
      notify(t('share.notify.needServerTree')); return;
    }
    if (getMember().snapshot().dirty) {
      notify(t('share.notify.waitSave')); return;
    }
    const loadingStyle = loadShareStyle();
    if (loadingStyle) {
      const openStartedAt = Date.now();
      const hash = location.hash;
      try { await loadingStyle; }
      catch { notify(t('share.notify.styleFailed')); return; }
      // 불러오는 동안 Escape를 눌렀으면 이 열기를 취소한다(닫으려던 누름이 사라져 뒤늦게 열리는 것 방지).
      // 여는 신호가 닿기 직전(300ms 안)의 누름도 같은 취소로 본다. 그보다 이른 누름은 이미 다른 것을 닫은 것이므로 새 열기를 막지 않는다.
      if (location.hash !== hash || getSource() !== 'server' || !getMember()?.snapshot().owned ||
          getMember().snapshot().dirty || !window.LT41 || deps.escapePressedRecently?.(openStartedAt - 300)) return;
    }
    const tree = window.LT41.tree, session = ++shareSession;
    sharePanelTreeId = tree.id;
    const opening = ++visibilityAction;
    $('share-moment').replaceChildren();
    for (const moment of tree.moments) {
      const o = document.createElement('option');
      o.value = moment.id; o.textContent = moment.title;
      $('share-moment').append(o);
    }
    $('share-moment').value = window.LT41.momentId;
    paintShareMomentThumb();
    // #368 3차: 처음 열 보기는 설정의 공유 기본값으로 시작한다(공유마다 바꿀 수 있다).
    $('share-view').value = getShareDefaults().view;
    resetSharePreview();
    shareNewMode = false;
    clearCreatedShare();
    ++shareListRequestId;
    paintShareActive([]);
    $('share-feedback').textContent = '';
    paintShareDiscover();
    const visibility = await paintShareVisibility();
    // 앞선 닫기의 재조회가 공개 확인을 무효화해도 이번 열기 자체는 계속한다.
    if (opening !== visibilityAction || window.LT41?.tree?.id !== tree.id) return;
    paintShareLine();
    const loading = document.createElement('p');
    loading.dataset.i18n = 'share.listLoading';
    loading.textContent = t('share.listLoading');
    $('share-list').replaceChildren(loading);
    panel('share-panel');
    await loadShareList();
    // #2711: 비공개 트리면 공유 창 안에서 한 번 묻는다 — 확인하면 공개로 바꾸고 기존 링크를 복사한다(링크가 없으면 미리보기 단계로 안내).
    if (visibility === 'private' && session === shareSession && $('share-panel').open && window.LT41?.tree?.id === tree.id) await askMakePublic(tree.id, session);
  }
  async function askMakePublic(treeId, session) {
    if (!(await askAppConfirm(t('share.makePublicAsk'), { okLabel: t('share.makePublicCopy') }))) return;
    if (session !== shareSession || !$('share-panel').open || window.LT41?.tree?.id !== treeId) return;
    const answer = await shareApi.setTreeVisibility(treeId, 'public');
    if (session !== shareSession || !$('share-panel').open || window.LT41?.tree?.id !== treeId) return;
    if (!answer?.ok) { $('share-feedback').textContent = answer?.message || t('share.makePublicFailed'); return; }
    forgetOwnPublicTrees();
    void paintShareVisibility();
    const active = shareRowsCache.find(item => item.treeId === treeId && liveMemoShare(item));
    if (!active) { $('share-feedback').textContent = t('share.makePublicNoLink'); return; }
    try {
      await navigator.clipboard.writeText(shareUrlFor(active.id, active.view));
      $('share-feedback').textContent = t('share.makePublicCopied');
    } catch { $('share-feedback').textContent = shareCopyFailure(); }
  }

  $('share-menu').onclick = openSharePanel;
  $('share-moment').onchange = invalidateSharePreview;
  $('share-view').onchange = invalidateSharePreview;
  $('share-preview').onclick = async () => {
    const button = $('share-preview'), payload = sharePayload(), session = shareSession;
    const requestId = ++sharePreviewRequestId;
    button.disabled = true;
    $('share-feedback').textContent = t('share.feedback.checkingScope');
    const answer = await shareApi.preview(payload);
    if (requestId !== sharePreviewRequestId || session !== shareSession || payload.treeId !== window.LT41?.tree?.id) return;
    button.disabled = false;
    if (!answer.ok) { $('share-feedback').textContent = shareFailure(answer); return; }
    sharePreviewKey = JSON.stringify(payload);
    sharePreviewToken = answer.preview.previewToken;
    $('share-preview-summary').textContent = t('share.previewSummary', {title: displayTreeTitle(answer.preview.tree.title), count: answer.preview.tree.moments.length}) + (answer.preview.omittedPrivateMedia && uploadsEnabled() ? t('share.previewOmitted', {count: answer.preview.omittedPrivateMedia}) : '');
    $('share-preview-moments').replaceChildren();
    for (const moment of answer.preview.tree.moments) {
      const li = document.createElement('li');
      li.textContent = `${moment.title} · ${t(moment.emotion || 'emotion.unpicked')} · ${formatDisplayDate(moment.date, getDateStyle())}`;
      $('share-preview-moments').append(li);
    }
    $('share-preview-result').hidden = false;
    $('share-create').disabled = false;
    $('share-feedback').textContent = t('share.feedback.previewDone');
    paintShareSteps('ready');
  };
  $('share-create').onclick = async () => {
    const payload = sharePayload(), session = shareSession;
    if (sharePreviewKey !== JSON.stringify(payload)) { invalidateSharePreview(); return; }
    const button = $('share-create');
    ++visibilityAction;
    button.disabled = true;
    $('share-feedback').textContent = t('share.feedback.creating');
    const answer = await shareApi.create({...payload, previewToken: sharePreviewToken});
    if (session !== shareSession || payload.treeId !== window.LT41?.tree?.id) return;
    if (!answer.ok) { $('share-feedback').textContent = shareFailure(answer); button.disabled = false; return; }
    forgetOwnPublicTrees();
    const url = shareUrlFor(answer.share.id, answer.share.view);
    const reelUrl = shareUrlFor(answer.share.id, answer.share.view, {reel: true});
    $('share-url').value = url;
    $('share-url').dataset.shareId = answer.share.id;
    $('share-open').href = url;
    $('share-open').hidden = false;
    $('share-reel-open').href = reelUrl;
    $('share-reel-copy').dataset.url = reelUrl;
    // #2729: 생성 응답의 실제 상태를 그대로 반영한다. 링크 생성이 두 설정을 바꾸지는 않는다.
    void paintShareVisibility(answer.visibility);
    void paintShareDiscover(payload.treeId, answer.discover, answer.listed, answer.pending);
    $('share-created').hidden = false;
    paintShareLineCopy();
    $('share-copy-note').textContent = '';
    $('share-feedback').textContent = t('share.feedback.created');
    sharePreviewKey = ''; sharePreviewToken = '';
    shareNewMode = false;
    paintShareSteps('done');
    await loadShareList();
  };
  $('share-copy').onclick = async () => {
    const input = $('share-url');
    try {
      await navigator.clipboard.writeText(input.value);
      $('share-copy-note').textContent = t('share.feedback.copyDone');
      $('share-feedback').textContent = t('share.feedback.copied');
    } catch {
      input.select();
      $('share-copy-note').textContent = '';
      $('share-feedback').textContent = t('share.feedback.copySelected');
    }
  };
  $('share-reel-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('share-reel-copy').dataset.url || '');
      $('share-copy-note').textContent = t('share.feedback.reelCopied');
      $('share-feedback').textContent = t('share.feedback.reelCopied');
    } catch { $('share-feedback').textContent = shareCopyFailure(); }
  };
  // 공개 여부·둘러보기 소개: 설정과 같은 두 칸 선택(44px). 상태 글 줄은 없다.
  async function paintShareDiscover(treeId = window.LT41?.tree?.id, current = null, currentListed = null, currentPending = null) {
    if (!treeId) return;
    const paintId = Symbol();
    discoverPaints.set(treeId, paintId);
    let discover = typeof current === 'boolean' ? current : null;
    let listed = typeof currentListed === 'boolean' ? currentListed : undefined;
    let pending = typeof currentPending === 'boolean' ? currentPending : undefined;
    if (discover === null) {
      const answer = await shareApi.getTreeDiscover(treeId).then(a => (a?.ok ? a : null)).catch(() => null);
      if (typeof answer?.discover === 'boolean') {
        discover = answer.discover === true;
        listed = typeof answer.listed === 'boolean' ? answer.listed : discover;
        pending = answer.pending === true;
      }
    }
    if (discover === null || paintId !== discoverPaints.get(treeId)) return;
    if (treeId === sharePanelTreeId && treeId === globalThis.window?.LT41?.tree?.id) {
      $('share-disc-off')?.setAttribute('aria-checked', String(discover === false));
      $('share-disc-on')?.setAttribute('aria-checked', String(discover === true));
    }
    deps.rememberDiscover?.(treeId, discover, listed, pending);
  }
  const discOff = $('share-disc-off'); if (discOff) discOff.onclick = async () => { await setDiscover(false); };
  const discOn = $('share-disc-on'); if (discOn) discOn.onclick = async () => { await setDiscover(true); };
  async function setDiscover(next) {
    const treeId = window.LT41?.tree?.id;
    if (!treeId) { $('share-feedback').textContent = t('share.feedback.needTreeForVisibility'); return; }
    const answer = await shareApi.setTreeDiscover(treeId, next);
    $('share-feedback').textContent = answer.ok
      ? (next ? t('share.feedback.discoverOn') : t('share.feedback.discoverOff'))
      : (answer.message || t('share.feedback.discoverFailed'));
    // #2990: 공유 주소 없이 소개를 켜면 서버가 링크를 만들어 준다 — 만들어진 주소가 바로 보이게 목록을 다시 읽는다.
    if (answer.ok) { forgetOwnPublicTrees(); void loadShareList(); }
    void paintShareDiscover();
  }
  async function paintShareVisibility(current = null, visibilityRead = null) {
    const paintId = ++shareVisibilityPaintId;
    const treeId = window.LT41?.tree?.id;
    if (!treeId) return null;
    const answer = current === 'public' || current === 'private' ? current
      : await (visibilityRead || Promise.resolve().then(() => shareApi.getTreeVisibility(treeId))).then(a => (a?.ok ? a.visibility : null)).catch(() => null);
    if ((answer !== 'public' && answer !== 'private') || paintId !== shareVisibilityPaintId || treeId !== globalThis.window?.LT41?.tree?.id) return null;
    const pub = $('share-vis-public'), priv = $('share-vis-private');
    if (pub) pub.setAttribute('aria-checked', String(answer === 'public'));
    if (priv) priv.setAttribute('aria-checked', String(answer === 'private'));
    return answer;
  }
  const visPub = $('share-vis-public'); if (visPub) visPub.onclick = async () => { await setVis('public'); };
  const visPriv = $('share-vis-private'); if (visPriv) visPriv.onclick = async () => { await setVis('private'); };
  async function setVis(next) {
    const treeId = window.LT41?.tree?.id;
    if (!treeId) { $('share-feedback').textContent = t('share.feedback.needTreeForVisibility'); return; }
    const closing = next === 'private';
    if (closing) ++shareSession;
    const action = ++visibilityAction;
    const answer = await shareApi.setTreeVisibility(treeId, next, {closeLinks: closing});
    if (answer.ok || closing) forgetOwnPublicTrees();
    if (closing) {
      // 닫기 응답은 처리 당시의 값이다. 그사이 다른 창에서 다시 공개하거나 주소를 만들 수 있다.
      const visibility = await refreshAfterClosure(treeId);
      if (answer.ok && visibility !== 'private') return;
    }
    if (action !== visibilityAction || treeId !== window.LT41?.tree?.id) return;
    $('share-feedback').textContent = answer.ok
      ? (closing ? t('share.feedback.visibilityPrivate') : t('share.feedback.visibilityPublic'))
      : (answer.message || t('share.feedback.visibilityFailed'));
    if (!closing) return paintShareVisibility();
  }
  async function refreshAfterClosure(treeId, visibilityRead = null) {
    deps.rememberDiscover?.(treeId, null);
    if (treeId !== sharePanelTreeId || treeId !== window.LT41?.tree?.id) return paintShareDiscover(treeId);
    // #3213: 먼저 요청했던 목록·주소가 닫힌 뒤에 와도 다시 채우지 않는다.
    ++shareSession;
    ++shareListRequestId;
    clearCreatedShare();
    resetSharePreview();
    // 확인되지 않은 주소는 다시 읽기 전까지 복사할 수 없다.
    shareRowsCache = []; shareNextCursor = null;
    paintShareActive([]);
    $('share-list').replaceChildren();
    for (const id of ['share-vis-private', 'share-vis-public', 'share-disc-off', 'share-disc-on']) $(id).setAttribute('aria-checked', 'false');
    const [visibility] = await Promise.all([paintShareVisibility(null, visibilityRead), paintShareDiscover(treeId),
      $('share-panel').open ? loadShareList() : null]);
    return visibility;
  }
  // 설정·트리 관리에서 닫아도 같은 서재 표시와 공유 창을 갱신한다.
  globalThis.addEventListener?.('lt41-tree-links-refresh', ({detail}) => {
    if (!detail?.treeId) return;
    detail.waitUntil(refreshAfterClosure(detail.treeId, detail.visibilityRead));
  });

  return {openSharePanel};
}
