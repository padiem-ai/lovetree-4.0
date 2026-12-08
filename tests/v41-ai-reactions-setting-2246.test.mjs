// #2246 화면: 설정에서 AI 반응 받기를 끄고 켜고 새로고침 뒤에도 유지되는지 본다.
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
        let pref = true;
        await ctx.route('**/api/community/me/ai-reactions*', async route => {
          const method = route.request().method();
          if (method === 'GET') return route.fulfill({json: {receiveAi: pref}});
          try { const body = JSON.parse(route.request().postData() || '{}'); if (typeof body.receiveAi === 'boolean') pref = body.receiveAi; } catch {}
          return route.fulfill({json: {receiveAi: pref}});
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
        await toggle.click();
        await page.waitForFunction(() => document.querySelector('#settings-ai-reactions')?.getAttribute('aria-checked') === 'false', null, {timeout: 8000});
        assert.equal(pref, false, width + 'px ' + theme + ': 끄면 서버에 안 받음으로 저장된다');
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
        // 다시 켜기
        await toggle2.click();
        await page.waitForFunction(() => document.querySelector('#settings-ai-reactions')?.getAttribute('aria-checked') === 'true', null, {timeout: 8000});
        assert.equal(pref, true);
        assert.deepEqual(errors.filter(e => !/localStorage/.test(e)), []);
      } finally { await ctx.close(); }
    }
  } finally {
    await browser.close();
    await new Promise(r => server.close(r));
  }
});
