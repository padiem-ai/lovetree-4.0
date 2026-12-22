import { chromium } from 'playwright-core';
import { mkdir } from 'node:fs/promises';
export { BROWSER_CHANNEL, sleep, clickSmart, launch, viewFrameInfo, visibleViewFrame };

// 러너에는 Google Chrome이 없을 수 있다. LOVETREE_POSTDEPLOY_BROWSER=chromium 이면 함께 설치한
// Playwright chromium을 쓴다(CI 미리보기 검사).
const BROWSER_CHANNEL = process.env.LOVETREE_POSTDEPLOY_BROWSER === 'chromium' ? undefined : 'chrome';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function clickSmart(page, selector) {
  try {
    await page.click(selector, { timeout: 5000 });
    return true;
  } catch {
    return page.evaluate((sel) => {
      const node = document.querySelector(sel);
      if (!node) return false;
      // #3074: 목록 카드는 바깥 틀(div)과 그 안을 덮는 단추(.community-card-open)로 나뉜다.
      // 바깥 틀을 누르면 아무 일도 없다 — 누를 수 있는 안쪽 단추를 먼저 찾는다.
      const inner = node.querySelector('.community-card-open') || node.querySelector('button, a') || node;
      inner.click();
      return true;
    }, selector);
  }
}

async function launch(opts) {
  if (opts.cdp) {
    const browser = await chromium.connectOverCDP(opts.cdp);
    const context = browser.contexts()[0] || (await browser.newContext({ locale: 'ko-KR' }));
    return { context, close: async () => { await browser.close(); } };
  }
  await mkdir(opts.profile, { recursive: true });
  const context = await chromium.launchPersistentContext(opts.profile, {
    channel: BROWSER_CHANNEL,
    headless: opts.headless,
    viewport: { width: 1440, height: 900 },
    locale: 'ko-KR',
    args: ['--disable-blink-features=AutomationControlled', '--no-first-run', '--no-default-browser-check']
  });
  return { context, close: async () => { await context.close(); } };
}

// 셸은 #view·#view-next 두 iframe을 번갈아 쓴다(#219). 숨은 iframe에는 이전(빈) 문서가 남아 있어
// "#view만 읽으면" 러너에서 첫 화면이 #view-next에 열렸을 때 빈 값을 읽는다(#243과 같은 원인, 2026-11-08).
// 페이지 안에서 쓸 선택식: 보이는 iframe → 없으면 #view.
const VISIBLE_VIEW_EXPR = "([document.getElementById('view'), document.getElementById('view-next')].find((el) => el && !el.hidden && el.getClientRects().length > 0) || document.getElementById('view'))";

async function visibleViewFrameId(page) {
  return page.evaluate(`(() => {
    const pick = ${VISIBLE_VIEW_EXPR};
    const ready = (el) => el && el.contentDocument && el.contentDocument.readyState !== 'loading';
    for (const id of ['view', 'view-next']) {
      const el = document.getElementById(id);
      if (el && !el.hidden && el.getClientRects().length > 0 && ready(el)) return id;
    }
    return pick ? (pick.id || '') : '';
  })()`).catch(() => '');
}

async function viewFrameInfo(page) {
  // 실패 진단: 두 iframe 각각의 hidden·주소·readyState.
  return page.evaluate(() => ['view', 'view-next'].map((id) => {
    const el = document.getElementById(id);
    if (!el) return { id, missing: true };
    return {
      id,
      hidden: !!el.hidden,
      visible: el.getClientRects().length > 0,
      readyState: el.contentDocument?.readyState || '(문서 없음)',
      href: (el.contentWindow?.location?.href || '').replace(location.origin, '')
    };
  })).catch(() => null);
}

async function viewFrame(page) {
  // 2026-11-08: 첫 여정 등 iframe이 늘어 '첫 번째 하위 frame'이 #view가 아닐 수 있다.
  const el = await page.$('#view').catch(() => null);
  const f = el ? await el.contentFrame().catch(() => null) : null;
  return f || page.frames().find((x) => x !== page.mainFrame()) || null;
}

async function visibleViewFrame(page) {
  const id = await visibleViewFrameId(page);
  if (id) {
    const handle = await page.$('#' + id).catch(() => null);
    const frame = handle ? await handle.contentFrame().catch(() => null) : null;
    if (frame) return frame;
  }
  return viewFrame(page);
}
