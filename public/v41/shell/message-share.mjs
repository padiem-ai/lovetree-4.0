import {displayTreeTitle} from '../tree-name.mjs';
import {formatDisplayDate} from '../book-usability.mjs';
import {thumbnailCandidates} from '../thumb-fallback.mjs';
import {askAppConfirm} from '../confirm.mjs';
import {uploadsEnabled} from '../private-upload.mjs';
import {shareUrlFor,shareCopyFailure} from '../share-link.mjs';
import {lazyPanelStyle} from './lazy-panel.mjs';
import {t, getLang} from '../i18n/index.mjs';

// #1865 3단계: 공유·공개 상태가 바뀌면 내 화면이 기억한 '내 공개 트리 주소'를 지워 다음 화면이 새로 묻게 한다.
const forgetOwnPublicTrees=()=>void import('../same-moment-appeal.mjs').then(m=>m.forgetMyPublicShares(window)).catch(()=>{});

export function createSharePanel(deps) {
  const {$, getSource, getMember, shareApi, notify, panel} = deps;
  // #480 L13: 계정 설정의 날짜 표기. 셸이 넘겨 주지 않으면 기본(dot)으로 적는다 — 새로 만드는 규칙 아님.
  const getDateStyle = deps.getDateStyle || (() => 'dot');
  // #368 3차: 공유 창 시작값(처음 열 보기)은 계정 설정에서 온다. #538: 둘러보기 올림 기본 설정은 공개 기본으로 정리됐다.
  const getShareDefaults = deps.getShareDefaults || (() => ({view: 'book'}));

  const loadShareStyle = lazyPanelStyle($('lt-share-style-source'));
  // #790: 공유 창의 정적 글자는 마크업을 건드리지 않고 화면 언어 사전으로 채운다(ko는 원래 글자 그대로).
  function paintShareLabels() {
    const panel = $('share-panel'); if (!panel || typeof panel.querySelector !== 'function') return;
    const q = (sel) => { try { return panel.querySelector(sel); } catch { return null; } };
    const textOf = (el, key) => { if (!el) return; const text = t(key); if (text && text !== key) el.textContent = text; };
    const attrOf = (el, attr, key) => { if (!el || typeof el.setAttribute !== 'function') return; const text = t(key); if (text && text !== key) el.setAttribute(attr, text); };
    textOf(q('.eyebrow'), 'sharePanel.eyebrow');
    textOf(q('#share-title'), 'sharePanel.title');
    attrOf(q('.panel-heading .close'), 'aria-label', 'sharePanel.closeAria');
    textOf(q('#share-current h3'), 'sharePanel.currentTitle');
    textOf(q('#share-current-copy'), 'sharePanel.copy');
    textOf(q('#share-current-open'), 'sharePanel.open');
    textOf(q('#share-current-reel-copy'), 'sharePanel.reelCopy');
    textOf(q('#share-current-reel-open'), 'sharePanel.reelOpen');
    textOf(q('#share-new-note'), 'sharePanel.newNote');
    textOf(q('#share-start-new'), 'sharePanel.startNew');
    textOf(q('#share-intro'), 'sharePanel.intro');
    textOf(q('#share-line-label'), 'sharePanel.lineLabel');
    attrOf(q('#share-line'), 'placeholder', 'sharePanel.linePlaceholder');
    attrOf(q('#share-line-ai'), 'aria-label', 'sharePanel.lineAiAria');
    textOf(q('#share-line-note'), 'sharePanel.lineNote');
    textOf(q('#share-line-copy'), 'sharePanel.lineCopy');
    textOf(q('.share-discover-row > span'), 'sharePanel.discoverLabel');
    textOf(q('#share-disc-off'), 'sharePanel.discOff');
    textOf(q('#share-disc-on'), 'sharePanel.discOn');
    textOf(q('#share-discover-note'), 'sharePanel.discoverNote');
    textOf(q('.share-visibility-row-2:not(.share-discover-row) > span'), 'sharePanel.visLabel');
    textOf(q('#share-vis-public'), 'sharePanel.visPublic');
    textOf(q('#share-vis-private'), 'sharePanel.visPrivate');
    attrOf(q('#share-steps'), 'aria-label', 'sharePanel.stepsAria');
    textOf(q('#share-steps li[data-step="1"]'), 'sharePanel.step1');
    textOf(q('#share-steps li[data-step="2"]'), 'sharePanel.step2');
    textOf(q('#share-steps li[data-step="3"]'), 'sharePanel.step3');
    const labelText = (selectSel, key) => {
      const select = q(selectSel);
      const label = typeof select?.closest === 'function' ? select.closest('label') : null;
      const node = [...(label?.childNodes || [])].find((n) => n.nodeType === 3 && n.textContent.trim());
      textOf(node, key);
    };
    labelText('#share-moment', 'sharePanel.firstMoment');
    labelText('#share-view', 'sharePanel.firstView');
    textOf(q('#share-view option[value="book"]'), 'sharePanel.viewBook');
    textOf(q('#share-view option[value="board"]'), 'sharePanel.viewBoard');
    textOf(q('#share-view option[value="network"]'), 'sharePanel.viewMap');
    textOf(q('.share-warning strong'), 'sharePanel.scopeTitle');
    textOf(q('.share-warning > p'), 'sharePanel.scopeNote');
    textOf(q('.share-scope-more summary'), 'sharePanel.scopeMore');
    textOf(q('.share-scope-more p'), 'sharePanel.scopeRevoke');
    textOf(q('#share-preview'), 'sharePanel.previewBtn');
    textOf(q('#share-create'), 'sharePanel.createBtn');
    textOf(q('#share-create-reason'), 'sharePanel.createReason');
    textOf(q('#share-preview-result h3'), 'sharePanel.previewTitle');
    textOf(q('#share-created h3'), 'sharePanel.createdTitle');
    attrOf(q('#share-url'), 'aria-label', 'sharePanel.urlAria');
    textOf(q('#share-copy'), 'sharePanel.copy');
    textOf(q('#share-open'), 'sharePanel.open');
    textOf(q('#share-reel-copy'), 'sharePanel.reelCopy');
    textOf(q('#share-reel-open'), 'sharePanel.reelOpen');
    textOf(q('#share-panel > section:last-of-type > h3'), 'sharePanel.myLinks');
    textOf(q('#share-list > p'), 'sharePanel.loading');
  }
  paintShareLabels();
  let sharePreviewKey = '';
  let sharePreviewToken = '';
  let shareVisibilityPaintId = 0, shareDiscoverPaintId = 0;

  function sharePayload() {
    return {treeId: window.LT41?.tree.id || '', entryMomentId: $('share-moment').value, view: $('share-view').value};
  }
  function shareFailure(answer) {
    if (answer.status === 401) return t('sharePanel.errLogin');
    if (answer.code === 'timeout') return t('sharePanel.errTimeout');
    // 화면 언어가 한국어일 때만 서버 한국어 문구를 그대로 쓴다(다른 언어 화면에는 사전 문구).
    return getShareLang() === 'ko' ? (answer.message || t('sharePanel.errFailed')) : t('sharePanel.errFailed');
  }
  function getShareLang() { try { return getLang(); } catch { return 'ko'; } }
  // #369: 단계를 눈에 보이게 — ① 보여 줄 것 고르기 ② 미리보기 ③ 링크 만들기.
  // 지금 단계와 다음에 할 일을 #share-steps·#share-next에 그린다.
  const SHARE_STAGES = {
    choose: {current: 1, next: () => t('sharePanel.stageChoose')},
    ready: {current: 3, next: () => t('sharePanel.stageReady')},
    done: {current: 0, next: () => t('sharePanel.stageDone')}
  };
  function paintShareSteps(stage) {
    const stageInfo = SHARE_STAGES[stage] || SHARE_STAGES.choose;
    for (const li of $('share-steps').children) {
      const step = Number(li.dataset.step);
      li.dataset.state = stageInfo.current === 0 || step < stageInfo.current ? 'done' : step === stageInfo.current ? 'current' : 'todo';
    }
    $('share-next').textContent = typeof stageInfo.next === 'function' ? stageInfo.next() : stageInfo.next;
    // '링크 만들기'가 눌리지 않는 이유를 버튼 옆에 보여 준다.
    $('share-create-reason').hidden = !$('share-create').disabled;
  }
  let shareRowsCache = [], shareNextCursor = null, shareListRequestId = 0;
  let shareNewMode = false;
  // #2129: 이미 만든 주소는 링크 생성 단계보다 먼저 보여 준다.
  function paintShareActive(shares) {
    const treeId = window.LT41?.tree?.id;
    const active = shares.filter(item => item.treeId === treeId && item.origin !== 'auto' && item.status === 'active')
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
      $('share-feedback').textContent = t('sharePanel.copied');
    } catch { $('share-feedback').textContent = shareCopyFailure(); }
  };
  $('share-current-reel-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('share-current-reel-copy').dataset.url || '');
      $('share-feedback').textContent = t('sharePanel.reelCopied');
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
      p.textContent = shareNextCursor ? t('sharePanel.listMore') : t('sharePanel.listEmpty');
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
      summary.textContent = t('sharePanel.pastCount', { count: past.length });
      details.append(summary);
      for (const item of past) details.append(sharePastRow(item));
      host.append(details);
    }
    if (shareNextCursor) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'share-more';
      more.textContent = t('sharePanel.showMore');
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
    const view = item.view === 'board' ? t('sharePanel.viewBoard') : item.view === 'network' ? t('sharePanel.viewMap') : t('sharePanel.viewBook');
    return t('sharePanel.madeOn', { view, date: formatDisplayDate(item.createdAt, getDateStyle()) });
  }
  function shareRow(item) {
    const row = document.createElement('div');
    row.className = 'share-item';
    const text = document.createElement('div'), strong = document.createElement('strong'), small = document.createElement('small');
    strong.textContent = t('sharePanel.activeBadge');
    small.textContent = t('sharePanel.savedCount', { label: shareLabel(item), count: Number(item.saveCount) || 0 });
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
        copy.textContent = t('sharePanel.copy');
        copy.onclick = async () => {
          try {
            await navigator.clipboard.writeText(shareUrlFor(item.id, item.view));
            $('share-feedback').textContent = t('sharePanel.copied');
          } catch {
            $('share-feedback').textContent = shareCopyFailure();
          }
        };
        const revoke = document.createElement('button');
        revoke.type = 'button';
        revoke.textContent = t('sharePanel.revoke');
        revoke.onclick = async () => {
          if (!(await askAppConfirm(t('sharePanel.revokeConfirm')))) return;
          revoke.disabled = true;
          const answer = await shareApi.revoke(item.id);
          if (!answer.ok) { $('share-feedback').textContent = shareFailure(answer); revoke.disabled = false; return; }
          forgetOwnPublicTrees();
          $('share-feedback').textContent = t('sharePanel.revoked');
          if ($('share-url').dataset.shareId === item.id) { $('share-created').hidden = true; }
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
    strong.textContent = t('sharePanel.revokedBadge');
    small.textContent = t('sharePanel.savedCount', { label: shareLabel(item), count: Number(item.saveCount) || 0 });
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
  function invalidateSharePreview() {
    paintShareMomentThumb();
    sharePreviewKey = ''; sharePreviewToken = '';
    $('share-create').disabled = true;
    $('share-preview-result').hidden = true;
    $('share-feedback').textContent = t('sharePanel.selectionChanged');
    paintShareSteps('choose');
  }
  async function openSharePanel() {
    paintShareLabels();
    if (getSource() !== 'server' || !getMember()?.snapshot().owned || !window.LT41) {
      notify(t('sharePanel.needTree')); return;
    }
    if (getMember().snapshot().dirty) {
      notify(t('sharePanel.waitSave')); return;
    }
    const loadingStyle = loadShareStyle();
    if (loadingStyle) {
      const openStartedAt = Date.now();
      const hash = location.hash;
      try { await loadingStyle; }
      catch { notify(t('sharePanel.styleFailed')); return; }
      // 불러오는 동안 Escape를 눌렀으면 이 열기를 취소한다(닫으려던 누름이 사라져 뒤늦게 열리는 것 방지).
      // 여는 신호가 닿기 직전(300ms 안)의 누름도 같은 취소로 본다. 그보다 이른 누름은 이미 다른 것을 닫은 것이므로 새 열기를 막지 않는다.
      if (location.hash !== hash || getSource() !== 'server' || !getMember()?.snapshot().owned ||
          getMember().snapshot().dirty || !window.LT41 || deps.escapePressedRecently?.(openStartedAt - 300)) return;
    }
    const tree = window.LT41.tree;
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
    sharePreviewKey = ''; sharePreviewToken = '';
    shareNewMode = false;
    paintShareActive([]);
    $('share-create').disabled = true;
    $('share-preview-result').hidden = true;
    $('share-created').hidden = true;
    $('share-feedback').textContent = '';
    $('share-copy-note').textContent = '';
    paintShareDiscover();
    const visibility = await paintShareVisibility();
    paintShareSteps('choose');
    paintShareLine();
    panel('share-panel');
    await loadShareList();
    // #2711: 비공개 트리면 공유 창 안에서 한 번 묻는다 — 확인하면 공개로 바꾸고 기존 링크를 복사한다(링크가 없으면 미리보기 단계로 안내).
    if (visibility === 'private' && $('share-panel').open && window.LT41?.tree?.id === tree.id) await askMakePublic(tree.id);
  }
  async function askMakePublic(treeId) {
    if (!(await askAppConfirm(t('share.makePublicAsk'), { okLabel: t('share.makePublicCopy') }))) return;
    if (!$('share-panel').open || window.LT41?.tree?.id !== treeId) return;
    const answer = await shareApi.setTreeVisibility(treeId, 'public');
    if (!answer?.ok) { $('share-feedback').textContent = answer?.message || t('share.makePublicFailed'); return; }
    forgetOwnPublicTrees();
    void paintShareVisibility();
    const active = shareRowsCache.find(item => item.treeId === treeId && item.origin !== 'auto' && item.status === 'active');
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
    const button = $('share-preview'), payload = sharePayload();
    button.disabled = true;
    $('share-feedback').textContent = t('sharePanel.checking');
    const answer = await shareApi.preview(payload);
    button.disabled = false;
    if (!answer.ok) { $('share-feedback').textContent = shareFailure(answer); return; }
    sharePreviewKey = JSON.stringify(payload);
    sharePreviewToken = answer.preview.previewToken;
    $('share-preview-summary').textContent = t('sharePanel.previewSummary', { title: displayTreeTitle(answer.preview.tree.title), count: answer.preview.tree.moments.length }) + (answer.preview.omittedPrivateMedia && uploadsEnabled() ? t('sharePanel.previewSummaryOmitted', { count: answer.preview.omittedPrivateMedia }) : '');
    $('share-preview-moments').replaceChildren();
    for (const moment of answer.preview.tree.moments) {
      const li = document.createElement('li');
      li.textContent = `${moment.title} · ${moment.emotion ? t(moment.emotion) : ''} · ${formatDisplayDate(moment.date, getDateStyle())}`;
      $('share-preview-moments').append(li);
    }
    $('share-preview-result').hidden = false;
    $('share-create').disabled = false;
    $('share-feedback').textContent = t('sharePanel.needPreview');
    paintShareSteps('ready');
  };
  $('share-create').onclick = async () => {
    const payload = sharePayload();
    if (sharePreviewKey !== JSON.stringify(payload)) { invalidateSharePreview(); return; }
    const button = $('share-create');
    button.disabled = true;
    $('share-feedback').textContent = t('sharePanel.creating');
    const answer = await shareApi.create({...payload, previewToken: sharePreviewToken});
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
    void paintShareDiscover(answer.discover);
    $('share-created').hidden = false;
    paintShareLineCopy();
    $('share-copy-note').textContent = '';
    $('share-feedback').textContent = t('sharePanel.createdNew');
    sharePreviewKey = ''; sharePreviewToken = '';
    shareNewMode = false;
    paintShareSteps('done');
    await loadShareList();
  };
  $('share-copy').onclick = async () => {
    const input = $('share-url');
    try {
      await navigator.clipboard.writeText(input.value);
      $('share-copy-note').textContent = t('sharePanel.copiedShort');
      $('share-feedback').textContent = t('sharePanel.copied');
    } catch {
      input.select();
      $('share-copy-note').textContent = '';
      $('share-feedback').textContent = t('sharePanel.selected');
    }
  };
  $('share-reel-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText($('share-reel-copy').dataset.url || '');
      $('share-copy-note').textContent = t('sharePanel.reelCopied');
      $('share-feedback').textContent = t('sharePanel.reelCopied');
    } catch { $('share-feedback').textContent = shareCopyFailure(); }
  };
  // 공개 여부·둘러보기 소개: 설정과 같은 두 칸 선택(44px). 상태 글 줄은 없다.
  async function paintShareDiscover(current = null) {
    const paintId = ++shareDiscoverPaintId;
    const treeId = window.LT41?.tree?.id;
    if (!treeId) return;
    const discover = typeof current === 'boolean' ? current
      : await shareApi.getTreeDiscover(treeId).then(a => a.ok ? a.discover === true : null).catch(() => null);
    if (discover === null || paintId !== shareDiscoverPaintId) return;
    const off = $('share-disc-off'), on = $('share-disc-on');
    if (off) off.setAttribute('aria-checked', String(discover === false));
    if (on) on.setAttribute('aria-checked', String(discover === true));
    deps.rememberDiscover?.(treeId, discover);
  }
  const discOff = $('share-disc-off'); if (discOff) discOff.onclick = async () => { await setDiscover(false); };
  const discOn = $('share-disc-on'); if (discOn) discOn.onclick = async () => { await setDiscover(true); };
  async function setDiscover(next) {
    const treeId = window.LT41?.tree?.id;
    if (!treeId) { $('share-feedback').textContent = t('sharePanel.needTreeVisibility'); return; }
    const answer = await shareApi.setTreeDiscover(treeId, next);
    $('share-feedback').textContent = answer.ok
      ? (next ? t('sharePanel.discOnDone') : t('sharePanel.discOffDone'))
      : (getShareLang() === 'ko' ? (answer.message || t('sharePanel.discFailed')) : t('sharePanel.discFailed'));
    void paintShareDiscover();
  }
  async function paintShareVisibility(current = null) {
    const paintId = ++shareVisibilityPaintId;
    const treeId = window.LT41?.tree?.id;
    if (!treeId) return null;
    const answer = current === 'public' || current === 'private' ? current
      : await Promise.resolve().then(() => shareApi.getTreeVisibility(treeId)).then(a => (a.ok ? a.visibility : null)).catch(() => null);
    if ((answer !== 'public' && answer !== 'private') || paintId !== shareVisibilityPaintId) return null;
    const pub = $('share-vis-public'), priv = $('share-vis-private');
    if (pub) pub.setAttribute('aria-checked', String(answer === 'public'));
    if (priv) priv.setAttribute('aria-checked', String(answer === 'private'));
    return answer;
  }
  const visPub = $('share-vis-public'); if (visPub) visPub.onclick = async () => { await setVis('public'); };
  const visPriv = $('share-vis-private'); if (visPriv) visPriv.onclick = async () => { await setVis('private'); };
  async function setVis(next) {
    const treeId = window.LT41?.tree?.id;
    if (!treeId) { $('share-feedback').textContent = t('sharePanel.needTreeVisibility'); return; }
    const answer = await shareApi.setTreeVisibility(treeId, next);
    if (answer.ok) forgetOwnPublicTrees();
    $('share-feedback').textContent = answer.ok
      ? (next === 'private' ? t('sharePanel.visPrivateDone') : t('sharePanel.visPublicDone'))
      : (getShareLang() === 'ko' ? (answer.message || t('sharePanel.visFailed')) : t('sharePanel.visFailed'));
    void paintShareVisibility();
  }

  return {openSharePanel};
}
