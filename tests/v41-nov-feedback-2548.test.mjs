// #2548 11월 AI 고객 의견 남은 것 3건 — 재현 시험(항목마다 하나씩).
// 1) 해제한 꼬리표 제안이 다시 나옴: 지운 제안은 그 순간(작업 공간 문서 안)에 기억해 다시 제안하지 않는다.
// 2) 크게 보기 영어 섞임: 한국어 사전에 남은 영어(비트 라벨·SELECTED/NEXT)와 유튜브 재생기 언어(hl)를 고친다.
// 3) 공유 단추 찾기 어려움: 트리·책·보드·지도 도구 줄에 같은 자리·같은 이름 '공유', 휴대폰 ⋯ 안이면 맨 위.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tagLineChips, nextDismissedTagSuggestions, suggestForTree } from '../public/v41/tag-model.mjs';
import { suggestForMoments } from '../public/v41/tags.mjs';
import { boardLayoutOf, validateState, youtubeRangeEmbedUrl, createTree, addMoment } from '../public/v41/domain.mjs';
import { createTagSave } from '../public/v41/shell/tag-save.mjs';
import { embedUrl } from '../public/v41/book-usability.mjs';

const TITLE = '뉴진스 Super Shy 무대 직캠';
const KNOWN = ['가수:뉴진스', '노래:Super Shy'];

test('#2548-1 지운 제안 기억: 해제하면 그 순간에서 다시 제안하지 않고, 다른 순간에서는 제안해도 된다', () => {
  // 순간 A: 노래 제안을 붙였다가 해제했다 — 기억(nextDismissed…)에 남는다.
  const dismissed = nextDismissedTagSuggestions([], ['노래:Super Shy'], []);
  assert.deepEqual(dismissed, ['노래:Super Shy']);
  const a = tagLineChips({ keywords: [], title: TITLE, knownTags: KNOWN, dismissedTagSuggestions: dismissed });
  assert.ok(!a.proposals.some((p) => p.value === 'Super Shy'), '지운 노래 제안은 다시 나오지 않는다');
  assert.ok(a.proposals.some((p) => p.value === '뉴진스'), '다른 제안은 그대로 보인다');
  // 순간 B: 기억이 없으면 같은 제안이 나와도 된다(순간별 기억).
  const b = tagLineChips({ keywords: [], title: TITLE, knownTags: KNOWN });
  assert.ok(b.proposals.some((p) => p.value === 'Super Shy'), '다른 순간에는 제안해도 된다');
  // 다시 붙이면(수동 확정) 기억에서 빠진다.
  assert.deepEqual(nextDismissedTagSuggestions(dismissed, [], ['노래:Super Shy']), []);
  // 정리 화면 제안(suggestForTree)도 같은 기억을 본다.
  const tree = createTree({ subject: '시험', title: TITLE, note: '', emotion: '설렘', date: '2026-11-24', url: '' });
  tree.moments[0].dismissedTagSuggestions = dismissed;
  const rows = suggestForTree(tree);
  assert.ok(rows.every((r) => !r.proposals.some((p) => p.value === 'Super Shy')), '정리 제안에서도 지운 제안이 빠진다');
  // 지도 선반 제안(suggestForMoments)도 같은 기억을 본다.
  const shelf = suggestForMoments([
    { id: tree.moments[0].id, title: TITLE, keywords: [], dismissedTagSuggestions: dismissed },
    { id: 'other', title: '다른 순간', keywords: ['노래:Super Shy'] }
  ]);
  const shelfA = shelf.find((r) => r.momentId === tree.moments[0].id);
  assert.ok(!shelfA || !shelfA.suggestions.some((s) => s.includes('Super Shy')), '지도 선반 제안에서도 지운 제안이 빠진다');
});

test('#2548-1 기억은 작업 공간 문서 안에 남는다: 검증 왕복과 태그 저장 경로가 보존한다', () => {
  const tree = createTree({ subject: '시험', title: TITLE, note: '', emotion: '설렘', date: '2026-11-24', url: '' });
  const m = tree.moments[0];
  m.dismissedTagSuggestions = ['노래:Super Shy', '노래:Super Shy', '', 'x'.repeat(25), 42];
  assert.deepEqual(boardLayoutOf(m).dismissedTagSuggestions, ['노래:Super Shy'], '문서 규칙이 깨끗한 목록만 통과시킨다');
  const out = validateState({ version: 1, trees: [tree] }).trees[0].moments[0];
  assert.deepEqual(out.dismissedTagSuggestions, ['노래:Super Shy'], '작업 공간 문서 왕복 뒤에도 남는다(새 표 없음)');
  // 태그 저장: keywords가 같아도 지운 제안 목록이 바뀌면 저장하고, patch에 함께 싣는다.
  const patches = [];
  const save = createTagSave({
    getMember: () => ({ snapshot: () => ({ owned: true, writable: true }), apply: (action, payload) => patches.push({ action, payload }) }),
    getModel: () => ({ trees: [tree] }),
    notify: () => {},
    frames: () => []
  });
  const r = save.save({ treeId: tree.id, momentId: m.id, keywords: [], dismissedTagSuggestions: ['노래:Super Shy'] });
  assert.equal(r.ok, true);
  assert.equal(r.changed, true, '키워드가 같아도 기억 변화는 저장한다');
  assert.deepEqual(patches[0].payload.moments[0].dismissedTagSuggestions, ['노래:Super Shy']);
});

test('#2548-2 크게 보기 영어: 한국어 사전·비트 라벨에 영어가 남지 않고 재생기 언어가 화면 언어를 따른다', async () => {
  globalThis.window = globalThis;
  await import('../public/v41/i18n/core.js').catch(() => {});
  const ko = (await import('../public/v41/i18n/ko.mjs')).default;
  const en = (await import('../public/v41/i18n/en.mjs')).default;
  const koreanOnly = (v) => /^[\uAC00-\uD7A3 ]+$/.test(v);
  assert.equal(ko['board.selectedMoment'], '고른 순간');
  assert.equal(ko['board.nextMoment'], '다음 순간');
  assert.ok(koreanOnly(ko['board.selectedMoment']) && koreanOnly(ko['board.nextMoment']));
  for (const key of ['board.beatConnectionTravel', 'board.beatBranchCue', 'board.beatWholeBoardBloom', 'board.beatFinalCta']) {
    assert.ok(typeof ko[key] === 'string' && ko[key].length, `ko ${key}가 있다`);
    assert.ok(typeof en[key] === 'string' && en[key].length, `en ${key}가 있다`);
    assert.ok(koreanOnly(ko[key]), `ko ${key}는 영어 없이 한국어만: ${ko[key]}`);
    assert.notEqual(ko[key], en[key]);
  }
  const boardModel = readFileSync(new URL('../public/v41/views/board/board-model.js', import.meta.url), 'utf8');
  assert.doesNotMatch(boardModel, /WHOLE BOARD BLOOM|FINAL CTA|CONNECTION TRAVEL|BRANCH CUE/, '보드 비트 라벨에 하드코딩 영어가 남지 않는다');
  assert.match(boardModel, /board\.beatWholeBoardBloom/);
  const boardHtml = readFileSync(new URL('../public/v41/views/track58-pinboard.html', import.meta.url), 'utf8');
  assert.doesNotMatch(boardHtml, /WHOLE BOARD BLOOM|FINAL CTA/, '보드 마지막 카드 라벨에 하드코딩 영어가 남지 않는다');
  // 유튜브 재생기(크게 보기 안의 영상) 언어: 화면 언어를 hl로 넘긴다. 언어를 안 넘기면 옛 주소 그대로(기존 고정 기대 유지).
  assert.equal(embedUrl('dQw4w9WgXcQ', 83, 'ko'), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&start=83&hl=ko');
  assert.equal(embedUrl('dQw4w9WgXcQ', 83), 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?autoplay=1&rel=0&start=83');
  assert.equal(youtubeRangeEmbedUrl('abcdefghijk', 42, 68, 'en'), 'https://www.youtube.com/embed/abcdefghijk?start=42&end=68&rel=0&hl=en');
  assert.equal(youtubeRangeEmbedUrl('abcdefghijk', 42, 68), 'https://www.youtube.com/embed/abcdefghijk?start=42&end=68&rel=0');
});

// ── 3번: 실제 화면에서 도구 줄을 잰다(크롬이 없으면 건너뜀 — 기존 화면 시험과 같은 규칙) ──
import { existsSync } from 'node:fs';
let chromium = null, skipBrowser = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skipBrowser = 'Playwright Chromium이 없어 화면 검사를 건너뜀';
} catch { skipBrowser = 'playwright 패키지가 없어 화면 검사를 건너뜀'; }

test('#2548-3 공유 단추: 트리·책·보드·지도 도구 줄에 같은 자리·같은 이름으로 보이고 ⋯ 안이면 맨 위다', { skip: skipBrowser, timeout: 240000 }, async () => {
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  const make = () => {
    let t = createTree({ subject: '시험 트리', title: '첫 순간', date: '2026-11-24', emotion: '설렘', note: '기록', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
    t = addMoment(t, { subject: '시험 트리', title: '둘째 순간', date: '2026-11-25', emotion: '위로', note: '기록', url: '' }, t.moments[0].id);
    return t;
  };
  const workspace = { revision: 1, state: { version: 1, trees: [make()], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' };
  const browser = await chromium.launch({ headless: true });
  const results = {};
  try {
    for (const [label, width] of [['1440', 1440], ['390', 390]]) {
      for (const screen of ['tree', 'book', 'board', 'network']) {
        const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
        await ctx.addInitScript(() => { localStorage.setItem('lt41.theme', 'night'); localStorage.setItem('lt41.tips.firstTree', '1'); });
        await ctx.route('**/*', (route) => {
          const u = new URL(route.request().url());
          if (u.origin !== base) return route.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEVEI4AAAAb29rAAALQgeneric', 'base64') }).catch(() => route.abort());
          if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, json: workspace });
          if (u.pathname === '/api/account') return route.fulfill({ status: 200, json: { ok: true, email: 'audit@example.invalid', subject: workspace.subject } });
          if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, json: { ok: true, items: [] } });
          return route.continue();
        });
        const page = await ctx.newPage();
        await page.goto(base + '/v41/?account=1#my/' + screen, { waitUntil: 'load', timeout: 30000 });
        await page.waitForFunction((scr) => {
          const f = [...document.querySelectorAll('#view,#view-next')].find((x) => !x.hidden && x.getClientRects().length > 0);
          try { return !!f?.contentDocument?.querySelector('.lt-toolbar-tools'); } catch { return false; }
        }, screen, { timeout: 30000 });
        await page.waitForTimeout(600);
        const trackFile = { tree: 'track61-tree', book: 'track59-sketchbook', board: 'track58-pinboard', network: 'track56-network' }[screen];
        const frame = page.frames().find((f) => f.url().includes(trackFile));
        assert.ok(frame, `${screen} 프레임이 있다`);
        results[label + '-' + screen] = await frame.evaluate(() => {
          const d = document;
          const group = d.querySelector('.lt-toolbar-tools');
          const menu = d.querySelector('.lt-toolbar-menu');
          const shareSel = '.lt-share-direct, #book-share-direct';
          const inGroup = group ? group.querySelector(shareSel) : null;
          const inMenu = menu ? menu.querySelector(shareSel) : null;
          const vis = (el) => !!el && !el.hidden && el.getClientRects().length > 0;
          const choice = d.querySelector('.lt-toolbar-tree-choice');
          const firstTool = group ? [...group.children].find((el) => vis(el)) : null;
          return {
            groupText: inGroup ? inGroup.textContent.trim() : '',
            groupFirst: !!inGroup && group.firstElementChild === inGroup,
            groupVisible: vis(inGroup),
            menuText: inMenu ? inMenu.textContent.trim() : '',
            menuFirst: !!inMenu && menu.firstElementChild === inMenu,
            menuPresent: !!inMenu,
            // #2548-fix: 이름 알약과 첫 도구 사이 간격(px) — 겹치면 음수다.
            gap: choice && firstTool ? Math.round((firstTool.getBoundingClientRect().left - choice.getBoundingClientRect().right) * 10) / 10 : null
          };
        });
        await ctx.close();
      }
    }
  } finally {
    await browser.close().catch(() => {});
    await new Promise((r) => server.close(r));
  }
  for (const [key, r] of Object.entries(results)) {
    assert.ok(r.groupText === '공유' || r.menuText === '공유', `${key}: 같은 이름 '공유'가 도구 줄에 있다 ${JSON.stringify(r)}`);
    if (r.menuPresent) assert.ok(r.menuFirst, `${key}: ⋯ 메뉴 안이면 맨 위다 ${JSON.stringify(r)}`);
    else assert.ok(r.groupFirst && r.groupVisible, `${key}: 도구 줄 맨 앞이다 ${JSON.stringify(r)}`);
    // #2548-fix: 390에서는 이름 알약과 첫 도구 사이가 8px 이상 벌어져 겹치지 않는다.
    if (key.startsWith('390-')) assert.ok(r.gap === null || r.gap >= 8, `${key}: 이름 알약과 첫 도구 간격 ${r.gap}px`);
  }
  // #2548-fix: 트리 390에서는 공유가 보이든 ⋯ 메뉴 맨 위든 이름 알약과 겹치지 않는다(위 간격 검사가 맡는다).
});

test('#2548-fix 경로 다시 걷기: 조작 띠와 나가기, 불투명한 마지막 카드, 기존 제목 대비와 장미색 막대', { skip: skipBrowser, timeout: 180000 }, async () => {
  const { serve } = await import('./helpers/screen-audit.mjs');
  const server = await serve();
  const base = 'http://127.0.0.1:' + server.address().port;
  let t = createTree({ subject: '시험 트리', title: '첫 순간', date: '2026-11-24', emotion: '설렘', note: '기록', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' });
  t = addMoment(t, { subject: '시험 트리', title: '둘째 순간', date: '2026-11-25', emotion: '위로', note: '기록', url: '' }, t.moments[0].id);
  const workspace = { revision: 1, state: { version: 1, trees: [t], prefs: {} }, subject: '시험계정', writeSubjectBound: true, savedAt: '2026-11-20T00:00:00.000Z' };
  const thumbnail = readFileSync(new URL('../public/v41/example-media/ex01.webp', import.meta.url));
  const shots = process.env.LT_2548_CINEMA_SHOT_DIR;
  if (shots) mkdirSync(shots, { recursive: true });
  const browser = await chromium.launch({ headless: true });
  try {
    // 썸네일을 늦춘 경우(1400ms)도 같은 간격을 잰다 — 늦게 들어와도 이름표·사진 자리가 바뀌면 여기서 잡힌다.
    for (const [width, height, theme, delayMs] of [[1440, 900, 'night', 0], [1440, 900, 'garden', 0], [390, 844, 'night', 0], [390, 844, 'garden', 0], [390, 844, 'night', 1400], [1440, 900, 'garden', 1400]]) {
      const key = `${width}-${theme}${delayMs ? '-late' : ''}`;
      const ctx = await browser.newContext({ locale: 'ko-KR', viewport: { width, height }, reducedMotion: 'reduce' });
      await ctx.addInitScript((th) => { localStorage.setItem('lt41.theme', th); localStorage.setItem('lt41.tips.firstTree', '1'); }, theme);
      await ctx.route('**/*', async (route) => {
        const u = new URL(route.request().url());
        if (u.hostname.endsWith('.ytimg.com') || u.pathname.startsWith('/api/public/youtube-thumb/')) {
          if (delayMs) await new Promise((r) => setTimeout(r, delayMs));
          return route.fulfill({ status: 200, contentType: 'image/webp', body: thumbnail });
        }
        if (u.origin !== base) return route.abort();
        if (u.pathname === '/api/workspace') return route.fulfill({ status: 200, json: workspace });
        if (u.pathname === '/api/account') return route.fulfill({ status: 200, json: { ok: true, email: 'audit@example.invalid', subject: workspace.subject } });
        if (u.pathname === '/api/youtube/oembed') return route.fulfill({ status: 200, json: { ok: true, playable: true } });
        if (u.pathname.startsWith('/api/')) return route.fulfill({ status: 200, json: { ok: true, items: [] } });
        return route.continue();
      });
      const page = await ctx.newPage();
      await page.goto(base + '/v41/?account=1#my/board', { waitUntil: 'load', timeout: 30000 });
      await page.waitForFunction(() => {
        const f = [...document.querySelectorAll('#view,#view-next')].find((x) => !x.hidden && x.getClientRects().length > 0);
        try { return !!f?.contentDocument?.querySelector('.finalCard h2'); } catch { return false; }
      }, null, { timeout: 30000 });
      const frame = page.frames().find((f) => f.url().includes('track58-pinboard'));
      assert.ok(frame, `${key} 보드 프레임이 있다`);
      await frame.waitForFunction(() => [...document.querySelectorAll('#cardLayer .lt-media img')].some(img => img.naturalWidth > 0));
      await frame.locator('#cardLayer [data-lt-play]').first().waitFor();
      // 보통 보기에서도 '첫 순간' 이름표 글자가 영상 칸과 겹치지 않는다(이름표 아래쪽 − 영상 칸 위쪽이 0 이상).
      const normalGap = await frame.evaluate(() => {
        const card = document.querySelector('.card.first');
        const tag = card?.querySelector('.firstTag');
        const img = card?.querySelector('.media img, .lt-media img');
        if (!card || !tag || !img) return null;
        const range = document.createRange();
        range.selectNodeContents(tag);
        const tr = range.getClientRects()[0];
        return tr ? Math.round((img.getBoundingClientRect().top - tr.bottom) * 10) / 10 : null;
      });
      assert.ok(normalGap === null || normalGap >= 0, `${key}: 보통 보기 이름표가 영상 칸과 겹치지 않는다 ${normalGap}px`);
      await frame.locator('#cinemaBtn').click();
      const strip = frame.locator('#cinemaControls');
      await strip.waitFor();
      // 자동 넘김을 멈춘 뒤 첫 카드 자리를 잰다 — 다음 카드로 넘어가는 순간에 재면 이름표·사진 기하가 무너진다.
      await frame.locator('#cinPlay').click();
      await frame.locator('#world').evaluate(world => Promise.allSettled(world.getAnimations().map(animation => animation.finished)));
      // 카드 노드가 통째로 교체되는 순간(확장 렌더 등)에는 아까 잡은 요소가 문서에서 떨어져 높이가 0으로 읽힌다.
      // 그래서 기다림과 재기를 페이지 안 한 덩어리로 합친다: 매번 살아 있는 초점 카드를 다시 찾아 단언할 기하가 잡힐 때까지 기다리고, 같은 자리에서 잰다.
      const measureScene = () => {
        const card = document.querySelector('.card.cinemaFocus');
        const tag = card?.querySelector('.firstTag');
        const image = card?.querySelector('.lt-media img');
        if (!card || !tag || !image || image.naturalWidth <= 0) return null;
        const rect = el => el.getBoundingClientRect().toJSON();
        const caption = rect(document.querySelector('#cinemaCaption'));
        const frame = rect(document.querySelector('#viewport'));
        const text = document.createRange();
        text.selectNodeContents(tag);
        const tagText = rect(text);
        const imageBox = rect(image);
        const preview = rect(image.closest('.lt-yt-preview'));
        const body = rect(image.closest('.lt-media-body'));
        const photo = { top: Math.max(imageBox.top, preview.top, body.top), bottom: Math.min(imageBox.bottom, preview.bottom, body.bottom) };
        const clippedCards = [...document.querySelectorAll('#cardLayer .card')].filter(el => {
          const r = rect(el);
          return getComputedStyle(el).visibility === 'visible' && r.right > frame.left && r.left < frame.right &&
            r.bottom > frame.top && r.top < frame.bottom &&
            (r.left < frame.left - 1 || r.top < frame.top - 1 || r.right > frame.right + 1 || r.bottom > frame.bottom + 1);
        }).map(el => ({ title: el.querySelector('.cardTitle')?.textContent, box: rect(el) }));
        return {
          clippedCards, captionGap: caption.top - rect(card).bottom,
          dimFills: [...document.querySelectorAll('.card.cinemaDim')].map(el => {
            const style = getComputedStyle(el);
            return [style.backgroundColor, style.backgroundImage];
          }),
          stripGap: rect(document.querySelector('#cinemaControls')).top - caption.bottom,
          tagGap: photo.top - tagText.bottom,
          tagVisible: getComputedStyle(tag).visibility === 'visible' && tagText.height > 0 &&
            tagText.top >= rect(tag).top && tagText.bottom <= rect(tag).bottom && tagText.top >= rect(card).top,
          photoGap: rect(card.querySelector('.cardTitle')).top - photo.bottom,
          // 실패 순간의 진단(단언은 위 값들만 쓴다): 어느 상자 높이가 0인지 본다.
          photoH: photo.bottom - photo.top, imgH: imageBox.height, prevH: preview.height, bodyH: body.height,
          imgNat: image.naturalWidth, title: card.querySelector('.cardTitle')?.textContent, cardH: rect(card).height
        };
      };
      await frame.waitForFunction((src) => {
        const s = eval(src)();
        return !!s && s.tagVisible && s.tagGap >= 0 && s.photoGap >= 0 && s.photoGap <= 24 && s.photoH > 0;
      }, measureScene.toString());
      const scene = await frame.evaluate(measureScene);
      if (shots) console.log(key, 'scene', JSON.stringify(scene));
      if (width === 390) assert.deepEqual(scene.clippedCards, [], `${key}: 가장자리에서 잘린 카드가 없다`);
      assert.ok(scene.dimFills.length > 0 && scene.dimFills.every(([color, image]) => color === 'rgba(0, 0, 0, 0)' && image === 'none'), `${key}: 뒤 카드가 회색 면으로 보이지 않는다`);
      assert.ok(scene.captionGap >= 8 && scene.stripGap >= 8, `${key}: 자막이 카드·띠와 겹치지 않는다 ${JSON.stringify(scene)}`);
      assert.ok(scene.tagVisible && scene.tagGap >= 0, `${key}: 이름표 글자가 사진과 겹치거나 잘리지 않는다 ${JSON.stringify(scene)}`);
      assert.ok(scene.photoGap >= 0 && scene.photoGap <= 24, `${key}: 사진과 제목 간격 ${scene.photoGap}px`);
      const layout = await strip.evaluate((bar) => {
        const box = el => {
          const { x, y, width, height, right, bottom } = el.getBoundingClientRect();
          return { x, y, width, height, right, bottom };
        };
        const buttons = [...bar.querySelectorAll('button')].map((button) => {
          const range = document.createRange();
          range.selectNodeContents(button);
          return { id: button.id, ...box(button), label: box(range), font: getComputedStyle(button).fontSize };
        });
        const style = getComputedStyle(bar);
        const play = [...document.querySelectorAll('#cardLayer [data-lt-play]')];
        return {
          bar: box(bar), buttons, progress: box(bar.querySelector('#cinProgress')), beat: box(bar.querySelector('#beatLabel')),
          padding: [style.paddingBlockStart, style.paddingInlineStart], gap: [style.rowGap, style.columnGap],
          alpha: Number(style.backgroundColor.match(/[\d.]+/g)?.[3] ?? 1),
          playCount: play.length, playHidden: play.every(el => getComputedStyle(el).visibility === 'hidden'),
          pickerHidden: getComputedStyle(document.querySelector('.lt-moment-picker')).visibility === 'hidden'
        };
      });
      const { bar, buttons, progress, beat } = layout;
      const exit = buttons.find(b => b.id === 'cinExit');
      const enter = buttons.find(b => b.id === 'enterBeat');
      assert.equal(buttons.length, 6);
      assert.equal(layout.alpha, 1);
      assert.ok(layout.playCount > 0 && layout.playHidden, `${key}: 재생 중에 뒤쪽 재생 단추가 가려진다`);
      for (const button of buttons) {
        assert.ok(button.width >= 44 && button.height === 44 && button.font === '12px', `${key}: ${JSON.stringify(button)}`);
        assert.ok(button.x >= bar.x && button.right <= bar.right && button.y >= bar.y && button.bottom <= bar.bottom, `${key}: ${button.id}가 띠 안에 든다`);
        assert.ok(button.label.x >= button.x && button.label.right <= button.right && button.label.y >= button.y && button.label.bottom <= button.bottom, `${key}: ${button.id} 글자가 잘리지 않는다`);
      }
      if (width === 1440) {
        assert.equal(new Set(buttons.map(b => b.y)).size, 1, `${key}: 모든 조작 단추가 한 줄이다`);
        assert.ok(progress.width > 0 && progress.x > buttons[3].right && beat.x > progress.right && enter.x > beat.right && exit.x > enter.right, `${key}: 막대가 단추 사이 남은 폭을 채운다`);
      } else {
        assert.ok(layout.pickerHidden, `${key}: 길 재생 제목 뒤의 순간 고르기를 가린다`);
        assert.equal(exit.y, enter.y, `${key}: 나가기는 보드로 들어가기와 같은 줄이다`);
        assert.ok(beat.right < enter.x && enter.right < exit.x && progress.bottom < exit.y, `${key}: 이름·들어가기·나가기가 겹치지 않는다`);
      }
      if (shots) await page.screenshot({ path: join(shots, `cinema-${key}.png`), animations: 'disabled' });
      await frame.locator('#cinProgress').press('End');
      await frame.locator('#finalCTA').waitFor();
      const final = await frame.evaluate(() => {
        const h2 = document.querySelector('.finalCard h2');
        const card = document.querySelector('.finalCard');
        const titleEl = document.querySelector('#cinemaTitle');
        const prog = document.querySelector('#cinProgress');
        const parse = (s) => s.match(/[\d.]+/g).map(Number);
        const lum = ([r, g, b]) => { const f = c => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const fg = parse(getComputedStyle(h2).color);
        const bg = parse(getComputedStyle(card).backgroundColor);
        const alpha = bg[3] ?? 1;
        const comp = (base) => bg.slice(0, 3).map((c, i) => c * alpha + base[i] * (1 - alpha));
        const ratio = (base) => { const l1 = lum(fg), l2 = lum(comp(base)); return Math.round(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)) * 100) / 100; };
        return {
          alpha,
          contrast: Math.min(ratio([255, 255, 255]), ratio([0, 0, 0])),
          titleHidden: getComputedStyle(titleEl).visibility === 'hidden' || getComputedStyle(titleEl).opacity === '0',
          accent: prog ? getComputedStyle(prog).accentColor : '',
          cardBottom: card.getBoundingClientRect().bottom,
          playHidden: [...document.querySelectorAll('#cardLayer [data-lt-play]')].every(el => getComputedStyle(el).visibility === 'hidden')
        };
      });
      assert.equal(final.alpha, 1, `${key}: 마지막 카드가 비치지 않는다`);
      assert.ok(final.contrast >= 4.5, `${key}: 마지막 카드 제목 대비 ${final.contrast}:1`);
      assert.ok(final.titleHidden && final.playHidden, `${key}: 뒤 제목과 재생 단추가 가려진다 ${JSON.stringify(final)}`);
      assert.equal(final.accent, 'rgb(255, 95, 143)', `${key}: 진행 막대가 러브트리 장미색이다`);
      assert.ok(final.cardBottom < bar.y, `${key}: 끝 카드와 조작 띠가 겹치지 않는다`);
      if (shots) {
        await page.screenshot({ path: join(shots, `final-${key}.png`), animations: 'disabled' });
        const frameBounds = await (await frame.frameElement()).boundingBox();
        console.log(key, JSON.stringify({ frameY: frameBounds.y, ...layout, final }));
      }
      await frame.getByRole('button', { name: '나가기', exact: true }).click();
      await strip.waitFor({ state: 'hidden' });
      await frame.locator('#cardLayer [data-lt-play]').first().waitFor();
      await ctx.close();
    }
  } finally {
    await browser.close().catch(() => {});
    await new Promise((r) => server.close(r));
  }
});
