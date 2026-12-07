// #2270 카드 아래 한 줄 '이 트리의 이야기' — 표지 순간의 한마디(summary)를 한 줄로 보인다.
// LT_CARD_STORY_2270_REQUIRE=1일 때 브라우저 실측을 실행한다(건너뜀=실패 — CI 화면 잡 규칙과 같다).
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {createTree, addMoment} from '../src/domain.js';
import {closeAll} from './helpers/close-all.mjs';
import {startVisitWorld} from './helpers/visit-world-1929.mjs';

const REQUIRE = process.env.LT_CARD_STORY_2270_REQUIRE === '1';
const {chromium} = await import('playwright').catch(() => ({}));
const available = !!chromium && existsSync(chromium.executablePath());
const stamp = '2026-11-20T00:00:00.000Z';
const LONG_NOTE = '공연장 불빛이 천천히 켜졌어요 그리고 첫 소절이 멀리서 들려오기 시작했어요 그날의 공기까지 그대로 남겨 두고 싶어요 정말';
const input = i => ({
  subject: '한 팬의 무대 기록', title: '무대 순간 ' + (i + 1), date: '2026-11-20',
  note: i === 0 ? LONG_NOTE : '짧은 메모 ' + i, emotion: ['설렘', '기쁨', '감동'][i % 3],
  url: 'https://youtu.be/' + String(3000 + i).padStart(11, '0')
});
let baseTree = createTree(input(0), stamp);
for (let i = 1; i < 6; i++) baseTree = addMoment(baseTree, input(i), baseTree.moments.at(-1).id, stamp);
const visitTree = {...baseTree, title: '에스파 산타 무대', coverMode: 'moment', coverMomentId: baseTree.moments[0].id};

function poster(url) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" width="480" height="270"><rect width="480" height="270" fill="#31234f"/><circle cx="240" cy="120" r="40" fill="#ffc9a1"/></svg>';
}

function contrastOf(fg, bg) {
  const lum = rgb => rgb.slice(0, 3).map(v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
  const a = lum(fg), b = lum(bg);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

test('#2270 카드 아래 한 줄 이야기가 한 줄 말줄임과 대비 4.5 이상으로 보인다', {
  skip: !REQUIRE && !available,
  timeout: 180000
}, async () => {
  assert.ok(available, '이 화면 시험에는 Chromium이 필요하다');
  const world = await startVisitWorld({ownerShelf: [{tree: visitTree, visibility: 'public'}]});
  let browser;
  try {
    browser = await chromium.launch({headless: true});
    for (const [width, height] of [[390, 844], [1440, 900]]) for (const theme of ['night', 'garden']) {
      const ctx = await browser.newContext({viewport: {width, height}, reducedMotion: 'reduce'});
      try {
        await ctx.route('**/*', route => {
          const url = new URL(route.request().url());
          if (url.hostname === 'i.ytimg.com') return route.fulfill({contentType: 'image/svg+xml', body: poster(url)});
          return url.origin === world.origin ? route.continue() : route.abort();
        });
        await ctx.addInitScript(t => localStorage.setItem('lt41.theme', t), theme);
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(world.origin + '/v41/#explore');
        const story = page.locator('.community-card-story').first();
        await story.waitFor({timeout: 15000});
        const info = await story.evaluate(el => {
          const r = el.getBoundingClientRect();
          const cs = getComputedStyle(el);
          const rgba = s => { const a = s.match(/[\d.]+/g)?.map(Number) || []; return [a[0] || 0, a[1] || 0, a[2] || 0, a[3] ?? 1]; };
          const blend = (a, b) => [...a.slice(0, 3).map((v, i) => v * a[3] + b[i] * (1 - a[3])), 1];
          let bg = [4, 4, 7, 1];
          const chain = [];
          for (let p = el; p; p = p.parentElement) chain.unshift(p);
          for (const p of chain) bg = blend(rgba(getComputedStyle(p).backgroundColor), bg);
          return {w: Math.round(r.width), h: Math.round(r.height), scrollW: el.scrollWidth, clientW: el.clientWidth, scrollH: el.scrollHeight, clientH: el.clientHeight, fontSize: cs.fontSize, overflow: cs.overflow, textOverflow: cs.textOverflow, whiteSpace: cs.whiteSpace, color: cs.color, bg: bg.slice(0, 3).map(Math.round), text: el.textContent};
        });
        assert.ok(info.text.includes('공연장 불빛'), width + 'px ' + theme + ': 이야기에 표지 순간의 한마디가 보여야 한다 ' + JSON.stringify(info));
        assert.ok(info.scrollW > info.clientW, width + 'px ' + theme + ': 긴 글은 칸보다 넓어야 한다(말줄임 대상) ' + JSON.stringify(info));
        assert.equal(info.textOverflow, 'ellipsis', width + 'px ' + theme + ': 말줄임이 걸려야 한다');
        assert.equal(info.whiteSpace, 'nowrap', width + 'px ' + theme + ': 한 줄이어야 한다');
        assert.ok(info.scrollH <= info.clientH + 1, width + 'px ' + theme + ': 한 줄 높이를 지켜야 한다 ' + JSON.stringify(info));
        assert.ok(parseFloat(info.fontSize) >= 12, width + 'px ' + theme + ': 글자 크기 12px 이상 ' + info.fontSize);
        const fg = info.color.match(/[\d.]+/g).map(Number);
        assert.ok(contrastOf(fg, info.bg) >= 4.5, width + 'px ' + theme + ': 대비 4.5 이상 ' + JSON.stringify(info));
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    }
  } finally { await closeAll(() => browser?.close(), () => world.close()); }
});
