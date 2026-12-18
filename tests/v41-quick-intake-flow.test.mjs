import test from 'node:test';
import assert from 'node:assert/strict';
// 빠른 담기 입구의 셸 배선: 가짜 문서·멤버로 함수를 직접 부른다(docs/TESTING.md).
// 실제 붙여넣기·공유 시트 노출은 실기기 확인(docs/DEVICE_CHECKLIST.md) 대상이라 여기선 분기·호출만 본다.
import { createQuickIntake } from '../public/v41/shell/quick-intake.mjs';
import { INTAKE_TEXT_PARAM, INTAKE_TITLE_PARAM, INTAKE_LOGIN_RETRY_TEXT } from '../public/v41/quick-intake.mjs';
import { t } from '../public/v41/i18n/index.mjs';

function fakeDocument() {
  const listeners = {};
  return {
    addEventListener(type, fn) { (listeners[type] ||= []).push(fn); },
    dispatch(type, event) { for (const fn of listeners[type] || []) fn(event); },
  };
}

function fakeBrowser({ search = '', pathname = '/v41/', hash = '' } = {}) {
  const replaced = [];
  return { location: { search, pathname, hash }, history: { replaceState: (...a) => replaced.push(a[2]) }, replaced };
}

function memberFixture({ owned = true, writable = true, phase = 'synced', trees = [] } = {}) {
  const calls = { applied: [] };
  const flags = { owned, writable, phase };
  return {
    calls, flags,
    snapshot: () => ({ owned: flags.owned, writable: flags.writable, phase: flags.phase }),
    state: () => ({ trees }),
    apply: (action, input) => { calls.applied.push([action, input]); return { treeId: 't', momentId: 'm' }; },
  };
}

function memoryStorage() {
  const file = new Map();
  return {
    getItem: (key) => (file.has(key) ? file.get(key) : null),
    setItem: (key, value) => file.set(key, String(value)),
    removeItem: (key) => file.delete(key),
  };
}

function strictDescribe(value) {
  let parsed;
  try { parsed = new URL(String(value ?? '')); } catch { return { kind: 'invalid', original: value, label: '', openUrl: '' }; }
  if (!['http:', 'https:'].includes(parsed.protocol)) return { kind: 'invalid', original: value, label: '', openUrl: '' };
  return { kind: 'link', original: value, label: parsed.hostname.replace(/^www\./, ''), openUrl: parsed.href };
}

function setup({ member, source = 'server', browser = fakeBrowser(), describe = strictDescribe, storage, fetchImpl, titleWaitMs, videoDup, openQuickWithUrl, isDemo } = {}) {
  const notifies = [];
  const logins = [];
  const opened = [];
  const doc = fakeDocument();
  const state = { source };
  const intake = createQuickIntake({
    openQuickWithUrl: openQuickWithUrl ? (url, options) => { opened.push([url, options]); openQuickWithUrl(url, options); } : undefined,
    isDemo,
    document: doc,
    getMember: () => member,
    getSource: () => state.source,
    notify: (t) => notifies.push(t),
    openLoginStart: (i) => logins.push(i),
    describe,
    location: browser.location,
    history: browser.history,
    storage: storage ?? memoryStorage(),
    fetchImpl,
    titleWaitMs,
    videoDup,
  });
  return { intake, doc, notifies, logins, opened, state, ...browser, member };
}

// LTMedia.describe처럼 YouTube를 알아보는 최소 판정 — 저장 전 제목 확보 시험용.
function describeYouTube(value) {
  const url = String(value ?? '');
  const match = url.match(/youtube\.com\/watch\?v=([\w-]{11})/) || url.match(/youtu\.be\/([\w-]{11})/);
  if (match) return { kind: 'youtube', original: url, videoId: match[1], label: 'YouTube 영상', openUrl: `https://www.youtube.com/watch?v=${match[1]}` };
  return strictDescribe(url);
}
const YT = 'https://www.youtube.com/watch?v=abc12345678';
const titleFetch = (title) => async () => ({ ok: true, json: async () => ({ title }) });

async function until(fn, ms = 1500) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 5));
  }
  return false;
}

test('붙여넣기: 입력 칸 안에서는 손대지 않는다', () => {
  const member = memberFixture();
  const { doc, intake, notifies } = setup({ member });
  const target = { nodeType: 1, tagName: 'INPUT', isContentEditable: false };
  const event = { target, clipboardData: { getData: (t) => (t === 'text/uri-list' ? 'https://a.test/x' : '') }, prevented: false, preventDefault() { this.prevented = true; } };
  doc.dispatch('paste', event);
  assert.equal(event.prevented, false);
  assert.equal(member.calls.applied.length, 0);
  assert.equal(notifies.length, 0);
  assert.equal(intake.pending(), null);
});

test('붙여넣기: 셸 문서에 주소를 바로 담고 안내한다', () => {
  const member = memberFixture();
  const { doc, intake, notifies } = setup({ member });
  const event = { target: {}, clipboardData: { getData: (t) => (t === 'text/uri-list' ? 'https://a.test/x' : 'https://a.test/x') }, preventDefault() { this.prevented = true; } };
  doc.dispatch('paste', event);
  assert.equal(event.prevented, true);
  assert.deepEqual(member.calls.applied, [['quickAdd', { url: 'https://a.test/x' }]]);
  assert.deepEqual(notifies, ['모아둔 순간에 담았어요']);
  assert.equal(intake.pending(), null);
});

test('붙여넣기: 주소가 아닌 텍스트는 안내만 한다', () => {
  const member = memberFixture();
  const { doc, notifies } = setup({ member });
  doc.dispatch('paste', { target: {}, clipboardData: { getData: () => '그냥 글자' } });
  assert.equal(member.calls.applied.length, 0);
  assert.deepEqual(notifies, ['링크 형식을 확인해 주세요.']);
});

test('붙여넣기: 빈 클립보드·클립보드 없음은 조용히 지나간다', () => {
  const member = memberFixture();
  const { doc, notifies } = setup({ member });
  doc.dispatch('paste', { target: {}, clipboardData: { getData: () => '' } });
  doc.dispatch('paste', { target: {} });
  assert.equal(member.calls.applied.length, 0);
  assert.deepEqual(notifies, []);
});

test('붙여넣기: 내용 편집 칸(contentEditable·하위 트리)도 입력 칸으로 본다', () => {
  const member = memberFixture();
  const { doc } = setup({ member });
  doc.dispatch('paste', { target: { nodeType: 1, isContentEditable: true }, clipboardData: { getData: () => 'https://a.test/x' } });
  doc.dispatch('paste', { target: { nodeType: 1, closest: () => true }, clipboardData: { getData: () => 'https://a.test/x' } });
  assert.equal(member.calls.applied.length, 0);
});

test('공유 시트 진입: 세션이 확정되기 전에는 로그인도 담기도 미룬다(#342 후속)', () => {
  const member = memberFixture({ owned: false, writable: false, phase: 'checking' });
  const browser = fakeBrowser({ search: `?quickadd=https%3A%2F%2Fb.test%2F1&${INTAKE_TEXT_PARAM}=제목+https%3A%2F%2Fb.test%2F2&${INTAKE_TITLE_PARAM}=t&x=2` });
  const { intake, logins, replaced } = setup({ member, browser, source: 'file' });
  assert.deepEqual(replaced, ['/v41/?x=2']);
  assert.deepEqual(intake.pending(), { url: 'https://b.test/1' });
  intake.flush();
  assert.deepEqual(logins, [], '서버 확인 중(checking)에 로그인 화면으로 보내지 않는다 — 이것이 고리의 원인이었다');
  assert.equal(member.calls.applied.length, 0, '로그인 전에는 담지 않는다');
  assert.equal(intake.pending()?.url, 'https://b.test/1', '자리는 비우지 않는다(세션 수명에 맡긴다)');
});

test('공유 시트 진입: 로그아웃이 확정된 뒤에 한 번만 로그인한다', () => {
  const member = memberFixture({ owned: false, writable: false, phase: 'checking' });
  const browser = fakeBrowser({ search: `?quickadd=${encodeURIComponent('https://b.test/1')}` });
  const { intake, logins, state } = setup({ member, browser, source: 'file' });
  intake.flush();
  assert.deepEqual(logins, [], '아직 모름');
  state.source = 'server';                    // 401이면 서버 기록은 빈 상태로 load된다
  member.flags.phase = 'login';                   // 서버가 401로 확정
  intake.flush();
  assert.deepEqual(logins, [undefined], '확정된 로그아웃에 한 번만 보낸다');
  assert.equal(intake.attempted(), 'https://b.test/1', '보관한 주소에 시도 표시를 둔다');
});

test('공유 시트 진입: 로그인하고 돌아오면 이어서 담는다(로그인 화면 이동 없음)', () => {
  const pendingUrl = 'https://b.test/1';
  const storage = memoryStorage();
  const away = memberFixture({ owned: false, writable: false, phase: 'login' });
  const first = setup({ member: away, source: 'server', storage, browser: fakeBrowser({ search: `?quickadd=${encodeURIComponent(pendingUrl)}` }) });
  first.intake.flush();
  assert.deepEqual(first.logins, [undefined]);
  const back = memberFixture({ owned: true, writable: true, phase: 'synced' });
  const second = setup({ member: back, source: 'file', storage });   // 로그인에서 돌아온 새 문서(같은 탭 보관소)
  second.intake.flush();
  assert.deepEqual(second.logins, [], '세션 확정 전에는 다시 보내지 않는다');
  second.state.source = 'server';
  second.intake.flush();
  assert.deepEqual(back.calls.applied, [['quickAdd', { url: pendingUrl }]]);
  assert.deepEqual(second.notifies, ['모아둔 순간에 담았어요']);
  assert.equal(second.intake.pending(), null);
  assert.equal(second.intake.attempted(), '', '담은 뒤에는 시도 표시도 지운다');
});

test('공유 시트 진입: 두 번째 로그아웃은 안내로 멈춘다(로그인 고리 차단)', () => {
  const pendingUrl = 'https://b.test/1';
  const storage = memoryStorage();
  const away = memberFixture({ owned: false, writable: false, phase: 'login' });
  const first = setup({ member: away, source: 'server', storage, browser: fakeBrowser({ search: `?quickadd=${encodeURIComponent(pendingUrl)}` }) });
  first.intake.flush();
  assert.deepEqual(first.logins, [undefined]);
  // 로그인 화면에서 돌아왔는데 또 로그아웃: 같은 자리에서 다시 보내지 않는다.
  const again = memberFixture({ owned: false, writable: false, phase: 'login' });
  const second = setup({ member: again, source: 'server', storage });
  second.intake.flush();
  assert.deepEqual(second.logins, [], '두 번째는 로그인으로 보내지 않는다');
  assert.deepEqual(second.notifies, [INTAKE_LOGIN_RETRY_TEXT]);
  assert.equal(second.intake.pending(), null, '고리를 끊고 자리를 비운다');
});

test('공유 시트 진입: 상태 변화를 여러 번 흘려도 로그인 시작은 한 번뿐이다(강도)', () => {
  const storage = memoryStorage();
  const member = memberFixture({ owned: false, writable: false, phase: 'checking' });
  const run = setup({ member, source: 'file', storage, browser: fakeBrowser({ search: `?quickadd=${encodeURIComponent('https://b.test/1')}` }) });
  run.state.source = 'server';                    // 401이면 서버 기록은 빈 상태로 load된다
  const phases = ['checking', 'checking', 'checking', 'login', 'checking', 'login', 'login', 'offline', 'login'];
  for (const phase of phases) { member.flags.phase = phase; run.intake.flush(); }
  assert.deepEqual(run.logins, [undefined], '로그인 시작은 한 번');
  assert.equal(member.calls.applied.length, 0, '로그아웃 상태에서는 담지 않는다');
  // 로그인하고 돌아와 확정된 경우: 상태 변화가 여러 번 와도 한 번만 담는다.
  const back = memberFixture({ owned: true, writable: true, phase: 'synced' });
  const returning = setup({ member: back, source: 'file', browser: fakeBrowser({ search: `?quickadd=${encodeURIComponent('https://b.test/1')}` }) });
  returning.state.source = 'server';
  for (const phase of ['synced', 'syncing', 'synced', 'synced', 'synced']) { back.flags.phase = phase; returning.intake.flush(); }
  assert.deepEqual(back.calls.applied, [['quickAdd', { url: 'https://b.test/1' }]], '담기는 한 번(새로고침·재진입 중복 0)');
  assert.deepEqual(returning.logins, [], '확정된 계정에서는 로그인으로 보내지 않는다');
});

test('붙여넣기: 세션 확인 중이면 보관했다가 확정 뒤 담고, 로그아웃이면 옛대로 안내만 한다', () => {
  const checking = memberFixture({ owned: false, writable: false, phase: 'checking' });
  const run = setup({ member: checking, source: 'file' });
  run.doc.dispatch('paste', { target: {}, clipboardData: { getData: () => 'https://a.test/x' }, preventDefault() {} });
  assert.equal(run.intake.pending()?.url, 'https://a.test/x', '확인 중에는 잃지 않고 보관한다');
  assert.deepEqual(run.logins, [], '확인 중에는 로그인으로 보내지 않는다');
  assert.deepEqual(run.notifies, [], '확인 중에는 로그인 안내도 띄우지 않는다');
  checking.flags.owned = true;
  checking.flags.writable = true;
  run.state.source = 'server';
  run.intake.flush();
  assert.deepEqual(checking.calls.applied, [['quickAdd', { url: 'https://a.test/x' }]]);

  const away = setup({ member: null, source: 'example' });
  away.doc.dispatch('paste', { target: {}, clipboardData: { getData: () => 'https://a.test/y' }, preventDefault() {} });
  assert.deepEqual(away.notifies, ['로그인한 뒤 순간을 담을 수 있어요.'], '세션이 없으면 옛 계약대로 안내만');
  assert.deepEqual(away.logins, []);
  assert.equal(away.intake.pending(), null);
});

test('공유 시트 진입: text만 온 주소도 담는다(앱이 문구에 주소를 싣는 모양)', () => {
  const member = memberFixture();
  const browser = fakeBrowser({ search: `?${INTAKE_TEXT_PARAM}=제목+https%3A%2F%2Fb.test%2F2&${INTAKE_TITLE_PARAM}=내 영상` });
  const { intake, notifies } = setup({ member, browser });
  intake.flush();
  assert.deepEqual(member.calls.applied, [['quickAdd', { url: 'https://b.test/2' }]]);
  assert.deepEqual(notifies, ['모아둔 순간에 담았어요']);
  assert.equal(intake.pending(), null);
});

test('공유 시트 진입: url → text → title 순, 여러 주소면 첫 주소', () => {
  const member = memberFixture();
  const browser = fakeBrowser({ search: `?${INTAKE_TEXT_PARAM}=제목+https%3A%2F%2Fb.test%2F2&${INTAKE_TITLE_PARAM}=https%3A%2F%2Fc.test%2F1+https%3A%2F%2Fc.test%2F2` });
  const { intake } = setup({ member, browser });
  intake.flush();
  assert.deepEqual(member.calls.applied, [['quickAdd', { url: 'https://b.test/2' }]]);
  const second = fakeBrowser({ search: `?${INTAKE_TITLE_PARAM}=https%3A%2F%2Fc.test%2F1+https%3A%2F%2Fc.test%2F2` });
  const secondMember = memberFixture();
  const secondRun = setup({ member: secondMember, browser: second });
  secondRun.intake.flush();
  assert.deepEqual(secondMember.calls.applied, [['quickAdd', { url: 'https://c.test/1' }]]);
});

test('공유 시트 진입: 주소가 아닌 문구는 빈 담기 창과 안내로 열고 지운다', () => {
  const member = memberFixture();
  const { intake, notifies, replaced, opened } = setup({
    member,
    browser: fakeBrowser({ search: `?${INTAKE_TEXT_PARAM}=주소+없음&${INTAKE_TITLE_PARAM}=제목` }),
    openQuickWithUrl: () => {},
  });
  assert.deepEqual(replaced, ['/v41/']);
  assert.deepEqual(opened, [['', { shareNotFound: true }]]);
  assert.deepEqual(notifies, [], '안내 줄이 열렸으므로 따로 띄우지 않는다');
  assert.equal(intake.pending(), null, '주소가 아닌 값은 보관하지 않는다');
});

test('#788 공유 진입: 스크립트가 섞인 값은 주소가 있어도 통째로 막고, 주소 꼬리는 지운다', () => {
  const member = memberFixture();
  const { intake, notifies, replaced, opened } = setup({ member, browser: fakeBrowser({ search: `?${INTAKE_TEXT_PARAM}=${encodeURIComponent('<script>x</script> https://a.test/1')}` }) });
  assert.deepEqual(replaced, ['/v41/']);
  assert.deepEqual(notifies, ['링크 형식을 확인해 주세요.']);
  assert.equal(intake.pending(), null, '섞인 값은 보관하지 않는다');
  assert.deepEqual(opened, []);
});

test('#788 공유 진입: 너무 긴 값은 주소가 있어도 막는다', () => {
  const member = memberFixture();
  const long = `${'가'.repeat(4097)} https://a.test/1`;
  const { intake, notifies } = setup({ member, browser: fakeBrowser({ search: `?${INTAKE_TEXT_PARAM}=${encodeURIComponent(long)}` }) });
  assert.deepEqual(notifies, ['링크 형식을 확인해 주세요.']);
  assert.equal(intake.pending(), null);
});

test('#876 공유 시트 진입: 이미 담은 같은 영상이면 막지 말고 안내 창을 열고, 그래도 담기로 담는다', () => {
  const url = 'https://b.test/1';
  const member = memberFixture({ trees: [{ id: 'inbox', inbox: true, title: '모아둔 순간', moments: [{ id: 'm0', url }] }] });
  const browser = fakeBrowser({ search: `?quickadd=${encodeURIComponent(url)}` });
  const opened = [];
  const { intake, notifies } = setup({ member, browser, videoDup: { open: (info) => opened.push(info) } });
  intake.flush();
  assert.equal(member.calls.applied.length, 0, '담기 전에 한 번 알려 준다');
  assert.equal(intake.pending(), null, '안내 창을 닫으면 아무것도 담지 않는다(보관도 비운다)');
  assert.equal(opened.length, 1);
  assert.equal(opened[0].treeName, '모아둔 순간');
  assert.equal(notifies.length, 0, '조용히 막지 않는다 — 창으로 알린다');
  // [그래도 담기]: 원래 하려던 담기를 그대로 한다.
  opened[0].onContinue();
  assert.deepEqual(member.calls.applied, [['quickAdd', { url }]]);
});

test('#876 공유 시트 진입: 주소 모양이 달라도 영상 id가 같으면 안내 창을 연다(규칙 5)', () => {
  const member = memberFixture({ trees: [{ id: 'inbox', inbox: true, title: '모아둔 순간', moments: [{ id: 'm0', url: 'https://youtu.be/abc12345678' }] }] });
  const browser = fakeBrowser({ search: `?quickadd=${encodeURIComponent('https://www.youtube.com/watch?v=abc12345678')}` });
  const opened = [];
  const { intake } = setup({ member, browser, videoDup: { open: (info) => opened.push(info) } });
  intake.flush();
  assert.equal(member.calls.applied.length, 0);
  assert.equal(opened.length, 1, 'youtu.be로 담은 영상을 watch?v=로 다시 담으면 같은 영상이다');
});

test('공유 시트 진입: 쓰기 불가면 안내하고, 준비되면 이어서 담는다', () => {
  const member = memberFixture({ writable: false });
  const browser = fakeBrowser({ search: `?quickadd=${encodeURIComponent('https://b.test/1')}` });
  const { intake, notifies } = setup({ member, browser });
  intake.flush();
  assert.deepEqual(notifies, ['서버 편집 연결이 아직 준비되지 않았어요. 기록은 안전하게 읽을 수 있습니다.']);
  assert.equal(intake.pending()?.url, 'https://b.test/1');
  member.flags.writable = true;
  intake.flush();
  assert.deepEqual(member.calls.applied, [['quickAdd', { url: 'https://b.test/1' }]]);
  assert.equal(intake.pending(), null);
});

test('공유 시트 진입: 적용이 막히면 안내·보관 유지, 다음 상태변경에 재시도한다', () => {
  const member = memberFixture();
  member.apply = () => { throw new Error('먼저 내 기록을 불러오고 저장 연결을 확인해 주세요.'); };
  const browser = fakeBrowser({ search: `?quickadd=${encodeURIComponent('https://b.test/1')}` });
  const { intake, notifies } = setup({ member, browser });
  intake.flush();
  assert.deepEqual(notifies, ['먼저 내 기록을 불러오고 저장 연결을 확인해 주세요.']);
  assert.equal(intake.pending()?.url, 'https://b.test/1');
  member.apply = (action, input) => { member.calls.applied.push([action, input]); return { treeId: 't', momentId: 'm' }; };
  intake.flush();
  assert.deepEqual(member.calls.applied, [['quickAdd', { url: 'https://b.test/1' }]]);
});

test('공유 시트 진입: 읽기 전용 소스·주소 아님은 조용히/안내대로', () => {
  const member = memberFixture();
  const share = setup({ member, source: 'share', browser: fakeBrowser({ search: '?quickadd=https%3A%2F%2Fb.test%2F1' }) });
  share.intake.flush();
  assert.equal(share.member.calls.applied.length, 0);
  assert.deepEqual(share.notifies, []);

  const invalid = setup({ member, source: 'server', browser: fakeBrowser({ search: '?quickadd=notaurl' }) });
  assert.deepEqual(invalid.notifies, ['공유된 내용에서 영상 주소를 찾지 못했어요']);
  assert.equal(invalid.intake.pending(), null, '주소가 아닌 값은 보관하지 않는다');
});

test('붙여넣기: 판정 함수가 막혀도 안내로 끝난다', () => {
  const member = memberFixture();
  const { doc, notifies } = setup({ member, describe: () => { throw new Error('deny'); } });
  doc.dispatch('paste', { target: {}, clipboardData: { getData: () => 'https://a.test/x' } });
  assert.deepEqual(notifies, ['링크 형식을 확인해 주세요.']);
  assert.equal(member.calls.applied.length, 0);
});

test('공유 진입: YouTube 주소는 저장 전에 oEmbed 제목을 받아 함께 넘긴다(#344 계약 공유)', async () => {
  const member = memberFixture();
  const asked = [];
  const browser = fakeBrowser({ search: `?quickadd=${encodeURIComponent(YT)}` });
  const run = setup({
    member, browser, describe: describeYouTube,
    fetchImpl: async (path) => { asked.push(path); return { ok: true, json: async () => ({ title: '영상 제목' }) }; },
  });
  run.intake.flush();
  assert.equal(member.calls.applied.length, 0, '제목을 기다리는 동안에는 아직 담지 않는다');
  assert.ok(await until(() => member.calls.applied.length > 0), '상한 안에 담긴다');
  assert.deepEqual(member.calls.applied, [['quickAdd', { url: YT, mediaMetadata: { title: '영상 제목' } }]]);
  assert.deepEqual(asked, ['/api/youtube/oembed?v=abc12345678'], '기존 서버 oEmbed 프록시 한 벌만 부른다');
  assert.deepEqual(run.notifies, ['모아둔 순간에 담았어요']);
  assert.equal(run.intake.pending(), null);
});

test('붙여넣기: YouTube도 같은 제목을 받아 담는다', async () => {
  const member = memberFixture();
  const run = setup({ member, describe: describeYouTube, fetchImpl: titleFetch('붙여넣은 영상') });
  const event = { target: {}, clipboardData: { getData: () => YT }, preventDefault() { this.prevented = true; } };
  run.doc.dispatch('paste', event);
  assert.equal(event.prevented, true, '기본 붙여넣기는 막고 우리가 담는다');
  assert.ok(await until(() => member.calls.applied.length > 0));
  assert.deepEqual(member.calls.applied, [['quickAdd', { url: YT, mediaMetadata: { title: '붙여넣은 영상' } }]]);
});

test('제목: oEmbed 실패·시간 초과면 주소만 저장한다(저장은 막지 않음)', async () => {
  const denied = setup({
    member: memberFixture(), browser: fakeBrowser({ search: `?quickadd=${encodeURIComponent(YT)}` }),
    describe: describeYouTube, fetchImpl: async () => ({ ok: false }),
  });
  denied.intake.flush();
  assert.ok(await until(() => denied.member.calls.applied.length > 0));
  assert.deepEqual(denied.member.calls.applied, [['quickAdd', { url: YT }]], 'mediaMetadata 없이 주소만');
  assert.deepEqual(denied.notifies, ['모아둔 순간에 담았어요 ' + t('youtube.titleNeeded')]);

  const slow = setup({
    member: memberFixture(), browser: fakeBrowser({ search: `?quickadd=${encodeURIComponent(YT)}` }),
    describe: describeYouTube, fetchImpl: () => new Promise(() => {}), titleWaitMs: 25,
  });
  slow.intake.flush();
  assert.ok(await until(() => slow.member.calls.applied.length > 0), '상한(25ms) 뒤에도 담긴다');
  assert.deepEqual(slow.member.calls.applied, [['quickAdd', { url: YT }]]);
});

test('제목: 기다리는 동안 상태가 여러 번 흘러도 담기는 한 번(강도)', async () => {
  const member = memberFixture();
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const run = setup({
    member, browser: fakeBrowser({ search: `?quickadd=${encodeURIComponent(YT)}` }), describe: describeYouTube,
    fetchImpl: async () => { await gate; return { ok: true, json: async () => ({ title: '영상 제목' }) }; },
  });
  for (let i = 0; i < 5; i += 1) run.intake.flush();
  assert.equal(member.calls.applied.length, 0, '제목을 기다리는 동안에는 담지 않는다');
  release();
  assert.ok(await until(() => member.calls.applied.length > 0));
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(member.calls.applied.length, 1, '여러 번 흘려도 한 번만 담는다');
});

test('제목: 세션 확정 전에는 oEmbed도 부르지 않고, 확정 뒤에 제목과 함께 담는다', async () => {
  const member = memberFixture({ owned: false, writable: false, phase: 'checking' });
  let asked = 0;
  const run = setup({
    member, source: 'file', browser: fakeBrowser({ search: `?quickadd=${encodeURIComponent(YT)}` }), describe: describeYouTube,
    fetchImpl: async () => { asked += 1; return { ok: true, json: async () => ({ title: '영상 제목' }) }; },
  });
  run.intake.flush();
  assert.equal(asked, 0, '확정 전에는 제목 요청도 미룬다');
  member.flags.owned = true; member.flags.writable = true; member.flags.phase = 'synced'; run.state.source = 'server';
  run.intake.flush();
  assert.ok(await until(() => member.calls.applied.length > 0));
  assert.deepEqual(member.calls.applied, [['quickAdd', { url: YT, mediaMetadata: { title: '영상 제목' } }]]);
});

// #788 공유로 받은 주소는 바로 저장하지 않고 쉬운 추가 창을 채워 연다.
test('공유 진입(text에 주소): 로그인 상태면 주소가 채워진 쉬운 추가 창을 열고 저장하지 않는다', () => {
  const member = memberFixture();
  const browser = fakeBrowser({ search: `?${INTAKE_TEXT_PARAM}=영상+https%3A%2F%2Fwww.youtube.com%2Fwatch%3Fv%3Dabc12345678` });
  const run = setup({ member, browser, openQuickWithUrl: () => {} });
  run.intake.flush();
  assert.deepEqual(run.opened, [['https://www.youtube.com/watch?v=abc12345678', { demo: false }]]);
  assert.deepEqual(member.calls.applied, [], '공유는 창을 열고 끝 — 저장은 사용자가 누를 때');
  assert.equal(run.intake.pending(), null);
});

test('공유 진입(url에 주소): text보다 url을 먼저 읽어 창에 채운다', () => {
  const member = memberFixture();
  const browser = fakeBrowser({ search: `?quickadd=${encodeURIComponent('https://www.tiktok.com/@fan/video/123')}&${INTAKE_TEXT_PARAM}=https%3A%2F%2Fother.test%2Fx` });
  const run = setup({ member, browser, openQuickWithUrl: () => {} });
  run.intake.flush();
  assert.deepEqual(run.opened, [['https://www.tiktok.com/@fan/video/123', { demo: false }]]);
});

test('공유 진입: 로그인 전에는 주소를 보관하고, 돌아와서 같은 창을 연다', () => {
  const url = 'https://b.test/1';
  const storage = memoryStorage();
  const away = memberFixture({ owned: false, writable: false, phase: 'login' });
  const first = setup({ member: away, source: 'server', storage, browser: fakeBrowser({ search: `?quickadd=${encodeURIComponent(url)}` }) });
  first.intake.flush();
  assert.deepEqual(first.logins, [undefined], '로그인은 한 번만 시작');
  assert.equal(first.intake.pending()?.url, url, '주소를 잃지 않는다');

  const back = memberFixture({ owned: true, writable: true, phase: 'synced' });
  const second = setup({ member: back, source: 'file', storage, openQuickWithUrl: () => {} });
  second.intake.flush();
  second.state.source = 'server';
  second.intake.flush();
  assert.deepEqual(second.opened, [[url, { demo: false }]], '로그인 뒤 같은 주소가 채워진 창을 연다');
  assert.deepEqual(back.calls.applied, [], '돌아와도 자동 저장하지 않는다');
  assert.equal(second.intake.pending(), null);
});

test('미리보기 공유 진입: 체험으로 창을 채우고 저장·로그인도 하지 않는다', () => {
  const member = memberFixture({ owned: false, writable: false, phase: 'checking' });
  const browser = fakeBrowser({ search: `?${INTAKE_TEXT_PARAM}=%EC%A0%9C%EB%AA%A9+https%3A%2F%2Fa.test%2Fx` });
  const run = setup({ member, browser, source: 'example', isDemo: () => true, openQuickWithUrl: () => {} });
  run.intake.flush();
  assert.deepEqual(run.opened, [['https://a.test/x', { demo: true }]]);
  assert.deepEqual(run.logins, [], '미리보기에서는 로그인으로 보내지 않는다');
  assert.deepEqual(member.calls.applied, [], '미리보기에서는 저장하지 않는다');
  assert.equal(run.intake.pending(), null);
});
