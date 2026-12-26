// #3213 순간 화면 시험이 함께 쓰는 자료: tester_b 의 공개 트리(속마음을 보이게 켬 · 댓글 있음)와 tester_a 의 나만 보는 트리.
import { startV5Server, SITE, device, launchV5BrowserWithYouTubeFake } from './v5-server-2840.mjs';
const mo = (n, o = {}) => ({ momentKey: 'reel11-' + String(n).padStart(8, '0'), id: 'vid' + String(n).padStart(8, '0'), start: 10, hit: 14, end: 40, whole: false, out: false, note: '', memo: '', shape: '', vertical: false, videoTitle: '여름밤 무대 직캠 ' + n, ...o });
export const THEIRS = [mo(1, { vertical: true, memo: '여기서 심장이 멈췄다\n마이크 잡는 손까지 예뻐' }), mo(2, { memo: '이 표정 하나로 하루를 버틴다', note: '가로 순간의 한마디' }), mo(3, { vertical: true }), mo(4)];
export const MINE = [mo(11, { vertical: true, memo: '내가 처음 울었던 순간\n다시 봐도 그대로다' }), mo(12, { memo: '손끝까지 다 보여서 좋다' }), mo(13, { vertical: true }), mo(14)];
export const SAID = ['0:12 여기 표정 진짜 최고', '이 장면 보려고 하루를 견뎠다', '0:20 손짓 하나까지 다 보여'];
export async function reelWorld(t, chromium, { memoOpen = true, looks = null, width = 1366, said = SAID, server: opts = {} } = {}) {
  const server = await startV5Server({ root: SITE, realFeed: true, characters: { 'subject-b': 'luna' }, ...opts });
  const browser = await launchV5BrowserWithYouTubeFake(() => chromium.launch({ headless: true }));
  t.after(async () => { await browser.close(); await server.close(); });
  const save = (dev, name, list) => dev.p.evaluate(async ({ name, list }) => { const { key } = await account.save({ name, skin: 'mind', moments: list.map((m) => ({ ...m })) }); await Store.load(); return key; }, { name, list });
  const b = await device(browser, server.origin, { as: 'subject-b' }), theirs = await save(b, '여름밤 직캠', THEIRS);
  await b.p.evaluate(async ({ key, memoOpen, looks }) => { if (memoOpen) await account.saveTreeExtrasStrict(key, { memoOpen: true }); if (looks) await account.looks(key, looks); }, { key: theirs, memoOpen, looks });
  const share = 'shareR' + 'R'.repeat(20); await server.publish({ subjectId: 'subject-b', treeId: theirs, shareId: share });
  await b.p.evaluate(async ({ share, key, said }) => { for (const text of said) await account.comment(share, key, text); }, { share, key: THEIRS[0].momentKey, said });
  await b.ctx.close();
  const a = await device(browser, server.origin, { width }), mine = await save(a, '나의 여름', MINE);
  return { server, browser, a, share, theirs, mine, device: (o) => device(browser, server.origin, { width, ...o }) };
}
// 고른 순간부터 연다: range 는 LT.go 로 넘기는 것과 같다
export async function openReel(dev, path = '/v51/reel', key = null) {
  await dev.go(path); await dev.p.waitForFunction(() => typeof Reel === 'object' && !!Reel.now, null, { timeout: 20000 });
  if (key) await toMoment(dev.p, key);
}
export async function toMoment(p, key) {
  for (let i = 0; i < 14; i++) {
    const d = await p.evaluate((k) => Reel.list.findIndex((x) => x.m.momentKey === k) - (Reel.now ? Reel.list.indexOf(Reel.now) : Reel.list.length), key); if (!d) return;
    const was = await p.evaluate(() => Reel.now?.m.momentKey);
    await p.evaluate((d) => document.getElementById(d > 0 ? 'rlDown' : 'rlUp').click(), d); await p.waitForFunction((was) => Reel.now?.m.momentKey !== was, was, { timeout: 4000 }).catch(() => {}); await p.waitForTimeout(450);
  }
  throw new Error('순간을 찾지 못함 ' + key);
}
