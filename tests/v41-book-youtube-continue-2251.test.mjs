import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { serve } from './helpers/screen-audit.mjs';
import { createTree, addMoment } from '../public/v41/domain.mjs';
import { openShellState } from './helpers/shell-states.mjs';

// #2251 1단계: 책 화면 공용 더보기 메뉴의 '유튜브에서 이어 보기' 항목을 실제 화면에서 잰다.
const REQUIRED = process.env.LT_BOOK_YT_CONTINUE_2251_REQUIRE === '1';
let chromium, unavailable = '';
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) unavailable = '화면 시험용 브라우저가 없습니다.';
} catch { unavailable = '화면 시험용 브라우저가 없습니다.'; }
if (!existsSync(new URL('../dist/v41/home.html', import.meta.url))) unavailable = '화면 빌드가 없습니다.';

const at = (day) => '2026-11-' + String(day).padStart(2, '0') + 'T00:00:00.000Z';
const IDS = ['dQw4w9WgXcQ', '9bZkp7q19f0', 'kJQP7kiw5Fk'];
const BASE = 'https://www.youtube.com/watch_videos?video_ids=';

function ytTree() {
  let tree = createTree({ subject: '시험 트리', title: '첫 영상 순간', note: '', emotion: '설렘', date: '2026-11-01', url: 'https://www.youtube.com/watch?v=' + IDS[0] }, at(1));
  let parent = tree.moments[0].id;
  tree = addMoment(tree, { title: '둘째 영상 순간', note: '', emotion: '설렘', date: '2026-11-02', url: 'https://www.youtube.com/watch?v=' + IDS[1] }, parent, at(2));
  parent = tree.moments.at(-1).id;
  tree = addMoment(tree, { title: '사진 순간', note: '', emotion: '설렘', date: '2026-11-03', url: 'https://example.com/photo.jpg' }, parent, at(3));
  parent = tree.moments.at(-1).id;
  tree = addMoment(tree, { title: '셋째 영상 순간', note: '', emotion: '설렘', date: '2026-11-04', url: 'https://youtu.be/' + IDS[2] }, parent, at(4));
  return { ...tree, inbox: false, createdAt: at(1), updatedAt: at(4), moments: tree.moments.map((m) => ({ ...m, links: m.links || [] })) };
}

function noYtTree() {
  let tree = createTree({ subject: '시험 트리', title: '사진 순간 하나로', note: '', emotion: '설렘', date: '2026-11-01', url: 'https://example.com/photo.jpg' }, at(1));
  return { ...tree, inbox: false, createdAt: at(1), updatedAt: at(1), moments: tree.moments.map((m) => ({ ...m, links: m.links || [] })) };
}

async function withBrowser(run) {
  const server = await serve({});
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ headless: true });
  try {
    return await run(browser, base);
  } finally {
    await browser.close();
    await new Promise((resolve) => server.close(resolve));
  }
}

async function openMenuAndRead(page) {
  const frame = page.frameLocator('#view');
  // #2374: 고정 항목이 있으면 넓은 화면에서도 더보기 단추가 보여야 한다. 존재만으로 보지 않고 실제 상자로 잰다.
  await frame.locator('.lt-toolbar-more').waitFor({ state: 'visible', timeout: 15000 });
  const moreBox = await frame.locator('.lt-toolbar-more').boundingBox();
  const moreVisible = !!moreBox && moreBox.width >= 36 && moreBox.height >= 36;
  await frame.locator('.lt-toolbar-more').click();
  const menu = frame.locator('.lt-toolbar-menu');
  await menu.waitFor({ state: 'visible', timeout: 10000 });
  // #2374: 연 뒤 크기 변화가 다시 와도 메뉴와 항목이 보이는지 본다(reflow가 메뉴를 닫지 않아야 한다).
  const cur = page.viewportSize();
  if (cur) await page.setViewportSize({ width: cur.width - 10, height: cur.height });
  await menu.waitFor({ state: 'visible', timeout: 10000 });
  const link = menu.locator('#bookYoutubeContinue');
  const exists = (await link.count()) > 0;
  if (!exists) return { exists: false, moreVisible, moreBox };
  await link.waitFor({ state: 'visible', timeout: 10000 });
  const linkBox = await link.boundingBox();
  const href = await link.getAttribute('href');
  const target = await link.getAttribute('target');
  const rel = await link.getAttribute('rel');
  const text = (await link.innerText()).trim();
  const noteEl = menu.locator('#bookYoutubeContinueNote');
  const note = (await noteEl.count()) > 0 ? (await noteEl.innerText()).trim() : '';
  return { exists: true, href, target, rel, text, note, moreVisible, moreBox, linkBox };
}

test('#2374 책 더보기: 넓은 화면에서도 단추가 보이고 메뉴 안 항목이 실제로 보인다(390·1440 밤·정원)', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    for (const [width, height] of [[1440, 900], [390, 844]]) {
      for (const theme of ['night', 'garden']) {
        const { ctx, page } = await openShellState(browser, base, { kind: 'member', screen: 'book', width, height, theme, tree: ytTree(), touch: width === 390 });
        try {
          const result = await openMenuAndRead(page);
          assert.equal(result.exists, true, `${width} ${theme} 더보기 메뉴에 항목이 있어야 합니다.`);
          assert.equal(result.moreVisible, true, `${width} ${theme} 더보기 단추 상자가 보여야 합니다 — ${JSON.stringify(result.moreBox)}`);
          assert.ok(result.linkBox && result.linkBox.width > 0 && result.linkBox.height > 0, `${width} ${theme} 항목 상자가 0이 아니어야 합니다 — ${JSON.stringify(result.linkBox)}`);
          assert.equal(result.href, BASE + IDS.join(','), `${width} ${theme} href가 순서대로 정확히 맞아야 합니다.`);
          assert.equal(result.target, '_blank', `${width} ${theme} 새 탭이어야 합니다.`);
        } finally {
          await ctx.close();
        }
      }
    }
  });
});

test('#2251 책 더보기: 내 책에서 순서대로 이어 보기 주소가 정확히 붙는다(390·1280)', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    for (const width of [390, 1280]) {
      const { ctx, page } = await openShellState(browser, base, { kind: 'member', screen: 'book', width, height: width === 390 ? 844 : 900, theme: 'night', tree: ytTree() });
      try {
        const result = await openMenuAndRead(page);
        assert.equal(result.exists, true, `${width} 더보기 메뉴에 항목이 있어야 합니다.`);
        assert.equal(result.href, BASE + IDS.join(','), `${width} href가 순서대로 정확히 맞아야 합니다.`);
        assert.equal(result.target, '_blank', `${width} 새 탭이어야 합니다.`);
        assert.match(result.rel || '', /noopener/, `${width} rel에 noopener가 있어야 합니다.`);
        assert.equal(result.text, '유튜브에서 이어 보기', `${width} 항목 글이 기존 '이어 보기'와 구분되어야 합니다.`);
        assert.equal(result.note, '', `${width} 50개 미만이면 잘림 안내가 없어야 합니다.`);
      } finally {
        await ctx.close();
      }
    }
  });
});

test('#2251 책 더보기: 영상 없는 트리에서는 항목이 없다(390)', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 180000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    const { ctx, page } = await openShellState(browser, base, { kind: 'member', screen: 'book', width: 390, height: 844, theme: 'night', tree: noYtTree() });
    try {
      const frame = page.frameLocator('#view');
      // 영상 없으면 고정 항목이 없어 더보기 단추도 열리지 않을 수 있다. 메뉴가 열리면 그 안에서, 아니면 항목 자체가 없는지 본다.
      const moreVisible = await frame.locator('.lt-toolbar-more').waitFor({ state: 'visible', timeout: 8000 }).then(() => true).catch(() => false);
      if (moreVisible) {
        await frame.locator('.lt-toolbar-more').click();
        await frame.locator('.lt-toolbar-menu').waitFor({ state: 'visible', timeout: 10000 });
      }
      assert.equal(await frame.locator('#bookYoutubeContinue').count(), 0, '영상 없으면 항목이 없어야 합니다.');
    } finally {
      await ctx.close();
    }
  });
});

test('#2251 책 더보기: 방문 책에서는 비공개 순간과 화면에 없는 순간이 주소에 들어가지 않는다(390·1280)', {
  skip: !REQUIRED ? '화면 전용 검사로 따로 실행합니다.' : false,
  timeout: 300000
}, async () => {
  if (unavailable) assert.fail(unavailable);
  await withBrowser(async (browser, base) => {
    for (const width of [390, 1280]) {
      const tree = ytTree();
      // 화면 셸이 그리는 순간들에 비공개 표식을 섞어 넣는다. 공개 투영은 순간을 빼지 않으므로
      // 책 화면이 실제로 그리는 배열에 표식이 남아 있는 상태로 잰다.
      tree.moments = tree.moments.map((m, i) => i === 1 ? { ...m, visibility: 'private' } : m);
      const { ctx, page } = await openShellState(browser, base, { kind: 'share', screen: 'book', width, height: width === 390 ? 844 : 900, theme: 'night', tree });
      try {
        const result = await openMenuAndRead(page);
        assert.equal(result.exists, true, `${width} 방문 책에도 같은 메뉴 항목이 있어야 합니다.`);
        assert.equal(result.href, BASE + [IDS[0], IDS[2]].join(','), `${width} 비공개 순간의 id가 주소에 없어야 합니다.`);
        assert.ok(!result.href.includes(IDS[1]), `${width} 주소에 비공개 id가 없어야 합니다.`);
      } finally {
        await ctx.close();
      }
    }
  });
});
