// #3376 거친 말·전화번호·광고 거르기(12판 manners9): 걸리면 까닭을 돌려주고, 평범한 글은 통과하며, 규칙을 못 불러와도 통과한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { REQUIRE, startV5Server, SITE, device, launchV5BrowserWithYouTubeFake } from './helpers/v5-server-2840.mjs';

let chromium, skip = false;
try { ({ chromium } = await import('playwright')); if (!existsSync(chromium.executablePath())) skip = 'Chromium 없음'; } catch { skip = 'playwright 없음'; }
const opts = { skip: REQUIRE ? false : skip, timeout: 120000 };

test('#3376 거친 말 거르기: 걸리는 말은 까닭을 주고, 평범한 글은 통과하며, 규칙을 못 불러와도 통과한다', opts, async (t) => {
  const server = await startV5Server({ root: SITE }), browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  const dev = await device(browser, server.origin, { width: 1366 }), { p } = dev;
  await dev.go('/v51/');
  const why = (text) => p.evaluate(async (text) => { const m = await import('/v51/manners9.js'); return m.why(text); }, text);
  // 거친 말 · 전화번호 · 광고
  assert.notEqual(await why('시발 진짜 웃기다'), '', '거친 말');
  assert.notEqual(await why('010-1234-5678 로 연락 줘'), '', '전화번호');
  assert.notEqual(await why('여기 광고 문의 www.example.com 들어와'), '', '광고');
  // 평범한 글 열 개
  const plain = ['봄날', '2026년 12월 31일 무대', '오후 8시 30분 시작', '조회수 1234만 회', '에이티즈 여상', '블랙핑크 로제', '시발점이 되는 노래', '전화번호부에 없는 이름', '최고의 무대였어', '내일 또 볼게요'];
  for (const s of plain) assert.equal(await why(s), '', '평범한 글: ' + s);
  // 규칙을 못 불러와도 통과한다
  await p.route('**/v51/manners.json', (r) => r.abort());
  await p.evaluate(async () => { const m = await import('/v51/manners9.js?' + Date.now()); window.__gate = await m.gate('comment', { text: '시발 진짜' }); });
  assert.equal(await p.evaluate(() => window.__gate), true, '규칙을 못 불러오면 거르지 않는다');
  assert.deepEqual(dev.errors, []);
  await dev.ctx.close();
});
