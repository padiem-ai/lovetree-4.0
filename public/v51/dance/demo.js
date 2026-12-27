// 대문의 시연(지금 체험하기의 따라 하기). 대문 안의 작은 창에서 진짜 무대가 예시 춤으로 저절로 돈다. 녹화한 영상이 아니다.
//   이 파일은 그 창 안(/v51/dance/?tour=1)에서만 받는다(boot.js). 고른 것은 이 기기에 남지 않는다.
import { VW } from './words.js';

const tell = (o) => parent.postMessage(o, location.origin), wait = (ms) => new Promise((r) => setTimeout(r, ms));
// 이 창이 적는 것은 기기에 남기지 않는다. 읽는 것은 막지 않는다
const mem = new Map([['lt72.dance.friend4', '"wave"'], ['lt72.dance.room', '"slate"'], ['lt72.dance.mix', 'true'], ...['beat', 'beatA', 'beatC', 'beatT'].map((k) => ['lt72.dance.' + k, '0'])]), read = Storage.prototype.getItem;
Storage.prototype.setItem = function (k, v) { mem.set(k, String(v)); };
Storage.prototype.getItem = function (k) { return mem.has(k) ? mem.get(k) : read.call(this, k); };
Storage.prototype.removeItem = function (k) { mem.set(k, null); };
document.body.classList.add('demo');

// [때(초), 아래 글, 사람 수, 캐릭터, 무대]
const ROW = innerWidth <= 760 ? 3 : 5, STEPS = [[1.6, 0, ROW], [4.7, 1, ROW, 'heart'], [6.6, 1, ROW, 'glow'], [8.8, 1, ROW, 'sunset'], [11.1, 2, ROW, 'sunset', 'tv'], [13.2, 2, ROW, 'wave', 'ballet'], [15.2, 2, ROW, 'heart', 'arena']];
const bar = document.createElement('p'), caps = ['demoCrew', 'demoKind', 'demoRoom'].map((k) => Object.assign(document.createElement('b'), { textContent: VW(k) }));
bar.id = 'demoBar'; bar.append(...caps); document.body.append(bar);

let held = false, go = () => {};
const gone = new Promise((r) => { go = r; });
addEventListener('message', (e) => {
  if (e.origin !== location.origin || e.source !== parent || !e.data?.tour) return;
  if (e.data.tour === 'go') go();
  if (e.data.tour === 'hold') { held = !!e.data.on; if (window.dance && window.dance.playing === held) document.getElementById('play').click(); }
});
addEventListener('pointerdown', () => tell({ tour: 'touch' }), true);

// 미리 불러 둔 동안에는 파일만 받아 두고, 차례가 오면 그린다
export async function ready(files) {
  if (!new URLSearchParams(location.search).has('wait')) return;
  for (const href of files) document.head.append(Object.assign(document.createElement('link'), { rel: 'preload', as: 'script', href }));
  await gone;
}
// 그릴 수 없으면 까만 자리를 두지 않고 다음 장면으로
export const skip = () => tell({ tour: 'skip' });
export async function run() {
  while (!window.dance?.M) await wait(80);
  for (let t = 0, i = 0, was = performance.now(); i < STEPS.length; await wait(50)) {
    const now = performance.now(); if (!held) t += (now - was) / 1000; was = now;
    if (held || t < STEPS[i][0]) continue;
    const [, at, n, kind, room] = STEPS[i++];
    caps.forEach((c, k) => c.classList.toggle('on', k === at)); window.dance.dress(n, kind, room);
  }
}
