// #3063 5.1 리모네 시험(limo · limo-guide)이 함께 쓰는 준비: 브라우저와 서버 켜기, 순간 심기, 화면 열기, 자리 재기.
import { existsSync } from 'node:fs';
import { startV5Server, SITE, VIDEO, launchV5BrowserWithYouTubeFake } from './v5-server-2840.mjs';

let chromium, skip = false;
try {
  ({ chromium } = await import('playwright'));
  if (!existsSync(chromium.executablePath())) skip = 'Playwright Chromium이 없어 #2840 화면 시험을 건너뜀';
} catch { skip = 'playwright 패키지가 없어 #2840 화면 시험을 건너뜀'; }
export const launchBrowser = () => launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
export { skip };

export const share = (c) => 'share' + c.repeat(20);
const open = (id, c, who, note, extra = {}) => ({ id, videoId: VIDEO, shareId: share(c), treeTitle: extra.tree || who + ' 트리', title: extra.title || '영상', note, startSeconds: extra.at || 4, endSeconds: (extra.at || 4) + 8, owner: { handle: who } });
const FEED = [open('b-1', 'B', 'tester_b', '파도 소리 하나'), open('b-2', 'B', 'tester_b', '파도 소리 둘', { at: 20 }), open('c-1', 'C', 'tester_c', '파도 소리 셋', { at: 40 }), open('d-1', 'D', 'tester_d', '파도 소리 넷', { at: 60 }), open('a-1', 'A', '', '파도 소리 내 공개', { at: 80 })];
export const HANDLES = { 'subject-a': 'tester_a', 'subject-b': 'tester_b', 'subject-c': 'tester_c', 'subject-d': 'tester_d' };
export const start = (more = {}) => startV5Server({ root: SITE, handles: { ...HANDLES }, moments: FEED, people: null, ...more });
export const mine = (p, name, notes, base = 100) => p.evaluate(async ({ name, notes, base, VIDEO }) => { const stamp = crypto.randomUUID().slice(0, 8); return (await account.save({ name, skin: 'mind', moments: notes.map(([note, memo = '', out = false], i) => ({ momentKey: 'limo-' + stamp + '-' + i, id: VIDEO, start: base + i * 20, hit: base + 1 + i * 20, end: base + 8 + i * 20, whole: false, out, note, memo, shape: '하트', vertical: false, videoTitle: '영상 ' + i })) })).key; }, { name, notes, base, VIDEO });
export const up = async (dev, path) => { await dev.go(path); await dev.p.waitForFunction(() => document.documentElement.classList.contains('up') && !!globalThis.Limo51 && (!location.pathname.endsWith('/tree') || !!TreePage.tree), null, { timeout: 20000 }); };
export const ballUp = (p) => p.locator('#limoBall:not([hidden])').waitFor({ timeout: 6000 });
export const box = (p, s) => p.locator(s).evaluate((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom }; });
