import { closeAll, closeServer } from './close-all.mjs';
import assert from 'node:assert/strict';
import { serve } from './screen-audit.mjs';

const video = 'https://youtu.be/aqz-KE-bpKQ';
const bookMoments = [
  { id: 'm01', title: '첫 영상', parentId: null, url: video },
  { id: 'm02', title: '둘째 순간', parentId: 'm01' },
  { id: 'm03', title: '다른 길', parentId: 'm01' },
  { id: 'm04', title: '끝 순간', parentId: 'm02' }
].map((moment, i) => ({
  date: '2026-01-0' + (i + 1),
  createdAt: '2026-01-0' + (i + 1) + 'T00:00:00Z',
  createdOrder: i, emotion: '설렘', note: '이어진 기록', type: moment.url ? 'video' : 'memo',
  url: '', keywords: [], links: [], ...moment
}));
const workspace = {
  revision: 1, subject: 'overlay-fixture', writeSubjectBound: true,
  state: { version: 1, prefs: {}, trees: [{
    id: 'overlay-fixture', subject: '시험', title: '이어진 순간',
    createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-04T00:00:00Z',
    moments: bookMoments
  }] }
};
const mapContext = { source: 'example', momentId: 'm01', tree: {
  id: 'map-example', title: '이어진 순간', moments: bookMoments,
  edges: bookMoments.slice(1).map((moment, index) => ({
    kind: 'parent', from: bookMoments[index].id, to: moment.id
  })),
  demoData: { moments: bookMoments.map(moment => ({ ...moment, externalUrl: moment.url })) }
} };
const mapFixture = '<!doctype html><html lang="ko"><body data-record-source="example"><script>window.LT41=' +
  JSON.stringify(mapContext) + ';</script><iframe id="view" title="관계 지도" src="/v41/views/track56-network.html" ' +
  'style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe></body></html>';

export async function overlayFixture(t, chromium, screen) {
  const browser = await chromium.launch({ headless: true });
  const server = await serve({ '/map-overlay-fixture.html': mapFixture });
  t.after(async () => {
    await closeAll(() => browser.close(), () => closeServer(server));
  });
  return async (width, theme) => {
    const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
    await ctx.addInitScript(theme => {
      localStorage.setItem('lt41.theme', theme);
      localStorage.setItem('lt41.boardTheme', theme);
    }, theme);
    const page = await ctx.newPage();
    await page.route(/^https?:\/\//, route => {
      const url = new URL(route.request().url());
      if (url.hostname === '127.0.0.1') return route.continue();
      if (url.pathname.startsWith('/embed/')) return route.fulfill({ contentType: 'text/html', body: '<title>재생기</title>' });
      return route.abort();
    });
    await page.route('**/api/youtube/oembed*', route => route.fulfill({ json: { videoId: 'aqz-KE-bpKQ', title: '첫 영상', authorName: '시험' } }));
    const base = 'http://127.0.0.1:' + server.address().port + '/v41/';
    if (screen === 'book') {
      await page.route('**/api/workspace*', route => route.fulfill({ json: workspace }));
      await page.goto(base + '?account=1');
      await page.waitForFunction(() => window.LT41?.tree?.id === 'overlay-fixture');
      await page.evaluate(() => document.querySelector('[data-view="track59-sketchbook.html"]').click());
    } else await page.goto(new URL('../map-overlay-fixture.html', base).href);
    await page.waitForFunction(screen => {
      const view = document.getElementById('view');
      const next = document.getElementById('view-next');
      const inner = view?.contentWindow;
      if (view?.hidden || (next && (!next.hidden || next.contentWindow.location.href !== 'about:blank'))) return false;
      return screen === 'book' ? Boolean(inner?.__TRACK59__?.openPlayback) : Boolean(inner?.__lt?.paths.length);
    }, screen);
    const frame = await page.locator('#view').elementHandle().then(handle => handle.contentFrame());
    await frame.evaluate(async () => {
      const { applyViewAccessibility } = await import('/v41/view-a11y.mjs');
      applyViewAccessibility(document, window);
      await document.fonts.ready;
    });
    return { page, frame, ctx };
  };
}

const setBookBranch = frame => frame.evaluate(() => {
  const book = window.__TRACK59__;
  for (let i = 0; i < book.pageCount(); i++) {
    if (book.currentSpread()?.branch) return;
    book.jump(i, book.momentAtPos(i)?.id);
  }
  if (!book.currentSpread()?.branch) throw Error('Fixture needs a book branch');
});
const selectMapMoment = (frame, branch = false) => frame.evaluate(branch => {
  const map = window.__lt;
  const path = branch && map.paths.find(path => path.nodes.length > 1);
  if (branch && !path) throw Error('Fixture needs a map sequence');
  if (path) {
    // 현재 지도 데이터는 갈래 정보를 만들지 않는다. 예시 재생기의 기존 갈래 경로를 시험 데이터로 채운다.
    const child = { ...path, id: 'overlay-fixture-branch', nodes: path.nodes.slice(1), branchAt: -1, children: [] };
    map.pathById[child.id] = child;
    path.branchAt = 1;
    path.children = [child.id];
  }
  const node = path ? map.nodes.find(node => node.id === path.nodes[0]) : map.FIRST;
  map.selectMoment(node, true);
}, branch);
const openMedia = frame => frame.evaluate(url => window.LTMedia.openLightbox(url, '미디어 크게 보기'), video);
const classicDetail = frame => frame.evaluate(() => { lastMoment = metadataFor(LTDEMO.get()); });
const classicViewer = frame => frame.evaluate(() => window.openViewer());
const openOverview = async frame => {
  const button = frame.locator('#bookDisplayList');
  if (!(await button.isVisible())) {
    await frame.locator('.lt-toolbar-more').click();
    // 느린 실행기에서는 ⋯를 눌러도 메뉴가 열리는 상태가 바로 오지 않는다 — 항목을 누르기 전에 메뉴가 열린 것을 기다린다.
    await frame.waitForFunction(() => { const m = document.querySelector('.lt-screen-toolbar .lt-toolbar-menu'); return !!m && !m.hidden; }, null, { timeout: 10000 });
  }
  await button.click({ timeout: 4000 });
};

export const bookOverlays = [
  { id: 'viewer', dialog: '#viewer.open', first: '#viewerClose', opener: '#playAllBtn', prepare: classicDetail, open: classicViewer },
  { id: 'branch', dialog: '#branchModal.open', first: '#branchClose', opener: '#branchTab', prepare: setBookBranch },
  { id: 'overview', dialog: '#archivePanel.open', first: '#archiveClose', opener: '#bookDisplayList,.lt-toolbar-more', open: openOverview },
  { id: 'playback', dialog: '#playback.open', first: '#pbClose', opener: '#playAllBtn' },
  { id: 'media', dialog: '.lt-lightbox', first: '.lt-lightbox-close', opener: '#playAllBtn', open: openMedia, delayReturn: true }
];

export const mapOverlays = [
  { id: 'viewer', dialog: '#ltViewer.open', first: '#closeViewer', opener: '#detailOpen', prepare: selectMapMoment, delayReturn: true },
  { id: 'branch', dialog: '#branchChooser.open', first: '#branchOptions button:first-child', opener: '#cinemaFromMoment', prepare: frame => selectMapMoment(frame, true) },
  { id: 'media', dialog: '.lt-lightbox', first: '.lt-lightbox-close', opener: '#detailOpen', prepare: selectMapMoment, open: openMedia }
];

export async function openOverlay(frame, spec) {
  await spec.prepare?.(frame);
  const opener = frame.locator(spec.opener).filter({ visible: true }).first();
  await opener.focus({ timeout: 4000 });
  const index = await frame.evaluate(() => navigation.currentEntry.index);
  if (spec.open) await spec.open(frame);
  else await opener.click({ timeout: 4000 });
  await frame.locator(spec.dialog).waitFor({ state: 'visible', timeout: 4000 });
  return index;
}

const focusIs = async (frame, selector) => {
  await frame.waitForFunction(selector => document.activeElement?.matches(selector), selector, { timeout: 4000 })
    .catch(async error => {
      const state = await frame.evaluate(() => ({ id: document.activeElement?.id, tag: document.activeElement?.tagName }));
      throw Error('초점 ' + selector + ' 기대 ' + JSON.stringify(state), { cause: error });
    });
};
const closed = (frame, spec, index) => frame.waitForFunction(
  ({ dialog, index }) => !document.querySelector(dialog) && navigation.currentEntry.index === index,
  { dialog: spec.dialog, index }, { timeout: 4000 }
);

export async function testFullOverlays(t, create, specs) {
  for (const width of [390, 1440]) for (const theme of ['night', 'garden']) for (const spec of specs) {
    await t.test([width, theme, spec.id].join(' '), async t => {
      const { page, frame, ctx } = await create(width, theme);
      t.after(() => ctx.close());
      for (const method of ['Escape', 'outside', 'Back']) {
        const index = await openOverlay(frame, spec);
        await focusIs(frame, spec.first);
        const openedIndex = await frame.evaluate(() => navigation.currentEntry.index);
        assert.equal(openedIndex, index + 1, '여는 동작은 방문 기록 한 칸을 남긴다');
        if (method === 'Escape') {
          for (const key of ['Tab', 'Shift+Tab']) for (let i = 0; i < 20; i++) {
            await page.keyboard.press(key);
            const inside = await frame.evaluate(selector =>
              document.querySelector(selector)?.contains(document.activeElement), spec.dialog);
            assert.equal(inside, true, key + ' ' + (i + 1) + '에서 초점이 덮개에 남는다');
          }
          await page.keyboard.press(method);
        } else if (method === 'outside') {
          const overlay = frame.locator(spec.dialog);
          const card = await overlay.locator('.viewer-card, .branch-card, .overview-card, .playback-card, .modal').count();
          const frameElement = await frame.frameElement();
          const box = card || spec.dialog === '.lt-lightbox' ? await overlay.boundingBox() : await frameElement.boundingBox();
          await frameElement.dispose();
          assert.ok(box, '덮개 또는 프레임의 위치');
          const fillsScreen = spec.id === 'playback' && width === 390 && await overlay.evaluate(el => {
            const card = el.querySelector('.playback-card').getBoundingClientRect();
            const backdrop = el.getBoundingClientRect();
            return ['x', 'y', 'width', 'height'].every(key => card[key] === backdrop[key]);
          });
          // 좁은 재생 창에는 바깥으로 드러난 픽셀이 없다. 같은 덮개의 click 위임을 검증한다.
          if (fillsScreen) await overlay.dispatchEvent('click');
          else await page.mouse.click(box.x + 3, box.y + 3);
        } else await frame.evaluate(() => history.back());
        await closed(frame, spec, index).catch(async error => {
          const state = await frame.evaluate(() => ({
            index: navigation.currentEntry.index, state: history.state, active: document.activeElement?.id
          }));
          throw Error(method + ' 닫기 ' + JSON.stringify(state), { cause: error });
        });
        await focusIs(frame, spec.opener);
      }
    });
    if (spec.delayReturn) await t.test([width, theme, spec.id, 'inert 해제 뒤 복귀'].join(' '), async t => {
      const { page, frame, ctx } = await create(width, theme);
      t.after(() => ctx.close());
      await openOverlay(frame, spec);
      await focusIs(frame, spec.first);
      await frame.locator(spec.opener).evaluate(el => { el.inert = true; });
      await page.keyboard.press('Escape');
      await frame.locator(spec.dialog).waitFor({ state: 'hidden', timeout: 4000 });
      await frame.evaluate(() => { document.body.tabIndex = -1; document.body.focus(); });
      await frame.locator(spec.opener).evaluate(el => { el.inert = false; });
      await focusIs(frame, spec.opener);
    });
  }
}
