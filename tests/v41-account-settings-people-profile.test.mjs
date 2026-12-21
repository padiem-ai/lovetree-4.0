// #2824 D: 설정 프로필 탭의 '내 프로필'(한마디·대표 트리) 실행 시험 — v41-account-settings.test.mjs가 1,000줄을 넘어 주제별로 나눈다.
// 서버 규칙(60자·줄바꿈·주소 모양·대표 자격·글쓰기 제한)은 tests/people-profile-2824.test.mjs가 고정한다.
// 여기서는 화면이 서버 응답을 그대로 보여 주는지, 저장 요청 본문, 오류 문구, 누름 44px·넘침 0·12px를 잰다.
// LT_SHELL_952_REQUIRE=1 일 때 실행(CI 화면 잡 — 건너뜀=실패). 캡처는 LT_2824_SHOTS 폴더가 있을 때만 남긴다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { openHeaderSettings } from './helpers/shell-states.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

const REQUIRE952 = process.env.LT_SHELL_952_REQUIRE === '1';
let chromium = null;
let skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright chromium이 설치되어 있지 않아 실행 시험을 건너뜀';
} catch {
  skip = 'playwright 패키지가 없어 실행 시험을 건너뜀';
}
if (REQUIRE952 && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 실행 시험을 건너뜀';
const SKIP = REQUIRE952 ? false : (skip || false);

function oneTree() {
  let tree = createTree({ subject: '시험', title: '시험 트리', note: '', emotion: '설렘', date: '2026-11-18', url: '' }, '2026-11-18T00:00:00Z');
  tree = addMoment(tree, { title: '순간', note: '', emotion: '설렘', date: '2026-11-18', url: '' }, tree.moments[0].id, '2026-11-18T00:01:00Z');
  return tree;
}
const CHOICES = [
  { treeId: 'tree_spring', shareId: 'share_spring', title: '봄 노래 모음' },
  { treeId: 'tree_live', shareId: 'share_live', title: '무대 영상 다시 보기 — 아주 긴 트리 이름도 고르기 칸 안에 들어가야 합니다' }
];

// 로그인한 회원으로 앱을 열고, 프로필 API는 profile()이 주는 값으로 답한다. save(body)는 PUT 응답을 정한다.
async function boot(browser, { width, theme, profile, save }) {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
  await ctx.addInitScript(value => { try { localStorage.setItem('lt41.theme', value); } catch {} }, theme);
  const calls = [];
  await ctx.route('**/api/**', route => route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
  await ctx.route('**/api/workspace*', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state: { version: 1, trees: [oneTree()] }, subject: '검사기계정', writeSubjectBound: true, savedAt: '2026-11-16T09:00:00.000Z' }) }));
  await ctx.route('**/api/community/me/profile', async route => {
    const request = route.request();
    if (request.method() === 'PUT') {
      const body = JSON.parse(request.postData() || '{}');
      calls.push(body);
      const answer = save(body);
      return route.fulfill({ status: answer.status || 200, contentType: 'application/json', body: JSON.stringify(answer.body) });
    }
    return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ profile: profile() }) });
  });
  const page = await ctx.newPage();
  await page.goto(base + '/v41/?account=1', { waitUntil: 'load' });
  await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
  await page.waitForFunction(() => !document.getElementById('account-avatar')?.hidden, null, { timeout: 10000 });
  await page.waitForTimeout(500);
  return { server, ctx, page, calls };
}
async function openProfileTab(page) {
  await openHeaderSettings(page, { menuTimeout: 5000 });
  await page.waitForFunction(() => document.getElementById('account-settings')?.open, null, { timeout: 5000 });
  await page.click('#settings-tab-profile');
  // 프로필 탭의 큰 화면 비율(#987)을 지키려고 '내 프로필' 칸은 접힌 채로 시작하고, 공개 아이디 저장 단추 옆 단추로 연다.
  const toggle = page.locator('#people-profile-toggle');
  await toggle.waitFor({ state: 'visible', timeout: 10000 });
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false', '처음에는 접혀 있다');
  assert.equal(await page.locator('#account-settings-people-profile').isHidden(), true, '접혀 있으면 칸이 보이지 않는다');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true', '누르면 펼쳐진다');
  await page.locator('#people-profile-form').waitFor({ state: 'visible', timeout: 10000 });
}
// '내 프로필' 칸 안의 수치: 가로 넘침, 누를 수 있는 것의 크기, 12px 미만 글자, undefined·null·NaN.
function sectionMetrics(page) {
  return page.evaluate(() => {
    const box = document.getElementById('account-settings-people-profile');
    const shown = el => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden';
    const area = box.getBoundingClientRect();
    const controls = [...box.querySelectorAll('input,select,button')].filter(shown).map(el => {
      const rect = el.getBoundingClientRect();
      return { id: el.id, width: Math.round(rect.width), height: Math.round(rect.height), left: Math.round(rect.left), right: Math.round(rect.right) };
    });
    const texts = [...box.querySelectorAll('*')].filter(el => shown(el) && [...el.childNodes].some(node => node.nodeType === 3 && node.textContent.trim()));
    return {
      overflow: box.scrollWidth - box.clientWidth,
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      small: controls.filter(item => item.height < 44 || item.width < 44),
      outside: controls.filter(item => item.left < Math.floor(area.left) - 1 || item.right > Math.ceil(area.right) + 1),
      tinyText: texts.filter(el => parseFloat(getComputedStyle(el).fontSize) < 12).map(el => el.textContent.trim().slice(0, 20)),
      badText: /undefined|null|NaN/.test(box.innerText)
    };
  });
}

test('#2824 D 설정 내 프로필: 받은 한마디·대표 트리를 보이고, 고쳐 저장하면 본문 그대로 PUT — 누름 44px·넘침 0 (1440·390 × 밤·정원)', { skip: SKIP, timeout: 240000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch();
  const shots = process.env.LT_2824_SHOTS || '';
  try {
    for (const [width, theme] of [[1440, 'night'], [1440, 'garden'], [390, 'night'], [390, 'garden']]) {
      let current = { bio: '계절마다 듣는 노래', bioHidden: false, representativeTreeId: 'tree_live', representativeActive: true, choices: CHOICES };
      const { server, ctx, page, calls } = await boot(browser, { width, theme, profile: () => current, save: body => {
        current = { ...current, bio: body.bio, representativeTreeId: body.representativeTreeId, representativeActive: !!body.representativeTreeId };
        return { body: { profile: current } };
      } });
      try {
        await openProfileTab(page);
        const box = page.locator('#account-settings-people-profile');
        assert.equal(await box.locator('h3').innerText(), '내 프로필');
        assert.equal(await page.inputValue('#people-profile-bio'), '계절마다 듣는 노래');
        assert.equal(await page.locator('#people-profile-bio-count').innerText(), '10/60자');
        assert.equal(await page.inputValue('#people-profile-tree'), 'tree_live', '고른 대표 트리가 골라져 있다');
        assert.deepEqual(await page.locator('#people-profile-tree option').allInnerTexts(), ['자동(최근에 순간을 담은 트리)', ...CHOICES.map(row => row.title)]);
        assert.equal(await page.locator('#people-profile-bio-hidden').isHidden(), true, '숨기지 않았으면 숨김 안내가 없다');
        const metrics = await sectionMetrics(page);
        assert.deepEqual(metrics, { overflow: 0, docOverflow: 0, small: [], outside: [], tinyText: [], badText: false }, `${width} ${theme}`);
        if (shots) await box.screenshot({ path: `${shots}/settings-${width}-${theme}.png` });
        if (width === 1440 && theme === 'night') {
          await page.fill('#people-profile-bio', '  봄 노래를 모아요  ');
          await page.selectOption('#people-profile-tree', { index: 0 });
          assert.equal(await page.inputValue('#people-profile-tree'), '', '자동을 고르면 값이 비어 있다');
          await page.click('#people-profile-save');
          await page.locator('#people-profile-status').getByText('프로필을 저장했어요.').waitFor({ timeout: 10000 });
          assert.deepEqual(calls, [{ bio: '봄 노래를 모아요', representativeTreeId: null }], '앞뒤 공백을 정리하고 자동 대표는 null로 보낸다');
          assert.equal(await page.inputValue('#people-profile-tree'), '');
          await page.fill('#people-profile-bio', '');
          await page.click('#people-profile-save');
          await page.waitForFunction(() => document.getElementById('people-profile-status').textContent === '프로필을 저장했어요.' && !document.getElementById('people-profile-save').disabled, null, { timeout: 10000 });
          assert.deepEqual(calls.at(-1), { bio: null, representativeTreeId: null }, '비우면 한마디를 지운다(null)');
        }
      } finally { await ctx.close(); server.close(); }
    }
  } finally { await browser.close(); }
});

test('#2824 D 설정 내 프로필: 서버 거절은 사전 문구로, 숨긴 한마디·꺼진 대표·고를 트리 없음 안내(1440 정원)', { skip: SKIP, timeout: 180000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch();
  try {
    const answers = [
      { status: 400, body: { error: { code: 'profile_bio_contact', message: 'x' } } },
      { status: 403, body: { error: { code: 'member_write_restricted', message: 'x' } } },
      { status: 429, body: { error: { code: 'rate_limited', message: 'x' } } },
      { status: 400, body: { error: { code: 'profile_tree_not_public', message: 'x' } } }
    ];
    let profile = { bio: '숨겨진 글', bioHidden: true, representativeTreeId: 'tree_gone', representativeActive: false, choices: CHOICES };
    const { server, ctx, page, calls } = await boot(browser, { width: 1440, theme: 'garden', profile: () => profile, save: () => answers.shift() });
    try {
      await openProfileTab(page);
      assert.equal(await page.locator('#people-profile-bio-hidden').innerText(), '운영센터가 한마디를 숨겼어요. 고쳐 저장해도 다른 사람에게는 보이지 않아요.');
      assert.equal(await page.inputValue('#people-profile-tree'), '', '지금 대표로 쓸 수 없는 트리는 자동으로 보인다');
      assert.equal(await page.locator('#people-profile-tree-note').innerText(), '고른 대표 트리가 지금 둘러보기에 나오지 않아서 최근 트리가 대표로 보여요.');
      const expected = [
        '한마디에는 웹 주소·이메일·전화번호를 넣을 수 없어요.',
        '글쓰기가 제한된 동안에는 프로필을 바꿀 수 없어요.',
        '잠시 뒤 다시 저장해 주세요.',
        '둘러보기에 나오는 내 트리만 대표로 고를 수 있어요. 목록을 다시 불러와 골라 주세요.'
      ];
      for (const text of expected) {
        await page.click('#people-profile-save');
        await page.locator('#people-profile-error').getByText(text, { exact: true }).waitFor({ timeout: 10000 });
        await page.waitForFunction(() => !document.getElementById('people-profile-save').disabled, null, { timeout: 5000 });
      }
      assert.equal(calls.length, 4, '거절마다 한 번씩만 보낸다');
      const metrics = await sectionMetrics(page);
      assert.deepEqual([metrics.overflow, metrics.docOverflow, metrics.small, metrics.tinyText, metrics.badText], [0, 0, [], [], false]);
    } finally { await ctx.close(); server.close(); }
    // 고를 트리가 없으면 고르기 칸을 끄고 이유를 한 줄로.
    const empty = { bio: null, bioHidden: false, representativeTreeId: null, representativeActive: false, choices: [] };
    const second = await boot(browser, { width: 390, theme: 'night', profile: () => empty, save: () => ({ body: { profile: empty } }) });
    try {
      await openProfileTab(second.page);
      await second.page.waitForFunction(() => document.getElementById('people-profile-tree')?.disabled === true, null, { timeout: 10000 });
      assert.equal(await second.page.locator('#people-profile-tree-note').innerText(), '둘러보기에 나오는 공개 트리가 없어서 대표 트리를 고를 수 없어요. 트리를 공개하고 둘러보기 소개를 켜면 고를 수 있어요.');
      assert.equal(await second.page.inputValue('#people-profile-bio'), '');
      assert.equal(await second.page.locator('#people-profile-bio-count').innerText(), '0/60자');
    } finally { await second.ctx.close(); second.server.close(); }
  } finally { await browser.close(); }
});

test('#2824 D 설정 내 프로필: 로그아웃 상태에서는 칸이 숨고 프로필을 읽지 않는다', { skip: SKIP, timeout: 120000 }, async () => {
  if (skip) assert.fail(skip);
  const browser = await chromium.launch();
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const guest = await browser.newPage({ locale: 'ko-KR' });
  const asked = [];
  try {
    await guest.route('**/api/**', route => { asked.push(new URL(route.request().url()).pathname); return route.fulfill({ status: 401, json: { error: { code: 'unauthenticated' } } }); });
    await guest.goto(base + '/v41/');
    await guest.waitForFunction(() => document.body.dataset.member === 'out');
    assert.notEqual(await guest.getAttribute('#account-settings-people-profile', 'hidden'), null, '로그아웃이면 내 프로필 칸은 숨김 상태다');
    assert.notEqual(await guest.getAttribute('#people-profile-toggle', 'hidden'), null, '로그아웃이면 내 프로필 여닫기 단추도 숨김 상태다');
    assert.equal(asked.filter(path => path === '/api/community/me/profile').length, 0, '로그아웃이면 내 프로필을 묻지 않는다');
  } finally { await browser.close(); server.close(); }
});
