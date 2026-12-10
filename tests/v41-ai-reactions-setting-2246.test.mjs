// #2246 화면: 설정에서 AI 반응 받기를 끄고 켜고 새로고침 뒤에도 유지되는지 본다.
// #2249: 받음일 때만 보이는 범위(모두 받기 / 댓글은 빼기) 고르기 — 서버 저장·새로고침 유지·크기·글자를 수치로 본다.
// LT_AI_REACTIONS_2246_REQUIRE=1일 때만 실행한다(건너뜀=실패).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {serve} from './helpers/screen-audit.mjs';
import {openShellState, openHeaderSettings} from './helpers/shell-states.mjs';
import {createTree, addMoment} from '../public/v41/domain.mjs';

const REQUIRE = process.env.LT_AI_REACTIONS_2246_REQUIRE === '1';
let chromium, unavailable = '';
try {
  ({chromium} = await import('playwright'));
  if (!existsSync(chromium.executablePath())) unavailable = '화면 시험용 브라우저가 없습니다.';
} catch { unavailable = '화면 시험용 브라우저가 없습니다.'; }
if (!existsSync(new URL('../dist/v41/index.html', import.meta.url))) unavailable = '화면 빌드가 없습니다.';

const at = d => '2026-11-' + String(d).padStart(2, '0') + 'T00:00:00.000Z';
function buildTree() {
  let tree = createTree({subject: '시험 트리', title: '기준 무대', note: '시험 메모', emotion: '설렁', date: '2026-11-01', url: ''}, at(1));
  tree = addMoment(tree, {title: '가운데 무대', note: '시험 메모', emotion: '설렁', date: '2026-11-05', url: ''}, tree.moments[0].id, at(5));
  return {...tree, title: '기준 트리', inbox: false, createdAt: at(1), updatedAt: at(9), moments: tree.moments.map(m => ({...m, links: m.links || []}))};
}

test('#2246 설정: AI 반응 받기를 끄고 켜고 새로고침 뒤에도 유지된다', {
  skip: !REQUIRE ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({headless: true});
  try {
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const {ctx, page} = await openShellState(browser, base, {kind: 'member', screen: 'home', width, height, theme, tree: buildTree()});
      try {
        let pref = true, scope = 'all';
        const puts = [];
        await ctx.route('**/api/community/me/ai-reactions*', async route => {
          const method = route.request().method();
          if (method === 'GET') return route.fulfill({json: {receiveAi: pref, scope}});
          try { const body = JSON.parse(route.request().postData() || '{}'); puts.push(body); if (typeof body.receiveAi === 'boolean') pref = body.receiveAi; if (body.scope === 'all' || body.scope === 'no_comments') scope = body.scope; } catch {}
          return route.fulfill({json: {receiveAi: pref, scope}});
        });
        const errors = [];
        page.on('pageerror', e => errors.push(e.message.slice(0, 120)));
        // 설정 → 계정·개인정보 탭 열기
        await openHeaderSettings(page, {menuTimeout: 8000});
        await page.waitForFunction(() => document.getElementById('account-settings')?.open, null, {timeout: 8000});
        await page.waitForTimeout(800);
        const tab = page.locator('#settings-tab-account');
        if (await tab.count()) await tab.click().catch(() => {});
        await page.waitForTimeout(800);
        const toggle = page.locator('#settings-ai-reactions');
        const exists = await toggle.count();
        console.log('TOGGLE w=' + width + ' theme=' + theme + ' exists=' + exists + ' checked=' + (exists ? await toggle.getAttribute('aria-checked') : '-'));
        assert.ok(exists, width + 'px ' + theme + ': AI 반응 받기 스위치가 있어야 한다');
        assert.equal(await toggle.getAttribute('aria-checked'), 'true', width + 'px ' + theme + ': 처음에는 받음이다');
        // #2249: 받음이면 범위 두 칸이 보이고 처음엔 '모두 받기'다. 크기·글자·문구를 수치로 본다.
        const scopeBox = page.locator('#settings-ai-scope');
        await page.waitForFunction(() => document.querySelectorAll('#set-ai-scope-choice button').length === 2, null, {timeout: 8000});
        assert.equal(await scopeBox.isVisible(), true, width + 'px ' + theme + ': 받음이면 범위 줄이 보인다');
        const chips = await page.evaluate(() => [...document.querySelectorAll('#set-ai-scope-choice button')].map(b => {
          const r = b.getBoundingClientRect(), cs = getComputedStyle(b), host = b.parentElement.getBoundingClientRect();
          return {scope: b.dataset.aiScope, text: b.textContent, checked: b.getAttribute('aria-checked'), role: b.getAttribute('role'), w: r.width, h: r.height,
            font: parseFloat(cs.fontSize), inside: r.left >= host.left - 1 && r.right <= host.right + 1, overflow: b.scrollWidth > b.clientWidth + 1};
        }));
        console.log('SCOPE-CHIPS w=' + width + ' theme=' + theme + ' ' + JSON.stringify(chips.map(c => [c.scope, Math.round(c.w) + 'x' + Math.round(c.h), c.font])));
        assert.deepEqual(chips.map(c => [c.scope, c.text, c.checked, c.role]), [['all', '모두 받기', 'true', 'radio'], ['no_comments', '댓글은 빼기', 'false', 'radio']]);
        for (const c of chips) {
          assert.ok(c.h >= 36 && c.w >= 44, width + 'px ' + theme + ': ' + c.scope + ' 칩 크기 ' + Math.round(c.w) + 'x' + Math.round(c.h));
          assert.ok(c.font >= 12, width + 'px ' + theme + ': 글자 12px 이상');
          assert.ok(c.inside && !c.overflow, width + 'px ' + theme + ': ' + c.scope + ' 칩이 칸 밖으로 나가거나 글자가 잘리지 않는다');
        }
        const scopeText = await page.locator('#settings-ai-reactions-title').evaluate(el => el.closest('section').innerText);
        assert.ok(!/undefined|null|NaN|settings[.]/.test(scopeText), width + 'px ' + theme + ': 화면 글자에 undefined·null·NaN·사전 키가 없다');
        // 범위 고르기: 서버에 {scope}만 보내고, 칩이 바뀐다.
        await page.locator('#set-ai-scope-choice [data-ai-scope="no_comments"]').click();
        await page.waitForFunction(() => document.querySelector('#set-ai-scope-choice [data-ai-scope="no_comments"]')?.getAttribute('aria-checked') === 'true', null, {timeout: 8000});
        assert.equal(scope, 'no_comments', width + 'px ' + theme + ': 댓글은 빼기가 서버에 저장된다');
        assert.deepEqual(puts.at(-1), {scope: 'no_comments'}, width + 'px ' + theme + ': 바뀐 칸만 보낸다');
        assert.equal(pref, true, width + 'px ' + theme + ': 범위를 골라도 받음은 그대로다');
        await toggle.click();
        await page.waitForFunction(() => document.querySelector('#settings-ai-reactions')?.getAttribute('aria-checked') === 'false', null, {timeout: 8000});
        assert.equal(pref, false, width + 'px ' + theme + ': 끄면 서버에 안 받음으로 저장된다');
        assert.equal(await scopeBox.isVisible(), false, width + 'px ' + theme + ': 안 받음이면 범위 줄이 접힌다');
        assert.equal(scope, 'no_comments', width + 'px ' + theme + ': 끄면 범위 값은 남는다');
        // 새로고침 뒤에도 유지
        await page.reload({waitUntil: 'load'});
        await page.waitForTimeout(2000);
        await openHeaderSettings(page, {menuTimeout: 8000});
        await page.waitForFunction(() => document.getElementById('account-settings')?.open, null, {timeout: 8000});
        await page.waitForTimeout(800);
        const tab2 = page.locator('#settings-tab-account');
        if (await tab2.count()) await tab2.click().catch(() => {});
        await page.waitForTimeout(800);
        const toggle2 = page.locator('#settings-ai-reactions');
        assert.equal(await toggle2.getAttribute('aria-checked'), 'false', width + 'px ' + theme + ': 새로고침 뒤에도 안 받음이 유지된다');
        assert.equal(await page.locator('#settings-ai-scope').isVisible(), false, width + 'px ' + theme + ': 새로고침 뒤에도 범위 줄은 접혀 있다');
        // 다시 켜기
        await toggle2.click();
        await page.waitForFunction(() => document.querySelector('#settings-ai-reactions')?.getAttribute('aria-checked') === 'true', null, {timeout: 8000});
        assert.equal(pref, true);
        // 다시 켜면 마지막으로 고른 범위(댓글은 빼기)로 돌아온다.
        await page.waitForFunction(() => document.querySelector('#set-ai-scope-choice [data-ai-scope="no_comments"]')?.getAttribute('aria-checked') === 'true', null, {timeout: 8000});
        assert.equal(await page.locator('#settings-ai-scope').isVisible(), true, width + 'px ' + theme + ': 다시 켜면 범위 줄이 보인다');
        assert.equal(await page.locator('#set-ai-scope-choice [data-ai-scope="all"]').getAttribute('aria-checked'), 'false');
        assert.deepEqual(errors.filter(e => !/localStorage/.test(e)), []);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});
