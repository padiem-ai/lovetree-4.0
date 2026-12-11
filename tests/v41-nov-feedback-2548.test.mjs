// #2548 11월 AI 고객 의견 남은 것 3건 — 재현 시험(항목마다 하나씩).
// 1) 해제한 꼬리표 제안이 다시 나옴: 지운 제안은 그 순간(작업 공간 문서 안)에 기억해 다시 제안하지 않는다.
// 2) 크게 보기 영어 섞임: 한국어 사전에 남은 영어(비트 라벨·SELECTED/NEXT)와 유튜브 재생기 언어(hl)를 고친다.
// 3) 공유 단추 찾기 어려움: 트리·책·보드·지도 도구 줄에 같은 자리·같은 이름 '공유', 휴대폰 ⋯ 안이면 맨 위.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
        const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: 'reduce' });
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
          return {
            groupText: inGroup ? inGroup.textContent.trim() : '',
            groupFirst: !!inGroup && group.firstElementChild === inGroup,
            groupVisible: vis(inGroup),
            menuText: inMenu ? inMenu.textContent.trim() : '',
            menuFirst: !!inMenu && menu.firstElementChild === inMenu,
            menuPresent: !!inMenu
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
  }
});
