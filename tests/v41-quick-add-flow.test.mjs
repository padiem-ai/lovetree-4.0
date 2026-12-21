import test from 'node:test';
import assert from 'node:assert/strict';
// #327 ② 빠른 추가: 연결은 createQuickAdd를 fake DOM으로 직접 불러 본다(docs/TESTING.md).
// 판정·문구·추출 계산은 tests/v41-quick-add.test.mjs가 함수 호출로 고정한다.
import { createQuickAdd } from '../public/v41/shell/quick-add.mjs';
// #2022: 기본은 꺼짐이다. 이 파일의 끌어다 놓기 시험은 올리기를 켰을 때의 동작을 본다.
globalThis.LT41_UPLOADS_ENABLED = true;
import {
  QUICK_SAVED_TEXT, QUICK_EMPTY_ERROR, QUICK_INVALID_ERROR, DROP_LOGIN_NOTICE, DROP_READONLY_NOTICE, DROP_VEIL_TEXT,
  QUICK_PASTE_LABEL, QUICK_CLEAR_LABEL, QUICK_EMPTY_PREVIEW, QUICK_INVALID_PREVIEW, QUICK_PASTE_EMPTY, QUICK_PASTE_ERROR,
  savedNoticeText, savedTreeCardText, notVideoText, parseQuickUrl
} from '../public/v41/quick-add.mjs';
import { t } from '../public/v41/i18n/index.mjs';
import { formatVideoDuration, searchYoutubeVideos } from '../public/v41/youtube-search.mjs';

function fakeEl(extra = {}) {
  const listeners = {};
  const node = {
    value: '', textContent: '', hidden: false, open: false, dataset: {}, src: '', alt: '', className: '',
    children: [], listeners,
    // #739: 실제 DOM처럼 같은 종류의 귀를 쌓아 두는다 — 덮어 쓰면 '옛 꼬리표 줄의 귀가 남는' 결함을 시험이 못 잡는다.
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    dispatchEvent(event) { this.dispatched.push(event.type); for (const fn of listeners[event.type] || []) fn(event); return true; },
    dispatched: [],
    querySelector: () => null,
    classList: { list: new Set(), add(...names) { for (const n of names) this.list.add(n); }, remove(...names) { for (const n of names) this.list.delete(n); }, contains(name) { return this.list.has(name); } },
    replaceChildren() { this.children = []; },
    append(...kids) { for (const kid of kids) { if (kid && typeof kid === 'object') kid.parentNode = this; this.children.push(kid); } },
    remove() { const p = this.parentNode; if (p?.children) p.children = p.children.filter((k) => k !== this); this.parentNode = null; },
    removeAttribute(name) { delete this.attrs?.[name]; },
    attrs: {},
    focus() { this.focused = (this.focused || 0) + 1; },
    close() { this.open = false; },
    showModal() { this.open = true; }
  };
  return Object.assign(node, extra);
}

function harness({ source = 'server', owned = true, writable = true, current = 'track59-sketchbook.html', finePointer = true, applyImpl = null, attachFiles = null, clipboard = null, listTrees = null, saveTagsImpl = null, fetchImpl = null, memberStatus = null, videoDup = null, slowSaveMs, titleAttempts, titleRetryMs, savedTitleRetryMs, titleWaitMs = 0 } = {}) {
  const calls = { apply: [], notify: [], panel: [], choose: [], openEditor: [], login: [], resume: [], attach: [], writeOpen: [], writeShow: [], requestClose: [], reset: 0, saveTags: [] };
  const els = {};
  // #425: 고르기 창·빠른 추가·편집기가 한 창(write-panel)으로 합쳐졌다.
  const need = ['write-panel', 'write-tabs', 'write-tab-easy', 'write-tab-detailed', 'write-easy', 'write-detailed', 'write-menu', 'quick-form', 'quick-url', 'quick-paste', 'quick-preview', 'quick-error', 'quick-submit', 'quick-notice', 'quick-refine', 'quick-saved', 'quick-saved-thumb', 'quick-saved-text', 'quick-saved-refine', 'drop-veil', 'drop-veil-text', 'moment-form'];
  for (const id of need) els[id] = fakeEl();
  els['quick-url'].dispatched = [];
  els['moment-form'] = fakeEl({ elements: { url: fakeEl() } });
  const editorMedia = fakeEl(), quickMedia = fakeEl();
  els['moment-form'].querySelector = sel => sel === '[data-media-file]' ? editorMedia : null;
  els['quick-form'].querySelector = sel => sel === '[data-media-file]' ? quickMedia : null;

  const member = {
    status: () => (memberStatus ? memberStatus() : { phase: 'synced', dirty: false }),
    snapshot: () => ({ owned, writable, subject: 'sub_test0003', dirty: false }),
    apply: (...args) => { calls.apply.push(args); if (applyImpl) return applyImpl(...args); return { treeId: 'tree-inbox', momentId: 'm-new' }; },
    state: () => null
  };
  const uploadsCalls = [];
  const docListeners = {};
  const doc = {
    createElement: tag => fakeEl({ tagName: tag }),
    addEventListener(type, fn) { docListeners[type] = fn; }
  };
  const saved = { LTMedia: globalThis.LTMedia, Event: globalThis.Event };
  globalThis.LTMedia = {
    describe: (url) => {
      const v = String(url ?? '');
      const m = v.match(/youtube\.com\/watch\?v=([\w-]+)/) || v.match(/youtu\.be\/([\w-]+)/) || v.match(/youtube\.com\/shorts\/([\w-]+)/);
      if (m) return { kind: 'youtube', videoId: m[1], label: 'YouTube 영상', openUrl: `https://www.youtube.com/watch?v=${m[1]}`, loadUrl: `https://i.ytimg.com/vi/${m[1]}/hqdefault.jpg` };
      try { const u = new URL(v); return ['http:', 'https:'].includes(u.protocol) ? { kind: 'link', label: u.hostname, openUrl: u.href } : { kind: 'invalid', openUrl: '' }; }
      catch { return { kind: 'none', openUrl: '' }; }
    }
  };
  const api = createQuickAdd({
    $: id => { if (!els[id]) els[id] = fakeEl(); return els[id]; },
    document: doc,
    getMember: () => member,
    getSource: () => source,
    getCurrent: () => current,
    notify: text => calls.notify.push(text),
    panel: id => calls.panel.push(id),
    openSettingsData: () => { calls.settingsData = (calls.settingsData || 0) + 1; },
    choose: (treeId, momentId) => calls.choose.push([treeId, momentId]),
    openEditor: (mode, parentId) => calls.openEditor.push([mode, parentId]),
    // #453 A: 예시·백업 파일을 보던 중이면 로그인 화면 대신 내 기록으로 돌아온다.
    resumeMember: intent => calls.resume.push(intent),
    // #453 B: 창을 열 때 편집기 기준값을 비운다.
    resetEditorBaseline: () => { calls.reset += 1; },
    openLoginStart: intent => calls.login.push(intent),
    // #425: 한 창의 탭 — 어떤 탭으로 열었는지 기록한다.
    // #425: 한 창 — 탭 기록과 창 열림 흉내를 함께 둔다.
    writePanel: { open: (tab) => { calls.writeOpen.push(tab ?? 'from-settings'); els['write-panel'].open = true; }, show: (tab) => { calls.writeShow.push(tab); }, tab: () => 'easy' },
    requestClose: (id) => calls.requestClose.push(id),
    mountUpload: options => { uploadsCalls.push(options); return { busy: false, reset() {} }; },
    attachFiles: attachFiles || ((input, file) => { calls.attach.push([input === editorMedia ? 'editor' : 'quick', file]); return true; }),
    isFinePointer: () => finePointer,
    fetchImpl: fetchImpl || (async () => ({ ok: false })),
    ...(Number.isFinite(titleAttempts) ? { titleAttempts } : {}),
    ...(Number.isFinite(titleRetryMs) ? { titleRetryMs } : {}),
    ...(Number.isFinite(savedTitleRetryMs) ? { savedTitleRetryMs } : {}),
    titleWaitMs,
    // #627 PR B: 담은 직후 꼬리표 줄의 저장 한 곳 — 기록만 두고 성공으로 돌려준다.
    // 하은 2회차 ④ 재현: saveTagsImpl로 실패·기록을 바꿔 본다.
    saveTags: payload => { calls.saveTags.push(payload); if (saveTagsImpl) return saveTagsImpl(payload); return { ok: true, keywords: payload.keywords, changed: true }; },
    // 하은 2회차 ④ 재현: 안내판이 들고 있는 순간의 '지금 자리'를 찾을 때 쓴다(옮기기·지우기 흉내).
    ...(listTrees ? { listTrees } : {}),
    ...(videoDup ? { videoDup } : {}),
    ...(Number.isFinite(slowSaveMs) ? { slowSaveMs } : {}),
    ...(clipboard ? { readClipboard: clipboard } : {})
  });
  const restore = () => { globalThis.LTMedia = saved.LTMedia; globalThis.Event = saved.Event; };
  return { api, els, calls, docListeners, editorMedia, quickMedia, uploadsCalls, restore };
}

const URL_OK = 'https://www.youtube.com/watch?v=abc12345678';
const URL_SHORTS = 'https://www.youtube.com/shorts/9NXOCr-T8LU';
const FALLBACK_TITLE = '유튜브 영상';

function previewParts(els) {
  const nodes = els['quick-preview'].children || [];
  const media = nodes.find((node) => node.className === 'quick-preview-media') || null;
  const meta = nodes.find((node) => node.className === 'quick-preview-meta') || null;
  const tag = meta?.children?.find((node) => node.className === 'quick-preview-tag') || null;
  const title = meta?.children?.find((node) => node.className === 'quick-preview-title') || null;
  const channel = meta?.children?.find((node) => node.className === 'quick-preview-channel') || null;
  const expand = meta?.children?.find((node) => node.className === 'quick-preview-expand') || null;
  const status = meta?.children?.find((node) => node.className === 'quick-saved-status') || null;
  const actions = meta?.children?.find((node) => node.className === 'quick-saved-actions') || null;
  const view = actions?.children?.find((node) => (node.className || '').includes('quick-saved-view')) || null;
  return { nodes, media, meta, tag, title, channel, expand, status, view };
}

test('진입(#425): 서버·편집 가능이면 한 창을 열고, 탭은 설정값(없으면 쉬운 추가)으로 둔다', async () => {
  const h = harness();
  try {
    h.api.openWrite();
    assert.equal(h.els['write-panel'].open, true, '한 창이 열린다');
    assert.deepEqual(h.calls.writeOpen, ['from-settings'], '먼저 보일 탭은 설정값이 정한다');
    assert.deepEqual(h.calls.login, []);
  } finally { h.restore(); }
});

test('진입: 로그인했으면 예시·백업 파일에서도 내 기록으로 돌아와 열고, 로그아웃은 기존 로그인 안내다', () => {
  // #453 A: 로그인한 계정이 예시를 둘러보는 중이면 ＋ 순간 추가가 로그인 화면으로 보내지 않는다.
  for (const source of ['example', 'file', 'share']) {
    const h = harness({ source });
    try {
      h.api.openWrite();
      assert.equal(h.els['write-panel'].open, false, `${source}: 내 기록을 불러오기 전에는 창을 열지 않는다`);
      assert.deepEqual(h.calls.resume, ['write'], `${source}: 내 기록으로 돌아온 뒤 다시 연다`);
      assert.deepEqual(h.calls.login, [], `${source}: 로그인 화면으로 보내지 않는다`);
    } finally { h.restore(); }
  }
  for (const source of ['example', 'file', 'share']) {
    const h = harness({ source, owned: false });
    try {
      h.api.openWrite();
      assert.deepEqual(h.calls.login, ['new-tree'], `${source}: 로그아웃 상태는 기존 로그인 안내로 보낸다`);
      assert.deepEqual(h.calls.resume, [], `${source}: 돌아올 계정이 없다`);
    } finally { h.restore(); }
  }
  const h = harness({ writable: false });
  try {
    h.api.openWrite();
    assert.equal(h.els['write-panel'].open, false);
    assert.deepEqual(h.calls.notify, [DROP_READONLY_NOTICE]);
    assert.equal(h.calls.settingsData, 1, '설정 "내 데이터"를 연다');
  } finally { h.restore(); }
});

test('쉬운 추가로 열면 한 창의 쉬운 추가 탭이고, 칸은 비어 있다', () => {
  const quick = harness();
  try {
    quick.els['quick-url'].value = '';
    quick.els['quick-url'].listeners.input[0]();
    quick.api.openQuick();
    assert.deepEqual(quick.calls.writeOpen, ['easy'], '탭은 쉬운 추가로 열린다');
    assert.equal(quick.els['write-panel'].open, true, '한 창을 연다');
    assert.equal(quick.els['quick-url'].value, '', '열 때는 칸을 비운다');
    assert.equal(quick.els['quick-preview'].dataset.state, 'empty', '빈 상태 카드');
    assert.equal(quick.els['quick-preview'].children[0].className, 'quick-preview-empty');
    assert.equal(quick.els['quick-preview'].children[0].textContent, QUICK_EMPTY_PREVIEW);
    assert.equal(quick.els['quick-submit'].disabled, true, '주소가 없으면 담기 버튼은 흐림(disabled)');
    assert.equal(quick.els['quick-paste'].textContent, QUICK_PASTE_LABEL, '알약은 붙여넣기');
  } finally { quick.restore(); }

});

test('끌어다 놓기(#425 2번): 사진은 늘 자세한 추가로 가고, 주소는 열려 있는 화면을 따른다', () => {
  const image = { type: 'image/png' };
  const withEditor = harness();
  try {
    withEditor.els['write-panel'].open = true; withEditor.els['write-easy'].hidden = true;
    withEditor.docListeners.drop({ dataTransfer: { types: ['Files'], files: [image], getData: () => '' }, preventDefault() {} });
    assert.deepEqual(withEditor.calls.apply, []);
    assert.deepEqual(withEditor.calls.attach, [['editor', image]], '자세한 추가 탭의 사진 칸으로 넣는다');
  } finally { withEditor.restore(); }

  const plain = harness();
  try {
    plain.docListeners.drop({ dataTransfer: { types: ['Files'], files: [image], getData: () => '' }, preventDefault() {} });
    assert.deepEqual(plain.calls.openEditor, [['add', undefined]], '쉬운 추가가 열려 있어도 자세한 추가를 연다');
    assert.deepEqual(plain.calls.attach, [['editor', image]], '사진은 자세한 추가 업로더로만 간다');
    assert.deepEqual(plain.calls.apply, [], '사진은 업로드가 끝난 뒤에 담는다(onUploaded)');
  } finally { plain.restore(); }
});

test('미리보기: YouTube·Shorts는 작은 한 줄(썸네일+제목+채널+크게 보기), 링크는 태그+제목, 지원 안 함은 같은 틀에 안내', () => {
  const h = harness();
  try {
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    let parts = previewParts(h.els);
    assert.equal(h.els['quick-preview'].dataset.state, 'youtube');
    assert.equal(parts.media.children[0].tagName, 'img');
    assert.equal(parts.media.children[0].referrerPolicy, 'no-referrer');
    assert.equal(parts.media.children[0].src, 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg', '썸네일은 기존 describe 판정을 쓴다');
    assert.equal(parts.tag, null, '#2788 후속: 영상 줄에는 태그 대신 채널과 크게 보기');
    assert.ok(parts.channel, '채널 자리');
    assert.equal(parts.expand.textContent, '▶ 크게 보기');
    assert.equal(h.els['quick-preview'].dataset.video, 'yes');
    assert.equal(parts.title.textContent, FALLBACK_TITLE, 'oEmbed 전에는 저장 제목과 같은 기존 규칙');
    assert.equal(h.els['quick-submit'].disabled, false, '담을 수 있는 주소면 버튼이 눌린다');
    assert.equal(h.els['quick-paste'].textContent, QUICK_CLEAR_LABEL, '값이 생기면 알약은 지우기');

    h.els['quick-url'].value = URL_SHORTS;
    h.els['quick-url'].listeners.input[0]();
    parts = previewParts(h.els);
    assert.equal(h.els['quick-preview'].dataset.state, 'youtube', 'Shorts도 같은 작은 영상 줄');
    assert.ok(parts.expand);

    h.els['quick-url'].value = 'https://example.com/a';
    h.els['quick-url'].listeners.input[0]();
    parts = previewParts(h.els);
    assert.equal(parts.media, null, '일반 링크에는 썸네일이 없다');
    assert.equal(parts.tag.textContent, 'example.com');
    assert.equal(parts.title.textContent, 'example.com에서 간직한 순간');
    assert.equal(h.els['quick-submit'].disabled, false);

    h.els['quick-url'].value = 'notaurl';
    h.els['quick-url'].listeners.input[0]();
    assert.equal(h.els['quick-preview'].dataset.state, 'invalid');
    assert.equal(h.els['quick-preview'].children[0].className, 'quick-preview-invalid');
    assert.equal(h.els['quick-preview'].children[0].textContent, QUICK_INVALID_PREVIEW, '같은 틀에 안내');
    assert.equal(h.els['quick-error'].textContent, '', '미리보기 안내가 곧 오류 안내다(중복 문구 없음)');
    assert.equal(h.els['quick-submit'].disabled, true, '지원하지 않는 주소는 담기 흐림');

    h.els['quick-url'].value = '';
    h.els['quick-url'].listeners.input[0]();
    assert.equal(h.els['quick-preview'].children[0].textContent, QUICK_EMPTY_PREVIEW, '빈 칸은 빗금 안내로 돌아간다');
    assert.equal(h.els['quick-error'].textContent, '', '빈 칸은 오류가 아니다');
  } finally { h.restore(); }
});

// #2553(CTO 검토): 썸네일을 못 불러오면 깨진 그림 대신 빈 자리만 남기고, 초점이 풀리면 주소 앞부분부터 보인다.
test('#2553 미리보기: 썸네일 로딩 실패 시 빈 자리만 남는다', () => {
  const h = harness();
  try {
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    let parts = previewParts(h.els);
    assert.equal(h.els['quick-preview'].dataset.media, 'yes', '썸네일이 있으면 미디어 자리로 보인다');
    parts.media.children[0].dispatchEvent({ type: 'error' });
    parts = previewParts(h.els);
    assert.equal(parts.media, null, '못 불러온 썸네일 자리는 지운다');
    assert.equal(h.els['quick-preview'].dataset.media, 'no');
  } finally { h.restore(); }
});

test('#2553 주소 칸: 초점이 풀리면 글자를 맨 앞으로 되돌린다', () => {
  const h = harness();
  try {
    h.els['quick-url'].scrollLeft = 120;
    h.els['quick-url'].dispatchEvent({ type: 'blur' });
    assert.equal(h.els['quick-url'].scrollLeft, 0, '반쯤 잘린 채로 두지 않는다');
    h.els['quick-url'].scrollLeft = 120;
    h.api.openQuick(URL_OK);
    assert.equal(h.els['quick-url'].scrollLeft, 0, '주소로 채워 열 때도 앞부분부터 보인다');
  } finally { h.restore(); }
});

test('저장: apply("quickAdd",{url}) 한 번 → ✓ 안내·지금 다듬기·칸 비움·초점 유지(연속 추가)', () => {
  const h = harness();
  try {
    h.els['write-panel'].open = true;
    h.api.renderPreview();
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.deepEqual(h.calls.apply, [['quickAdd', { url: URL_OK }, undefined, undefined]], '로컬1 계약 그대로 한 번');
    assert.equal(h.els['quick-notice'].textContent, savedTreeCardText(t('quickAdd.inbox')), '#2949: 담은 결과는 실제 트리 이름으로 말한다');
    assert.equal(h.els['quick-notice'].hidden, false);
    assert.equal(h.els['quick-refine'].hidden, false, '지금 다듬기가 안내 줄에 보인다');
    assert.equal(h.els['quick-refine'].dataset.treeId, 'tree-inbox');
    assert.equal(h.els['quick-refine'].dataset.momentId, 'm-new');
    assert.equal(h.els['quick-url'].value, '', '칸을 비워 연속 추가');
    assert.ok(h.els['quick-url'].focused, '초점을 유지한다');
    assert.equal(h.els['quick-submit'].disabled, true, '칸을 비우면 다시 흐림');
    assert.equal(h.els['quick-submit'].textContent, t('quickAdd.nextSubmit'), '#2949: 끝나면 다음 영상 담기');
    assert.equal(h.els['quick-preview'].dataset.state, 'saved', '#2949: 담은 결과 카드가 미리보기 자리에 남는다');
    const saved = previewParts(h.els);
    assert.equal(saved.title.textContent, FALLBACK_TITLE, '카드에 순간 제목이 보인다');
    assert.equal(saved.status.textContent, savedTreeCardText(t('quickAdd.inbox')), '카드가 담은 트리 이름을 말한다');
    assert.equal(saved.view.textContent, t('quickAdd.viewTree'), '카드에 트리에서 보기 단추가 있다');
    assert.equal(h.els['quick-hint'].textContent, t('quickAdd.nextHint'), '다음 링크를 붙여 넣으라는 안내');
  } finally { h.restore(); }
});

test('#2945 저장: 다른 트리에 담으면 안내·카드가 그 트리 이름을 말한다', () => {
  const trees = [
    { id: 'tree-b', title: 'RIIZE 무대·직캠', moments: [] },
    { id: 'tree-inbox', title: '모아둔 순간', inbox: true, moments: [] }
  ];
  const h = harness({
    listTrees: () => trees,
    applyImpl: () => ({ treeId: 'tree-b', momentId: 'm-riize' })
  });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.equal(h.els['quick-notice'].textContent, savedTreeCardText('RIIZE 무대·직캠'), '고른 트리 이름을 그대로 쓴다');
    assert.equal(h.els['quick-notice'].textContent.includes('모아둔 순간'), false, '트리를 골랐으면 분류 이름을 쓰지 않는다');
    assert.equal(previewParts(h.els).status.textContent, savedTreeCardText('RIIZE 무대·직캠'), '결과 카드도 같은 이름');
    assert.equal(h.els['quick-preview'].dataset.state, 'saved', '결과 카드는 미리보기 자리');
    previewParts(h.els).view.listeners.click[0]();
    assert.deepEqual(h.calls.requestClose, ['write-panel'], '트리에서 보기는 창을 닫는다');
    assert.deepEqual(h.calls.choose.at(-1), ['tree-b', 'm-riize'], '담은 순간 자리로 이동한다');
  } finally { h.restore(); }
});

test('#2949 저장: 영상 주소가 아닌 유튜브 주소는 담기 전에 막고 다음 링크로 바꾼다', () => {
  const h = harness();
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = 'https://www.youtube.com/feed/subscriptions';
    h.els['quick-url'].listeners.input[0]();
    assert.equal(h.els['quick-preview'].dataset.state, 'notvideo');
    assert.equal(h.els['quick-preview'].children[0].textContent, notVideoText(parseQuickUrl('https://www.youtube.com/feed/subscriptions', () => ({ kind: 'link', openUrl: 'https://x' }))), '영상 주소가 아니라는 안내');
    assert.equal(h.els['quick-submit'].disabled, true, '담기 단추를 막는다');
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.equal(h.calls.apply.length, 0, '담지 않는다');
    assert.match(h.els['quick-error'].textContent, /영상 주소가 아니에요/);
    h.els['quick-url'].value = 'https://www.youtube.com/playlist?list=PL123';
    h.els['quick-url'].listeners.input[0]();
    assert.match(h.els['quick-preview'].children[0].textContent, /재생목록에서 가져오기/, '재생목록이면 가져오기 안내');
    assert.equal(h.calls.apply.length, 0);
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    assert.equal(h.els['quick-preview'].dataset.state, 'youtube', '영상 주소를 넣으면 새 미리보기');
    assert.equal(h.els['quick-submit'].disabled, false);
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.equal(h.calls.apply.length, 1, '영상 주소만 담는다');
    assert.equal(h.els['quick-preview'].dataset.state, 'saved', '담은 뒤 결과 카드');
    h.els['quick-url'].value = URL_SHORTS;
    h.els['quick-url'].listeners.input[0]();
    assert.equal(h.els['quick-preview'].dataset.state, 'youtube', '다음 링크를 붙이면 담김 카드가 새 미리보기로 바뀐다');
    assert.equal(h.els['quick-hint'].textContent, t('quickAdd.dropHint'), '기본 안내로 돌아간다');
  } finally { h.restore(); }
});

test('#2958 중복 안내 건너뛰기: 주소 칸을 비우고 닫기 확인이 필요한 더러운 상태를 남기지 않는다', () => {
  const tree = { id: 'tree-inbox', title: '모아둔 순간', inbox: true, moments: [{ id: 'm-old', title: '이미 담은 영상', date: '2026-12-01', url: URL_OK }] };
  let dup = null;
  const h = harness({ listTrees: () => [tree], videoDup: { open: (info) => { dup = info; } } });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.equal(h.calls.apply.length, 0, '건너뛰기 전에는 담지 않는다');
    assert.ok(dup, '같은 영상이면 중복 안내를 연다');
    assert.equal(typeof dup.onSkip, 'function');
    dup.onSkip();
    assert.equal(h.els['quick-url'].value, '', '건너뛰면 주소 칸을 비운다');
    assert.equal(h.els['quick-preview'].dataset.state, 'empty', '미리보기도 빈 상태로 돌아간다');
    assert.equal(h.els['quick-submit'].disabled, true, '담기 단추도 꺼진다');
    assert.equal(h.els['quick-submit'].textContent, t('quickAdd.submitInbox'));
  } finally { h.restore(); }
});

test('#2958 저장: 오래 걸리는 저장 확인은 이유·다시 시도 안내를 보여 주고 끝나면 거둔다', async () => {
  let status = { phase: 'synced', dirty: false };
  const h = harness({ memberStatus: () => status, slowSaveMs: 15 });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = 'https://example.com/slow-save';
    h.els['quick-url'].listeners.input[0]();
    status = { phase: 'syncing', dirty: true };
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.equal(h.els['quick-submit'].textContent, t('quickAdd.saving'));
    assert.equal(h.els['quick-notice'].hidden, true, '보통 저장 중에는 새 줄을 끼우지 않는다');
    await new Promise(resolve => setTimeout(resolve, 40));
    assert.equal(h.els['quick-notice'].hidden, false, '오래 걸리면 안내 줄이 보인다');
    assert.equal(h.els['quick-notice'].textContent, t('quickAdd.saveSlow'));
    assert.match(h.els['quick-notice'].textContent, /다시 시도/);
    status = { phase: 'synced', dirty: false };
    h.api.onSaveStatus(status);
    assert.equal(h.els['quick-preview'].dataset.state, 'saved', '저장이 끝나면 담김 카드');
    assert.equal(h.els['quick-notice'].textContent, savedTreeCardText(t('quickAdd.inbox')));
  } finally { h.restore(); }
});

test('#2949 저장: 기다리는 동안 다음 주소를 넣으면 저장이 끝나도 새 미리보기와 담기 단추를 유지한다', () => {
  let status = { phase: 'synced', dirty: false };
  const h = harness({ memberStatus: () => status });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    status = { phase: 'syncing', dirty: true };
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.equal(h.els['quick-submit'].disabled, true, '저장 중에는 담기 단추가 막힌다');
    assert.equal(h.els['quick-submit'].textContent, t('quickAdd.saving'));
    h.els['quick-url'].value = URL_SHORTS;
    h.els['quick-url'].listeners.input[0]();
    status = { phase: 'synced', dirty: false };
    h.api.onSaveStatus(status);
    assert.equal(h.els['quick-url'].value, URL_SHORTS, '사용자가 넣은 다음 주소를 지우지 않는다');
    assert.equal(h.els['quick-preview'].dataset.state, 'youtube', '담김 카드가 다음 주소 미리보기를 덮지 않는다');
    assert.equal(previewParts(h.els).status, null, '담김 카드 상태가 아니다');
    assert.equal(h.els['quick-submit'].disabled, false, '다음 주소를 바로 담을 수 있다');
    assert.notEqual(h.els['quick-submit'].textContent, t('quickAdd.nextSubmit'));
    assert.equal(h.els['quick-hint'].textContent, t('quickAdd.dropHint'));
  } finally { h.restore(); }
});

test('저장: 새 입력을 시작하면 지난 안내가 즉시 사라진다(#343 버그)', () => {
  const h = harness();
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.equal(h.els['quick-notice'].hidden, false, '저장 직후에는 보인다');
    h.els['quick-url'].value = URL_SHORTS;
    h.els['quick-url'].listeners.input[0]();
    assert.equal(h.els['quick-notice'].textContent, '', '새 입력이 시작되면 지난 안내를 비운다');
    assert.equal(h.els['quick-notice'].hidden, true);
    assert.equal(h.els['quick-refine'].hidden, true, '지난 순간의 다듬기 링크도 함께 비운다');
    assert.equal(h.els['quick-refine'].dataset.momentId, '');
  } finally { h.restore(); }
});

test('붙여넣기 알약: 값이 있으면 지우기, 비었으면 클립보드에서 읽어 미리보기를 띄운다', async () => {
  const clear = harness();
  try {
    clear.els['quick-url'].value = URL_OK;
    clear.els['quick-url'].listeners.input[0]();
    await clear.api.togglePaste();
    assert.equal(clear.els['quick-url'].value, '', '값이 있으면 지운다');
    assert.equal(clear.els['quick-paste'].textContent, QUICK_PASTE_LABEL);
    assert.equal(clear.els['quick-preview'].dataset.state, 'empty');
    assert.ok(clear.els['quick-url'].focused);
  } finally { clear.restore(); }

  const paste = harness({ clipboard: async () => `  ${URL_SHORTS}  ` });
  try {
    await paste.api.togglePaste();
    assert.equal(paste.els['quick-url'].value, URL_SHORTS, '앞뒤 공백은 지운다');
    assert.equal(paste.els['quick-paste'].textContent, QUICK_CLEAR_LABEL);
    const parts = previewParts(paste.els);
    assert.equal(paste.els['quick-preview'].dataset.video, 'yes', '읽은 주소로 바로 미리보기');
    assert.ok(parts.expand);
    assert.ok(paste.els['quick-url'].focused);
  } finally { paste.restore(); }

  const empty = harness({ clipboard: async () => '   ' });
  try {
    await empty.api.togglePaste();
    assert.deepEqual(empty.calls.notify, [QUICK_PASTE_EMPTY]);
    assert.equal(empty.els['quick-url'].value, '');
  } finally { empty.restore(); }

  const denied = harness({ clipboard: async () => { throw new Error('denied'); } });
  try {
    await denied.api.togglePaste();
    assert.deepEqual(denied.calls.notify, [QUICK_PASTE_ERROR], '읽기 실패는 직접 붙여 넣기로 안내');
    assert.ok(denied.els['quick-url'].focused);
  } finally { denied.restore(); }
});

test('저장: 빈 칸·잘못된 주소는 막고, 도메인이 던지면 그 문구를 보여 준다', () => {
  const h = harness();
  try {
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.equal(h.els['quick-error'].textContent, QUICK_EMPTY_ERROR);
    assert.deepEqual(h.calls.apply, [], '빈 칸은 저장하지 않는다');
    assert.ok(h.els['quick-url'].focused);

    h.els['quick-url'].value = 'notaurl';
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.equal(h.els['quick-error'].textContent, QUICK_INVALID_ERROR);
    assert.deepEqual(h.calls.apply, []);
  } finally { h.restore(); }
});

test('저장: 도메인이 던지면 그 문구를 그대로 보여 주고 안내는 내지 않는다', () => {
  const h = harness({ applyImpl: () => { throw new Error('트리는 50개까지 만들 수 있어요.'); } });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-notice'].hidden = true;
    h.els['quick-url'].value = URL_OK;
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.equal(h.els['quick-error'].textContent, '트리는 50개까지 만들 수 있어요.');
    assert.equal(h.els['quick-notice'].hidden, true, '실패했으니 담았다는 안내가 없다');
    assert.equal(h.els['quick-url'].value, URL_OK, '실패하면 칸을 비우지 않는다');
  } finally { h.restore(); }
});

test('저장: 모달이 닫힌 채 끌어다 놓으면 아래 안내판에 썸네일과 지금 다듬기를 보여 준다', () => {
  const h = harness();
  try {
    h.api.saveUrl(URL_OK);
    assert.equal(h.els['quick-saved'].hidden, false);
    assert.equal(h.els['quick-saved-text'].textContent, QUICK_SAVED_TEXT);
    assert.equal(h.els['quick-saved-thumb'].src, 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg');
    assert.equal(h.els['quick-saved-refine'].hidden, false);
    assert.ok(h.api.state().savedTimer, '20초 뒤 숨기는 타이머가 선다');
    h.els['quick-saved-refine'].onclick();
    assert.deepEqual(h.calls.choose, [['tree-inbox', 'm-new']], '그 순간의 자세한 편집');
    assert.deepEqual(h.calls.openEditor, [['edit', undefined]]);
    assert.equal(h.els['quick-saved'].hidden, true);
  } finally { h.restore(); }
});

test('끌어다 놓기: 놓으면 바로 저장하고, 모달 위에서는 칸에 넣어 미리보기만 한다', () => {
  const shell = harness();
  try {
    shell.docListeners.drop({ dataTransfer: { types: ['text/uri-list'], getData: t => t === 'text/uri-list' ? URL_OK : '' }, preventDefault() {} });
    assert.deepEqual(shell.calls.apply, [['quickAdd', { url: URL_OK }, undefined, undefined]], '셸 어디에나 놓으면 바로 담는다');
    assert.equal(shell.els['drop-veil'].hidden, true, '놓은 뒤 덮개를 거둔다');
  } finally { shell.restore(); }

  const modal = harness();
  try {
    modal.els['write-panel'].open = true;
    modal.docListeners.drop({ dataTransfer: { types: ['text/uri-list'], getData: t => t === 'text/uri-list' ? URL_OK : '' }, preventDefault() {} });
    assert.deepEqual(modal.calls.apply, [], '모달 위에서는 저장하지 않는다');
    assert.equal(modal.els['quick-url'].value, URL_OK);
    assert.ok(modal.els['quick-url'].focused);
    assert.equal(modal.els['quick-preview'].dataset.state, 'youtube', '놓은 주소로 미리보기');
  } finally { modal.restore(); }

  const editor = harness();
  try {
    editor.els['write-panel'].open = true; editor.els['write-easy'].hidden = true;
    editor.docListeners.drop({ dataTransfer: { types: ['text/plain'], getData: t => t === 'text/plain' ? URL_OK : '' }, preventDefault() {} });
    assert.deepEqual(editor.calls.apply, [], '자세한 추가 화면에서는 저장하지 않는다');
    assert.equal(editor.els['moment-form'].elements.url.value, URL_OK, '주소 칸에 넣는다');
    assert.deepEqual(editor.els['moment-form'].elements.url.dispatched, ['input'], 'input을 알려 미리보기를 띤다');
  } finally { editor.restore(); }
});

test('끌어다 놓기: 이미지 파일은 자세한 추가 업로더로, 로그아웃·공유는 받지 않는다', () => {
  const image = { type: 'image/png' };
  const withEditor = harness();
  try {
    withEditor.els['write-panel'].open = true; withEditor.els['write-easy'].hidden = true;
    withEditor.docListeners.drop({ dataTransfer: { types: ['Files'], files: [image], getData: () => '' }, preventDefault() {} });
    assert.deepEqual(withEditor.calls.apply, []);
    assert.deepEqual(withEditor.calls.attach, [['editor', image]], '자세한 추가 화면의 사진 칸으로 넣는다');
  } finally { withEditor.restore(); }

  const plain = harness();
  try {
    plain.docListeners.drop({ dataTransfer: { types: ['Files'], files: [image], getData: () => '' }, preventDefault() {} });
    assert.deepEqual(plain.calls.openEditor, [['add', undefined]], '한 창을 자세한 추가로 열어 사진을 받는다');
    assert.deepEqual(plain.calls.attach, [['editor', image]]);
    assert.deepEqual(plain.calls.apply, [], '사진은 업로드가 끝난 뒤에 담는다(onUploaded)');
  } finally { plain.restore(); }

  const guest = harness({ owned: false });
  try {
    guest.docListeners.drop({ dataTransfer: { types: ['text/uri-list'], getData: t => t === 'text/uri-list' ? URL_OK : '' }, preventDefault() {} });
    assert.deepEqual(guest.calls.apply, []);
    assert.deepEqual(guest.calls.notify, [DROP_LOGIN_NOTICE]);
  } finally { guest.restore(); }

  const shared = harness({ source: 'share' });
  try {
    shared.docListeners.drop({ dataTransfer: { types: ['text/uri-list'], getData: t => t === 'text/uri-list' ? URL_OK : '' }, preventDefault() {} });
    assert.deepEqual(shared.calls.apply, []);
    assert.deepEqual(shared.calls.notify, [], '공유 모드는 안내도 없이 무시한다(#315)');
  } finally { shared.restore(); }
});

test('덮개: 끌기가 들어오면 문구를 보여 주고 나가면 거둔다', () => {
  const h = harness();
  try {
    h.docListeners.dragenter({ dataTransfer: { types: ['text/uri-list'], getData: () => '' }, preventDefault() {} });
    assert.equal(h.els['drop-veil'].hidden, false);
    assert.equal(h.els['drop-veil-text'].textContent, DROP_VEIL_TEXT);
    h.docListeners.dragleave();
    assert.equal(h.els['drop-veil'].hidden, true);
    h.docListeners.dragenter({ dataTransfer: { types: ['text/uri-list'], getData: () => '' }, preventDefault() {} });
    h.docListeners.dragenter({ dataTransfer: { types: ['text/uri-list'], getData: () => '' }, preventDefault() {} });
    h.docListeners.dragleave();
    assert.equal(h.els['drop-veil'].hidden, false, '안쪽으로 들어온 끼기는 하나만 나가도 유지한다');
    h.docListeners.dragleave();
    assert.equal(h.els['drop-veil'].hidden, true);
  } finally { h.restore(); }
});

test('연결 구조(#425 2번): 쉬운 추가는 업로더를 만들지 않고 write-menu를 한 창에 연다', async () => {
  const h = harness();
  try {
    // 사진 올리기는 자세한 추가 탭의 업로더만 쓴다 — 쉬운 추가는 업로더를 만들지 않는다.
    assert.equal(h.uploadsCalls.length, 0, 'createQuickAdd는 업로더를 만들지 않는다');
  } finally { h.restore(); }
  // shell.mjs 글자 검사 세 개는 지웠다(이슈 952):
  // · mountUpload 전달 — createQuickAdd는 deps.mountUpload를 쓰지 않는다(위 uploadsCalls 0 확인).
  //   실제 사진 올리기는 private-upload가 자세한 추가 편집기에 붙는다(끌어다 놓기 시험들).
  // · write-menu 클릭 연결 — 브라우저 시험(v41-header-ia)이 #write-menu를 실제로 누른다
  //   (저장 안 됨이면 '저장 안 됨' 설명, 예시면 내 기록 복귀 뒤 같은 창).
  // · openWriteChooser 없음 — 옛 이름의 부정 검사는 문자열 모양만 고정했다.
});

test('#739 담은 직후 제안 칩을 누르면 방금 담은 순간에 저장된다 — 연속 담기에서 옛 줄은 저장하지 않는다', async () => {
  // 하은 1회차(390, 실주소) 재현: 같은 쉬운 추가 창에서 연속으로 담으면 옛 꼬리표 줄의 귀가 host에 남아
  // 다음 안내의 칩을 눌렀을 때 옛 순간에도 저장하고(오염), 같은 칩을 다시 누르면 옛 줄이 해제 저장해
  // 어디에도 남지 않았다(세 순간 모두 keywords []). 고친 뒤에는 저장이 방금 담은 순간 하나로만 나간다.
  const titles = ['ILLIT (아일릿) ‘Magnetic’ Official MV', 'NewJeans (뉴진스) ‘Supernatural’ Official MV'];
  let nth = 0;
  const h = harness({
    applyImpl: (kind) => kind === 'quickAdd' ? { treeId: 'tree-inbox', momentId: 'm-new-' + (++nth) } : null,
    fetchImpl: async (url) => ({ ok: true, json: async () => ({ title: url.includes('illit') ? titles[0] : titles[1], authorName: 'HYBE LABELS', thumbnailUrl: '' }) })
  });
  try {
    h.els['write-panel'].open = true;
    const chipClick = (raw) => { for (const fn of h.els['quick-tagline'].listeners.click || []) fn({ target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: raw } } : null } }); };
    // 첫 담기: 제목이 캐시에 채워져 제안 칩이 보인다.
    h.els['quick-url'].value = 'https://www.youtube.com/shorts/illitmv01';
    h.els['quick-url'].listeners.input[0]();
    await new Promise((ok) => setTimeout(ok, 0));
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    const first = { treeId: h.els['quick-refine'].dataset.treeId, momentId: h.els['quick-refine'].dataset.momentId };
    assert.ok(first.momentId, '첫 담기의 순간 id를 안다');
    // 연속 담기: 같은 창에서 다른 영상을 한 번 더 담는다 — 안내와 꼬리표 줄이 새것으로 다시 그려진다.
    h.els['quick-url'].value = 'https://www.youtube.com/shorts/newjeansmv1';
    h.els['quick-url'].listeners.input[0]();
    await new Promise((ok) => setTimeout(ok, 0));
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    const second = { treeId: h.els['quick-refine'].dataset.treeId, momentId: h.els['quick-refine'].dataset.momentId };
    assert.notEqual(first.momentId, second.momentId, '두 번 담은 순간은 다르다');
    // 두 번째 안내의 제안 칩을 누른다 → 저장은 방금 담은 순간 하나로만 나간다.
    chipClick('가수:ILLIT');
    assert.equal(h.calls.saveTags.length, 1, '저장 호출은 한 번이다(옛 줄이 저장하지 않는다)');
    assert.equal(h.calls.saveTags[0].treeId, first.treeId, '트리는 같은 곳이다');
    assert.equal(h.calls.saveTags[0].momentId, second.momentId, '방금 담은 순간으로 저장한다');
    assert.deepEqual(h.calls.saveTags[0].keywords, ['가수:ILLIT'], '누른 제안이 확정된다');
    // 같은 칩을 다시 누르면(더블탭) 이 줄에서만 해제된다 — 옛 순간을 건드리지 않는다.
    chipClick('가수:ILLIT');
    assert.equal(h.calls.saveTags.length, 2, '다시 누름도 이 줄의 저장뿐이다');
    assert.equal(h.calls.saveTags[1].momentId, second.momentId, '해제 저장도 방금 담은 순간이다');
    assert.deepEqual(h.calls.saveTags[1].keywords, [], '다시 누르면 해제(빈 keywords)다');
  } finally { h.restore(); }
});

// ── 하은 2회차(261116) ④: 꼬리표 직접 붙이기 유실 + 거짓 성공 ─────────────────────────────
// 재현(하은 캡처 2e_직접붙이기뒤·2e_꼬리표정리_모아둔순간, 시험 계정으로만 재현한다):
//   쉬운 추가로 담기 → 그 순간을 다른 트리로 옮기거나 지우기 → 안내판의 꼬리표 줄에 직접 붙이기.
//   예전에는 안내판이 담을 때의 (treeId, momentId)를 클로저로 계속 들고 가서
//   옮겨진 순간에는 옛 트리로 저장(notfound — 칩만 붙고 꼬리표는 사라짐),
//   지워진 순간에는 저장 자체가 어긋났고 칩은 성공한 모양으로 남았다(거짓 성공).
test('하은2회차 ④: 안내판의 태그는 지금 자리를 다시 찾아 저장한다 — 옮겨진 순간에도 잃지 않는다', async () => {
  let trees = [
    { id: 'tree-inbox', title: '모아둔 순간', inbox: true, moments: [] },
    { id: 'tree-second', title: '두 번째 트리', moments: [] }
  ];
  const h = harness({
    applyImpl: (kind) => kind === 'quickAdd' ? { treeId: 'tree-inbox', momentId: 'm-new-1' } : null,
    fetchImpl: async () => ({ ok: true, json: async () => ({ title: '아일릿 직캠', authorName: '', thumbnailUrl: '' }) }),
    listTrees: () => trees
  });
  try {
    h.els['write-panel'].open = true;
    const chipClick = (raw) => { for (const fn of h.els['quick-tagline'].listeners.click || []) fn({ target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: raw } } : null } }); };
    h.els['quick-url'].value = 'https://www.youtube.com/shorts/illitmv01';
    h.els['quick-url'].listeners.input[0]();
    await new Promise((ok) => setTimeout(ok, 0));
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.deepEqual(h.calls.saveTags, [], '담기 직후에는 저장을 부르지 않는다(눌러야 확정)');
    // 순간을 다른 트리로 옮긴다(정리 창의 moveMoment와 같은 결과 — id는 그대로, 자리만 바뀐다).
    trees = [
      { id: 'tree-inbox', title: '모아둔 순간', inbox: true, moments: [] },
      { id: 'tree-second', title: '두 번째 트리', moments: [{ id: 'm-new-1', title: '아일릿 직캠', keywords: [] }] }
    ];
    chipClick('가수:ILLIT');
    assert.equal(h.calls.saveTags.length, 1, '저장은 한 번이다');
    assert.equal(h.calls.saveTags[0].treeId, 'tree-second', '지금 자리(옮겨진 트리)로 저장한다 — 옛 트리가 아니다');
    assert.equal(h.calls.saveTags[0].momentId, 'm-new-1');
    assert.deepEqual(h.calls.saveTags[0].keywords, ['가수:ILLIT']);
  } finally { h.restore(); }
});

test('하은2회차 ④: 지워진 순간의 안내판에 붙이면 저장하지 않고 되돌리며 다시 시도 안내를 보인다', async () => {
  let trees = [
    { id: 'tree-inbox', title: '모아둔 순간', inbox: true, moments: [] },
    { id: 'tree-second', title: '두 번째 트리', moments: [] }
  ];
  const h = harness({
    applyImpl: (kind) => kind === 'quickAdd' ? { treeId: 'tree-inbox', momentId: 'm-new-1' } : null,
    fetchImpl: async () => ({ ok: true, json: async () => ({ title: '아일릿 직캠', authorName: '', thumbnailUrl: '' }) }),
    listTrees: () => trees
  });
  try {
    h.els['write-panel'].open = true;
    const err = fakeEl({ hidden: true });
    h.els['quick-tagline'] = fakeEl({ hidden: true, querySelector: (sel) => sel === '.lt-tagline-error' ? err : null });
    const chipClick = (raw) => { for (const fn of h.els['quick-tagline'].listeners.click || []) fn({ target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: raw } } : null } }); };
    h.els['quick-url'].value = 'https://www.youtube.com/shorts/illitmv01';
    h.els['quick-url'].listeners.input[0]();
    await new Promise((ok) => setTimeout(ok, 0));
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    // 순간을 지운다 — 안내판은 아직 그 순간 id를 들고 있다(낡은 상태).
    trees = [
      { id: 'tree-inbox', title: '모아둔 순간', inbox: true, moments: [] },
      { id: 'tree-second', title: '두 번째 트리', moments: [] }
    ];
    chipClick('가수:ILLIT');
    assert.equal(h.calls.saveTags.length, 0, '없는 순간에 저장을 부르지 않는다');
    assert.equal(err.hidden, false, '다시 시도 안내가 보인다');
    assert.match(err.textContent, /다시|찾을 수 없/, `안내는 사람이 읽는 문구다(${err.textContent})`);
    // 되돌림: 같은 칩을 다시 누르면(빈 keywords에서 다시 토글) 같은 값이 다시 온다 — 확정으로 남지 않는다.
    chipClick('가수:ILLIT');
    assert.equal(h.calls.saveTags.length, 0, '여전히 저장하지 않는다');
  } finally { h.restore(); }
});

// ── 하은 2회차 손질 ②: '✓ 담았어요' 줄도 실패를 말해야 한다 ────────────────────────────────
// 꼬리표 저장이 실패했는데 위 안내는 '✓ 담았어요'로 남아 고객에게 성공으로 보였다.
// 실패를 알게 되면 그 줄을 '꼬리표를 붙이지 못했어요'로 바꾼다(창 안 안내·떠 있는 안내 두 모양 다).
test('하은2회차 손질 ②: 태그 저장이 실패하면 창 안 안내도 성공이라 말하지 않는다', async () => {
  let trees = [
    { id: 'tree-inbox', title: '모아둔 순간', inbox: true, moments: [] },
    { id: 'tree-second', title: '두 번째 트리', moments: [] }
  ];
  const h = harness({
    applyImpl: (kind) => kind === 'quickAdd' ? { treeId: 'tree-inbox', momentId: 'm-new-1' } : null,
    fetchImpl: async () => ({ ok: true, json: async () => ({ title: '아일릿 직캠', authorName: '', thumbnailUrl: '' }) }),
    listTrees: () => trees
  });
  try {
    h.els['write-panel'].open = true;
    const chipClick = (raw) => { for (const fn of h.els['quick-tagline'].listeners.click || []) fn({ target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: raw } } : null } }); };
    h.els['quick-url'].value = 'https://www.youtube.com/shorts/illitmv01';
    h.els['quick-url'].listeners.input[0]();
    await new Promise((ok) => setTimeout(ok, 0));
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.match(h.els['quick-notice'].textContent, /담았어요/, '담기 직후에는 성공 안내다');
    trees = [{ id: 'tree-inbox', title: '모아둔 순간', inbox: true, moments: [] }, { id: 'tree-second', title: '두 번째 트리', moments: [] }];
    chipClick('가수:ILLIT'); // 지워진 순간 → 실패
    assert.equal(h.els['quick-notice'].textContent, '태그를 붙이지 못했어요', '성공 안내는 실패를 덮지 않는다');
  } finally { h.restore(); }
});

test('하은2회차 손질 ②: 떠 있는 안내에서도 태그 실패는 성공 안내를 덮는다', async () => {
  let trees = [
    { id: 'tree-inbox', title: '모아둔 순간', inbox: true, moments: [] },
    { id: 'tree-second', title: '두 번째 트리', moments: [] }
  ];
  const h = harness({
    applyImpl: (kind) => kind === 'quickAdd' ? { treeId: 'tree-inbox', momentId: 'm-new-1' } : null,
    fetchImpl: async () => ({ ok: true, json: async () => ({ title: '아일릿 직캠', authorName: '', thumbnailUrl: '' }) }),
    listTrees: () => trees
  });
  try {
    h.els['write-panel'].open = false; // 창이 닫힌 채 담기는 길(떠 있는 안내)
    const chipClick = (raw) => { for (const fn of h.els['quick-saved-tags'].listeners.click || []) fn({ target: { closest: (sel) => sel === '[data-tag-raw]' ? { dataset: { tagRaw: raw } } : null } }); };
    h.els['quick-url'].value = 'https://www.youtube.com/shorts/illitmv01';
    h.els['quick-url'].listeners.input[0]();
    await new Promise((ok) => setTimeout(ok, 0));
    h.els['quick-form'].onsubmit({ preventDefault() {} });
    assert.match(h.els['quick-saved-text'].textContent, /담았어요/, '담기 직후에는 어디에 담았는지 알려 준다');
    trees = [{ id: 'tree-inbox', title: '모아둔 순간', inbox: true, moments: [] }, { id: 'tree-second', title: '두 번째 트리', moments: [] }];
    chipClick('가수:ILLIT');
    assert.equal(h.els['quick-saved-text'].textContent, '태그를 붙이지 못했어요', '떠 있는 안내도 성공이라 말하지 않는다');
  } finally { h.restore(); }
});

// #2022: 올리기가 꺼져 있으면(기본) 끌어다 놓은 사진은 아무것도 열지 않고 받지도 않는다.
// 주소(링크) 끌어다 놓기는 그대로다.
test('#2022 기본(꺼짐)에서는 끌어다 놓은 사진을 받지 않는다 — 파일 입구 0개, 링크는 그대로', () => {
  const previous = globalThis.LT41_UPLOADS_ENABLED;
  globalThis.LT41_UPLOADS_ENABLED = undefined;
  try {
    const image = { type: 'image/png' };
    const h = harness();
    try {
      h.docListeners.drop({ dataTransfer: { types: ['Files'], files: [image], getData: () => '' }, preventDefault() {} });
      assert.deepEqual(h.calls.openEditor, [], '사진을 놓아도 편집기를 열지 않는다');
      assert.deepEqual(h.calls.attach, [], '사진을 편집기 파일 칸에 넣지 않는다');
      assert.equal(h.els['drop-veil'].hidden, true, '올리기 안내 판도 띄우지 않는다');
      h.docListeners.drop({ dataTransfer: { types: ['text/uri-list'], getData: t => t === 'text/uri-list' ? URL_OK : '' }, preventDefault() {} });
      assert.equal(h.calls.apply.length + h.calls.openEditor.length > 0, true, '링크 끌어다 놓기는 그대로 받는다');
    } finally { h.restore(); }
  } finally { globalThis.LT41_UPLOADS_ENABLED = previous; }
});

// #2566: 앱 안 검색 — 낱말 → 후보 카드 → 누르면 주소 칸 채움 → 미리보기(지금 흐름 그대로).
async function findSearchBar(h) {
  for (let i = 0; i < 100; i += 1) {
    const root = (h.els['write-find'].children || []).find((node) => node.className === 'quick-search');
    if (root) return root;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return null;
}
function searchParts(root) {
  const row = root.children.find((node) => node.className === 'quick-search-row');
  return {
    input: row.children[0],
    button: row.children[1],
    status: root.children.find((node) => node.className === 'quick-search-status'),
    results: root.children.find((node) => node.className === 'quick-search-results')
  };
}
async function waitFor(check) {
  for (let i = 0; i < 100; i += 1) {
    if (check()) return true;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  return check();
}

test('#2566 검색: 낱말을 넣으면 후보 카드가 뜨고, 누르면 주소 칸과 미리보기로 이어진다', async () => {
  const requested = [];
  const items = [
    { videoId: 'abc12345678', title: '아이유 무대 영상', channelTitle: '아이유 공식', thumbnailUrl: 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg', durationSeconds: 205, url: 'https://www.youtube.com/watch?v=abc12345678' },
    { videoId: 'xyz98765432', title: '긴 제목의 다른 무대 영상입니다', channelTitle: '팬 채널', thumbnailUrl: 'https://i.ytimg.com/vi/xyz98765432/hqdefault.jpg', durationSeconds: 3725, url: 'https://www.youtube.com/watch?v=xyz98765432' }
  ];
  const h = harness({
    fetchImpl: async (url) => {
      requested.push(String(url));
      if (String(url).includes('/api/youtube/search')) return { ok: true, status: 200, json: async () => ({ query: '아이유', items }) };
      return { ok: false, status: 404, json: async () => ({}) };
    }
  });
  try {
    const root = await findSearchBar(h);
    assert.ok(root, '검색칸이 찾아서 추가 패널에 붙는다');
    assert.equal((h.els['quick-form'].children || []).some(node => node.className === 'quick-search'), false, '쉬운 추가에는 검색칸이 없다');
    const parts = searchParts(root);
    assert.equal(parts.button.type, 'button', '찾기 단추는 제출이 아니다');
    parts.input.value = '아이유 무대';
    parts.button.listeners.click[0]();
    assert.ok(await waitFor(() => parts.results.hidden === false && parts.results.children.length === 2), '후보 카드 두 장이 뜬다');
    assert.ok(requested.some((url) => url === '/api/youtube/search?q=' + encodeURIComponent('아이유 무대')), '검색 경로를 부른다');
    const firstCard = parts.results.children[0].children[0];
    assert.equal(firstCard.dataset.videoId, 'abc12345678');
    const meta = firstCard.children.find((node) => node.className === 'quick-search-meta');
    assert.equal(meta.children[0].textContent, '아이유 무대 영상');
    assert.equal(meta.children[1].textContent, '무대 · 3:25 · 아이유 공식');
    const secondMeta = parts.results.children[1].children[0].children.find((node) => node.className === 'quick-search-meta');
    assert.equal(secondMeta.children[1].textContent, '무대 · 1:02:05 · 팬 채널');
    // 카드를 누르면 주소 칸이 채워지고 미리보기 흐름으로 이어진다.
    firstCard.listeners.click[0]();
    assert.equal(h.els['quick-url'].value, 'https://www.youtube.com/watch?v=abc12345678');
    assert.equal(h.els['quick-preview'].dataset.state, 'youtube');
    assert.ok(previewParts(h.els).title, '미리보기 제목 자리가 있다');
    assert.equal(h.els['quick-submit'].disabled, false, '담기 단추가 켜진다');
  } finally { h.restore(); }
});

test('#2566 검색: 결과 없음·한도 끝·검색 불가 안내, 손님은 로그인으로 보낸다', async () => {
  const cases = [
    ['empty', { ok: true, status: 200, json: async () => ({ query: 'x', items: [] }) }, 'youtubeSearch.empty'],
    ['limit', { ok: false, status: 429, json: async () => ({ error: { code: 'youtube_search_limit', message: 'x' } }) }, 'youtubeSearch.limit'],
    ['unavailable', { ok: false, status: 503, json: async () => ({ error: { code: 'youtube_search_unavailable', message: 'x' } }) }, 'youtubeSearch.unavailable']
  ];
  for (const [name, reply, key] of cases) {
    const h = harness({ fetchImpl: async () => reply });
    try {
      const root = await findSearchBar(h);
      assert.ok(root, name);
      const parts = searchParts(root);
      parts.input.value = '없는 낱말';
      parts.button.listeners.click[0]();
      assert.ok(await waitFor(() => parts.status.textContent === t(key)), `${name}: 안내 문구`);
      assert.equal(parts.results.hidden, true, `${name}: 카드가 없다`);
      assert.equal(parts.button.disabled, false, `${name}: 단추가 다시 눌린다`);
    } finally { h.restore(); }
  }
  // 손님: 검색하지 않고 로그인 안내로 보낸다.
  const requested = [];
  const guest = harness({
    owned: false,
    fetchImpl: async (url) => { requested.push(String(url)); return { ok: true, status: 200, json: async () => ({ items: [] }) }; }
  });
  try {
    const root = await findSearchBar(guest);
    const parts = searchParts(root);
    parts.input.value = '아이유';
    parts.button.listeners.click[0]();
    assert.deepEqual(guest.calls.login, ['new-tree'], '손님은 로그인으로 보낸다');
    assert.deepEqual(requested, [], '손님 요청은 서버를 부르지 않는다');
  } finally { guest.restore(); }
});

test('#2566 검색 응답 정리: 나쁜 id·딴 호스트 썸네일은 빼고 길이를 화면 글자로 바꾼다', async () => {
  assert.equal(formatVideoDuration(0), '0:00');
  assert.equal(formatVideoDuration(65), '1:05');
  assert.equal(formatVideoDuration(3725), '1:02:05');
  assert.equal(formatVideoDuration(null), '');
  assert.equal(formatVideoDuration(-1), '');
  const answer = await searchYoutubeVideos('아이유', {
    fetchImpl: async (url) => {
      assert.equal(url, '/api/youtube/search?q=' + encodeURIComponent('아이유'));
      return {
        ok: true, status: 200,
        json: async () => ({
          items: [
            { videoId: 'abc12345678', title: ' 좋은 영상 ', channelTitle: '채널', thumbnailUrl: 'https://i.ytimg.com/vi/abc12345678/hqdefault.jpg', durationSeconds: 65 },
            { videoId: '짧은id', title: '나쁜 id', channelTitle: 'x', thumbnailUrl: '', durationSeconds: 10 },
            { videoId: 'xyz98765432', title: '썸네일 호스트가 다른 영상', channelTitle: 'y', thumbnailUrl: 'https://evil.example/a.jpg', durationSeconds: 'bad' }
          ]
        })
      };
    }
  });
  assert.equal(answer.ok, true);
  assert.equal(answer.items.length, 2, '나쁜 id 하나만 빠진다');
  assert.equal(answer.items[0].title, '좋은 영상');
  assert.equal(answer.items[0].kind, 'clip', '#2985: 낱말 검색 결과에도 종류(무대·직캠·쇼츠·클립)가 실린다');
  assert.equal(answer.items[0].url, 'https://www.youtube.com/watch?v=abc12345678');
  assert.equal(answer.items[1].thumbnailUrl, '', '딴 호스트 썸네일은 비운다');
  assert.equal(answer.items[1].durationSeconds, null, '길이가 이상하면 모르는 것으로 둔다');
  assert.deepEqual(await searchYoutubeVideos('  ', { fetchImpl: async () => { throw new Error('부르면 안 된다'); } }), { ok: false, reason: 'empty', items: [] });
});

// #2878: 찾아서 추가 결과에 같은 영상이 두 번 와도 videoId 기준으로 한 장만 남긴다(1280·390 공통 로직).
test('#2878 검색 결과: 같은 videoId가 여러 번 와도 영상 카드는 한 번만 남는다', async () => {
  const duplicated = [
    { videoId: 'btsConcert1', title: 'BTS 콘서트 1', channelTitle: '채널 A', durationSeconds: 120 },
    { videoId: 'btsConcert1', title: 'BTS 콘서트 1 (중복)', channelTitle: '채널 A', durationSeconds: 120 },
    { videoId: 'btsConcert2', title: 'BTS 콘서트 2', channelTitle: '채널 B', durationSeconds: 90 },
    { videoId: 'btsConcert1', title: 'BTS 콘서트 1 (또 중복)', channelTitle: '채널 A', durationSeconds: 120 },
    { videoId: 'btsConcert2', title: 'BTS 콘서트 2 (중복)', channelTitle: '채널 B', durationSeconds: 90 }
  ];
  const answer = await searchYoutubeVideos('BTS 콘서트', {
    fetchImpl: async () => ({ ok: true, status: 200, json: async () => ({ query: 'BTS 콘서트', items: duplicated }) })
  });
  assert.equal(answer.ok, true);
  assert.deepEqual(answer.items.map((item) => item.videoId), ['btsConcert1', 'btsConcert2'], '같은 영상은 한 번만, 처음 나온 차례대로');
  assert.equal(answer.items[0].title, 'BTS 콘서트 1', '처음 결과를 남긴다');
  assert.equal(answer.items.some((item) => item.title.includes('중복')), false);
});

// #2878: 화면 검색칸도 같은 응답을 두 줄로 그리지 않는다(중복 응답 목 — 1장씩만).
test('#2878 찾아서 추가 검색칸: 중복 videoId 응답은 결과 카드 두 장만 그린다', async () => {
  const duplicated = [
    { videoId: 'btsConcert1', title: 'BTS 콘서트 1', channelTitle: '채널 A', durationSeconds: 120 },
    { videoId: 'btsConcert1', title: 'BTS 콘서트 1', channelTitle: '채널 A', durationSeconds: 120 },
    { videoId: 'btsConcert2', title: 'BTS 콘서트 2', channelTitle: '채널 B', durationSeconds: 90 },
    { videoId: 'btsConcert2', title: 'BTS 콘서트 2', channelTitle: '채널 B', durationSeconds: 90 }
  ];
  const h = harness({
    fetchImpl: async (url) => {
      if (String(url).includes('/api/youtube/search')) return { ok: true, status: 200, json: async () => ({ query: 'BTS 콘서트', items: duplicated }) };
      return { ok: false, status: 404, json: async () => ({}) };
    }
  });
  try {
    const root = await findSearchBar(h);
    assert.ok(root);
    const parts = searchParts(root);
    parts.input.value = 'BTS 콘서트';
    parts.button.listeners.click[0]();
    assert.ok(await waitFor(() => parts.results.hidden === false && parts.results.children.length > 0));
    assert.equal(parts.results.children.length, 2, '같은 영상은 한 줄씩만 그린다');
    assert.deepEqual(parts.results.children.map((li) => li.children[0].dataset.videoId), ['btsConcert1', 'btsConcert2']);
  } finally { h.restore(); }
});

// #2911: 쉬운 추가에서 제목을 못 받으면 잠깐 다시 시도하고, 저장 뒤라도 채우며, 끝내 못 받으면 임시 제목과 고치기 안내를 보여 준다.
test('#2911 제목: oEmbed가 한 번 실패해도 잠깐 다시 시도해 미리보기 제목을 채운다', async () => {
  let calls = 0;
  const h = harness({
    titleRetryMs: 5,
    fetchImpl: async (url) => {
      if (!String(url).includes('/api/youtube/oembed')) return { ok: false, status: 404 };
      calls += 1;
      if (calls === 1) return { ok: false, status: 502, json: async () => ({ error: { code: 'youtube_unreachable' } }) };
      return { ok: true, status: 200, json: async () => ({ title: '다시 받은 영상 제목', authorName: '시험 채널', thumbnailUrl: '' }) };
    }
  });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    assert.ok(await waitFor(() => previewParts(h.els).title.textContent === '다시 받은 영상 제목'), '다시 시도해 받은 제목이 미리보기에 보인다');
    assert.equal(calls, 2, '실패 한 번 뒤 다시 한 번 부른다');
  } finally { h.restore(); }
});

test('#2911 제목: 미리보기가 실패한 채 저장해도 저장 뒤 다시 받아 제목을 채운다', async () => {
  let calls = 0;
  const h = harness({
    titleAttempts: 2,
    titleRetryMs: 5,
    savedTitleRetryMs: 5,
    fetchImpl: async (url) => {
      if (!String(url).includes('/api/youtube/oembed')) return { ok: false, status: 404 };
      calls += 1;
      if (calls <= 2) return { ok: false, status: 502 };
      return { ok: true, status: 200, json: async () => ({ title: '저장 뒤 받은 제목', authorName: '', thumbnailUrl: '' }) };
    }
  });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    assert.ok(await waitFor(() => calls === 2));
    await new Promise((resolve) => setTimeout(resolve, 15));
    assert.equal(previewParts(h.els).title.textContent, '유튜브 영상', '미리보기는 임시 제목으로 남는다');
    h.api.submitQuick({ preventDefault() {} });
    assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK }, undefined, undefined], '제목 없이 먼저 저장한다');
    assert.equal(h.els['quick-notice'].textContent, savedTreeCardText(t('quickAdd.inbox')), '제목을 받는 중에는 고치기 안내를 미리 띄우지 않는다');
    assert.equal(h.els['quick-notice'].textContent.includes(t('youtube.titleNeeded')), false);
    assert.ok(await waitFor(() => h.calls.apply.length >= 2), '저장 뒤 제목을 채우는 저장이 이어진다');
    assert.deepEqual(h.calls.apply[1], ['backfillTitles', { items: [{ treeId: 'tree-inbox', momentId: 'm-new', url: URL_OK, mediaMetadata: { title: '저장 뒤 받은 제목' } }] }]);
    assert.equal(calls, 3, '저장 뒤 다시 시도해 성공한다');
    assert.ok(await waitFor(() => previewParts(h.els).title.textContent === '저장 뒤 받은 제목'), '#2931: 늦게 온 제목이 담은 카드 제목에 채워진다');
    assert.equal(h.els['quick-notice'].textContent, savedTreeCardText(t('quickAdd.inbox')), '안내는 담은 트리 이름 그대로다');
  } finally { h.restore(); }
});

test('#2911 제목: 끝내 못 받으면 유튜브 임시 제목으로 저장하고 고치기 안내를 보여 준다', async () => {
  let calls = 0;
  const h = harness({
    titleAttempts: 2,
    titleRetryMs: 5,
    savedTitleRetryMs: 5,
    fetchImpl: async (url) => {
      if (!String(url).includes('/api/youtube/oembed')) return { ok: false, status: 404 };
      calls += 1;
      return { ok: false, status: 502 };
    }
  });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    assert.ok(await waitFor(() => calls >= 2));
    await new Promise((resolve) => setTimeout(resolve, 15));
    assert.equal(previewParts(h.els).title.textContent, '유튜브 영상', '주소 대신 읽기 쉬운 임시 제목');
    assert.equal(previewParts(h.els).title.textContent.includes('youtube.com'), false);
    h.api.submitQuick({ preventDefault() {} });
    assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK }, undefined, undefined], '임시 제목으로 저장된다');
    assert.equal(h.els['quick-notice'].textContent, savedTreeCardText(t('quickAdd.inbox')), '아직 끝내 못 받은 것이 아니므로 고치기 안내를 미리 띄우지 않는다');
    assert.ok(await waitFor(() => h.els['quick-notice'].textContent.includes(t('youtube.titleNeeded'))), '끝내 못 받은 뒤에 고치기 안내를 보여 준다');
    assert.equal(h.els['quick-notice'].textContent, savedTreeCardText(t('quickAdd.inbox')) + ' ' + t('youtube.titleNeeded'));
    assert.match(h.els['quick-notice'].textContent, /지금 다듬기/, '고치기 안내를 보여 준다');
    assert.equal(h.els['quick-notice'].textContent.includes('youtube.com'), false, "'youtube.com'을 제목으로 쓰지 않는다");
    assert.equal(h.calls.apply.length, 1, '끝내 못 받으면 채움 저장이 더 나가지 않는다');
  } finally { h.restore(); }
});

// #2931: 제목이 뜨기 전에 담기를 누르면 단추에 '제목 받는 중…'을 보이고 최대 2초(시험은 짧게) 기다렸다 저장한다.
test('#2931 제목: 받는 중이면 담기 단추에 안내를 보이고 기다렸다 실제 제목으로 저장한다', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  let calls = 0;
  const h = harness({
    titleWaitMs: 500,
    fetchImpl: async (url) => {
      if (!String(url).includes('/api/youtube/oembed')) return { ok: false, status: 404 };
      calls += 1;
      const title = await gate;
      return { ok: true, status: 200, json: async () => ({ title, authorName: '', thumbnailUrl: '' }) };
    }
  });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    assert.equal(previewParts(h.els).title.textContent, FALLBACK_TITLE, '제목이 오기 전 미리보기는 임시 제목');
    h.api.submitQuick({ preventDefault() {} });
    h.api.submitQuick({ preventDefault() {} });
    assert.equal(h.calls.apply.length, 0, '제목을 기다리는 동안에는 저장하지 않는다');
    assert.equal(h.els['quick-submit'].textContent, t('quickAdd.titleWaiting'), '단추에 제목 받는 중 안내를 보인다');
    assert.equal(h.els['quick-submit'].disabled, true, '기다리는 동안 다시 누를 수 없다');
    release('실제 영상 제목');
    assert.ok(await waitFor(() => h.calls.apply.length === 1), '제목이 오면 저장한다');
    assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK, mediaMetadata: { title: '실제 영상 제목' } }, undefined, undefined], '실제 제목을 함께 저장한다');
    assert.equal(calls, 1, '같은 영상 제목 요청은 한 번만 보낸다');
    assert.equal(h.els['quick-notice'].textContent, savedTreeCardText(t('quickAdd.inbox')));
    assert.equal(previewParts(h.els).title.textContent, '실제 영상 제목', '담은 카드에 실제 제목이 보인다');
    assert.equal(h.els['quick-notice'].textContent.includes(t('youtube.titleNeeded')), false);
    assert.equal(h.els['quick-submit'].textContent.includes(t('quickAdd.titleWaiting')), false, '기다림이 끝나면 단추 글자를 되돌린다');
    assert.equal(h.els['quick-submit'].textContent, t('quickAdd.nextSubmit'), '#2949: 저장이 끝나면 다음 영상 담기');
  } finally { h.restore(); }
});

test('#2931 제목: 기다림 상한을 넘기면 먼저 저장하고 늦게 온 제목으로 순간 제목과 안내를 채운다', async () => {
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const h = harness({
    titleWaitMs: 30,
    titleAttempts: 1,
    titleRetryMs: 1,
    savedTitleRetryMs: 1,
    fetchImpl: async (url) => {
      if (!String(url).includes('/api/youtube/oembed')) return { ok: false, status: 404 };
      const title = await gate;
      return { ok: true, status: 200, json: async () => ({ title, authorName: '', thumbnailUrl: '' }) };
    }
  });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    h.api.submitQuick({ preventDefault() {} });
    assert.equal(h.els['quick-submit'].textContent, t('quickAdd.titleWaiting'));
    assert.ok(await waitFor(() => h.calls.apply.length === 1), '상한을 넘기면 제목 없이 저장한다');
    assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK }, undefined, undefined]);
    assert.equal(h.els['quick-notice'].textContent, savedTreeCardText(t('quickAdd.inbox')));
    assert.equal(h.els['quick-notice'].textContent.includes(t('youtube.titleNeeded')), false, '아직 제목을 받는 중이면 고치기 안내를 띄우지 않는다');
    assert.equal(h.els['quick-submit'].textContent.includes(t('quickAdd.titleWaiting')), false);
    release('늦게 온 영상 제목');
    assert.ok(await waitFor(() => h.calls.apply.length === 2), '늦게 온 제목으로 그 순간을 채운다');
    assert.deepEqual(h.calls.apply[1], ['backfillTitles', { items: [{ treeId: 'tree-inbox', momentId: 'm-new', url: URL_OK, mediaMetadata: { title: '늦게 온 영상 제목' } }] }]);
    assert.ok(await waitFor(() => previewParts(h.els).title.textContent === '늦게 온 영상 제목'), '#2931: 담은 카드 제목이 늦게 온 제목으로 바뀐다');
    assert.equal(h.els['quick-notice'].textContent, savedTreeCardText(t('quickAdd.inbox')));
    assert.equal(h.els['quick-notice'].textContent.includes(t('youtube.titleNeeded')), false);
  } finally { h.restore(); }
});

test('#2931 제목: 끝내 못 받으면 임시 제목으로 저장하고 재시도가 다 끝난 뒤에만 고치기 안내를 보여 준다', async () => {
  let calls = 0;
  const h = harness({
    titleWaitMs: 500,
    titleAttempts: 2,
    titleRetryMs: 10,
    savedTitleRetryMs: 5,
    fetchImpl: async (url) => {
      if (!String(url).includes('/api/youtube/oembed')) return { ok: false, status: 404 };
      calls += 1;
      return { ok: false, status: 502 };
    }
  });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = URL_OK;
    h.els['quick-url'].listeners.input[0]();
    assert.equal(previewParts(h.els).title.textContent, FALLBACK_TITLE);
    h.api.submitQuick({ preventDefault() {} });
    assert.equal(h.els['quick-submit'].textContent, t('quickAdd.titleWaiting'));
    assert.ok(await waitFor(() => h.calls.apply.length === 1), '첫 제목 시도가 끝나면 임시 제목으로 저장한다');
    assert.deepEqual(h.calls.apply[0], ['quickAdd', { url: URL_OK }, undefined, undefined]);
    assert.equal(h.els['quick-notice'].textContent.includes(t('youtube.titleNeeded')), false, '저장 뒤 재시도 중에는 고치기 안내를 미리 띄우지 않는다');
    assert.ok(await waitFor(() => h.els['quick-notice'].textContent.includes(t('youtube.titleNeeded'))), '끝내 못 받은 뒤에만 고치기 안내를 보여 준다');
    assert.equal(h.els['quick-notice'].textContent, savedTreeCardText(t('quickAdd.inbox')) + ' ' + t('youtube.titleNeeded'));
    assert.equal(h.calls.apply.length, 1, '끝내 못 받으면 채움 저장은 더 나가지 않는다');
    assert.ok(calls >= 4, '미리보기와 저장 뒤 재시도를 모두 거친다: ' + calls);
  } finally { h.restore(); }
});

// #2985: ?lang=en 쉬운 추가에서 oEmbed 404 영상의 기본 저장 제목은 미리보기와 같이 화면 언어여야 한다.
test('#2985 쉬운 추가: 영어 화면에서 oEmbed 404 영상은 기본 제목을 화면 언어로 담는다', async () => {
  const { setLang } = await import('../public/v41/i18n/index.mjs');
  const before = t('quickAdd.previewYouTube');
  setLang('en');
  const h = harness({ fetchImpl: async () => ({ ok: false, status: 404 }) });
  try {
    h.els['write-panel'].open = true;
    h.els['quick-url'].value = URL_OK;
    for (const fn of h.els['quick-url'].listeners?.input || []) fn();
    assert.equal(previewParts(h.els).title.textContent, 'YouTube video', '미리보기 제목은 화면 언어다');
    h.api.submitQuick({ preventDefault() {} });
    const saved = h.calls.apply[0];
    assert.equal(saved?.[0], 'quickAdd');
    assert.equal(saved?.[1]?.title, 'YouTube video', '저장 제목도 미리보기와 같은 화면 언어다');
    assert.notEqual(saved?.[1]?.title, '유튜브 영상');
  } finally { h.restore(); setLang('ko'); }
  assert.notEqual(before, '');
});
