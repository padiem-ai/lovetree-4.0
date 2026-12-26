// 휴대폰 트리 화면 시험이 함께 쓰는 도움 함수(tests/v5-server-browser-2840-shape-phone · treewide)
import { VIDEO } from './v5-server-2840.mjs';
export const LEAF_MOMENTS = (n, k = 'leaf') => Array.from({ length: n }, (_, i) => ({
  momentKey: k + '-moment-' + String(i + 1).padStart(5, '0'), id: VIDEO, start: 1 + i, hit: 2 + i, end: 40 + i, whole: false, out: false,
  note: '순간 ' + (i + 1), memo: i % 2 ? '' : '메모 ' + (i + 1), shape: '하트', vertical: i === 2, videoTitle: '영상 ' + (i + 1)
}));
export const leafSave = (p, name, ms) => p.evaluate(async ([name, ms]) => (await account.save({ name, skin: 'mind', moments: ms })).key, [name, ms]);
export const leafIn = (p, s) => p.locator('#treeShape').locator(s);
export const leafUntil = (p, fn, arg) => p.waitForFunction(fn, arg, { timeout: 8000 });
// 작은 판의 모양을 바꾸고 판을 화면 가운데로 굴린다
export const phoneShape = async (p, id) => {
  await p.evaluate((id) => { document.getElementById('seeShape').click(); [...document.querySelectorAll('#shapeMenu button')].find((b) => b.textContent === SHAPES[id].name).click(); }, id);
  await p.waitForFunction((id) => document.getElementById('treeShape').dataset.shape === id, id);
  await p.evaluate(() => document.getElementById('treeShape').scrollIntoView({ block: 'center', behavior: 'instant' }));
  await p.waitForTimeout(900);
};
