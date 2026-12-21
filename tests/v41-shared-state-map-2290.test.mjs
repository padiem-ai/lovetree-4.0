import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';

// #2290: 지도가 열린 채 다른 곳(셸 원본)에서 순간 제목·꼬리표를 바꾸면 지도가 다시 불러오지 않아도 바로 반영된다.
// 신호는 공용 저장소(LT41MomentStore)의 한 구독으로 받는다 — 구독을 빼면 이 시험이 실패한다.
// 화면을 열고 닫기를 되풀이해도 구독은 한 번만 걸린다.
const REQUIRE = process.env.LT_SHARED_STATE_MAP_2290_REQUIRE === '1';
let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 화면 시험을 건너뜀'; }
if (REQUIRE && !existsSync(new URL('../dist/v41/home.html', import.meta.url))) skip = '빌드 결과가 없어 화면 시험을 건너뜀(확장자 검사)';

function tree() {
  let t = createTree({ subject: '시험 가수', title: '첫 순간', note: '첫 메모', emotion: '설렘', date: '2026-12-07', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, '2026-12-07T00:00:00Z');
  const root = t.moments[0].id;
  t = addMoment(t, { title: '둘째 순간', note: '둘 메모', emotion: '설렘', date: '2026-12-07', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, root, '2026-12-07T00:01:00Z');
  t = addMoment(t, { title: '셋째 순간', note: '셋 메모', emotion: '그리움', date: '2026-12-07', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' }, root, '2026-12-07T00:02:00Z');
  return { ...t, moments: t.moments.map((m, i) => ({ ...m, keywords: [i === 0 ? '노래:첫곡' : '노래:다른곡'] })) };
}

// 구독 횟수를 재는 앞선 걸기 — 문서가 새로 열릴 때마다 세어 한 문서에서 한 번만 걸리는지 본다.
const SUB_COUNT_INIT = `
window.__subCount = 0;
let __store = null;
try {
  Object.defineProperty(window, 'LT41MomentStore', {
    configurable: true,
    get() { return __store; },
    set(v) {
      __store = v;
      if (v && typeof v.subscribe === 'function' && !v.__counted) {
        const orig = v.subscribe.bind(v);
        v.subscribe = (fn) => { window.__subCount += 1; return orig(fn); };
        v.__counted = true;
      }
    }
  });
} catch (e) {}
`;

test('#2290 지도가 열린 채 제목·꼬리표를 바꾸면 새로 고침 없이 반영되고 구독은 한 번이다', { skip: REQUIRE ? false : skip, timeout: 300000 }, async () => {
  if (skip) assert.fail(skip);
  const server = await serve();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width: 1440, height: 900 } });
    await ctx.addInitScript(SUB_COUNT_INIT);
    await ctx.route('**://i.ytimg.com/**', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"><rect width="10" height="10" fill="#333"/></svg>' }));
    await ctx.route('**/api/**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"items":[]}' }));
    const fixture = tree();
    const state = { version: 1, trees: [fixture], prefs: {} };
    await ctx.route('**/api/workspace**', (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ revision: 1, state, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-12-07T09:00:00.000Z' }) }));
    const page = await ctx.newPage();
    await page.goto(origin + '/v41/?account=1', { waitUntil: 'load', timeout: 60000 });
    await page.waitForFunction(() => !!window.LT41?.trees?.length, null, { timeout: 20000 });
    let mapFrame = null;
    const frame = () => mapFrame;
    async function refreshMapFrame() {
      for (const f of page.frames()) {
        if (!/track56-network/.test(f.url())) continue;
        try {
          const ok = await f.evaluate(() => {
            const el = window.frameElement;
            return !!el && !el.hidden && document.documentElement?.dataset?.v41Screen === 'network';
          });
          if (ok) { mapFrame = f; return f; }
        } catch {}
      }
      mapFrame = null;
      return null;
    }

    async function openMap() {
      await page.evaluate(() => { location.hash = '#my/network'; });
      await page.waitForFunction(() => { const f = document.querySelector('#view:not([hidden])'); return f?.contentDocument?.documentElement?.dataset?.v41Screen === 'network'; }, null, { timeout: 20000 });
      assert.ok(await refreshMapFrame(), '지도 프레임이 열린다');
      await frame().waitForFunction(() => (window.__lovetreeStats?.moments ?? -1) === 3, null, { timeout: 20000 });
    }

    await openMap();
    // 앞 조건: 공용 저장소 모듈이 지도 문서에 싣어 있고 구독이 한 번만 걸려 있어야 한다 — 되돌리면 여기서 실패한다.
    assert.equal(await frame().evaluate(() => typeof globalThis.LT41MomentStore?.subscribe), 'function', '공용 저장소 모듈이 지도 문서에 싣어 진다');
    assert.equal(await frame().evaluate(() => window.__subCount ?? -1), 1, '처음 열 때 구독이 한 번만 걸린다');
    const firstId = fixture.moments[0].id;
    await frame().evaluate((id) => { window.__MAP_MARK__ = 'kept'; window.dispatchEvent(new CustomEvent('lt-wide-open-moment', { detail: { id } })); }, firstId);
    await frame().waitForFunction(() => document.getElementById('detail')?.classList.contains('open'), null, { timeout: 15000 });
    assert.equal((await frame().locator('#detailTitle').innerText()).trim(), '첫 순간', '처음에 첫 순간 제목이 보인다');
    assert.equal(await frame().evaluate(() => globalThis.LT41MomentStore?.version?.() ?? -1), 0, '지도가 열린 뒤 아직 저장 신호가 없다(구독 앞 조건)');
    const hrefBefore = await frame().evaluate(() => location.href);

    // 다른 화면(셸 원본)에서 제목·꼬리표를 바꾸고 저장 알림을 보낸다 — 지도 프레임은 그대로 둔다.
    await page.evaluate((id) => {
      const treeNow = window.LT41?.tree;
      const moment = treeNow?.moments?.find((m) => m.id === id);
      if (!moment) throw new Error('셸 원본에 순간이 없다');
      moment.title = '새 제목';
      moment.keywords = ['노래:새곡'];
      const frameEl = document.querySelector('#view:not([hidden])');
      frameEl?.contentWindow?.postMessage({ type: window.LT41_MSG.tagsSaved }, location.origin);
      frameEl?.contentWindow?.postMessage({ type: window.LT41_MSG.momentsSaved, momentId: id }, location.origin);
    }, firstId);
    await frame().waitForFunction(() => document.getElementById('detailTitle')?.textContent?.trim() === '새 제목', null, { timeout: 15000 })
      .catch(async () => {
        const dump = await frame().evaluate(() => ({
          title: document.getElementById('detailTitle')?.textContent || '',
          basic: document.getElementById('dBasic')?.textContent || '',
          version: globalThis.LT41MomentStore?.version?.() ?? -1,
          mark: globalThis.__MAP_MARK__ || '(없음)'
        })).catch(() => null);
        assert.fail('제목·꼬리표 변경이 새로 고침 없이 지도가 따라오지 않음: ' + JSON.stringify(dump));
      });
    assert.match(await frame().locator('#dBasic').innerText(), /새곡/, '꼬리표가 상세 판에 바로 보인다');
    const after = await frame().evaluate(() => ({
      version: globalThis.LT41MomentStore?.version?.() ?? -1,
      href: location.href,
      mark: globalThis.__MAP_MARK__ || '(없음)',
      detailOpen: document.getElementById('detail')?.classList.contains('open')
    }));
    assert.ok(after.version >= 1, '저장 신호를 공용 저장소가 받았다');
    assert.equal(after.href, hrefBefore, '지도 프레임이 새로 고침 없이 같은 문서로 남는다');
    assert.equal(after.mark, 'kept', '같은 지도 문서가 남는다(다시 열리지 않는다)');
    assert.equal(after.detailOpen, true, '열려 있던 상세 판이 그대로 남는다');

    // 열고 닫기를 다섯 번 되풀이해도 한 문서에서 구독은 한 번만 걸린다.
    for (let cycle = 0; cycle < 5; cycle++) {
      await page.evaluate(() => { location.hash = '#my/book'; });
      await page.waitForFunction(() => { const f = document.querySelector('#view:not([hidden])'); return f?.contentDocument?.documentElement?.dataset?.v41Screen === 'book'; }, null, { timeout: 20000 });
      await openMap();
      assert.equal(await frame().evaluate(() => window.__subCount ?? -1), 1, `닫고 다시 열기 ${cycle + 1}번째 뒤에도 구독 한 번`);
    }
    await ctx.close();
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
});
