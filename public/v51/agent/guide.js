// 마당의 안내는 공통 따라 하기 단원을 쓴다. 실제 찾아 오기와 나무로 건너가기는 직접 누를 때만 한다.
import { flag, get, vis } from '../learn/reach.js';

const yard = () => /^\/v51\/agent\/(?:index\.html)?$/.test(location.pathname);
let held = null;
const visible = () => !!globalThis.Learn51?.on && Learn51.id === 'crew';
export const guiding = () => visible() || held !== null;
const pause = () => document.querySelector('#learn .lnGo[aria-label="잠깐 멈추기"]')?.click();
const next = () => document.querySelector('#learn .lnBar button[aria-label="다음"]')?.click();
let prepared;
const prepare = () => (prepared ??= import('../learn/lessons.js').then(({ LESSONS }) => {
  const crew = LESSONS.crew, steps = crew.steps;
  crew.steps = () => steps().map((s, i) => {
    if (i === 0 && yard()) return { ...s, go: location.pathname + location.search };
    // 다른 문서의 같은 이름 단추는 짚지 않는다(특히 나무에서 앞 걸음으로 갈 때).
    if (yard() ? i >= 7 : i < 7) return { ...s, q: () => null, tap: false, act: undefined, type: undefined };
    // 손가락은 짚기만 한다. 다음이나 자동 보기도 실제 요청을 하지 않는다.
    if (s.tap) return { ...s, q: i === 6 ? '#done .big' : s.q, tap: false, act: undefined, pre: pause };
    // 나무 전체를 짚으면 화면을 다 덮는다. 실제 눌러 볼 영상 조각을 짚는다.
    if (i === 5) return { ...s, q: () => vis('#act .vd:not(.off)') };
    return s;
  });
}).catch(e => { prepared = null; throw e; }));
// 공통 첫 안내(greet.js)와 이어 보기(cover.js)가 먼저 열릴 때만 미리 준비한다. 평소는 단추를 누를 때 받는다.
const seen = get('auto', []);
let quiet = navigator.webdriver; try { quiet ||= localStorage.getItem('lt72.how.all') === '1'; } catch { /* 저장이 막힌 브라우저 */ }
if (flag('learnOn') || new URLSearchParams(location.search).has('learn') ||
    !quiet && !(Array.isArray(seen) && seen.includes('crew')) && !/[?&](tour|try|cut|learn|blind|v|who|q|mem|door|dance|d|from)=/.test(location.search)) await prepare().catch(() => {});
export async function openGuide() {
  held = null;
  await prepare();
  const { start } = await import('../learn/learn.js');
  start('crew');
}
// 직접 눌러 시켰을 때만 다음 걸음으로 간다.
document.addEventListener('submit', e => {
  if (yard() && visible() && Learn51.at === 4 && e.isTrusted && e.target.id === 'f' && document.getElementById('i')?.value.trim()) {
    queueMicrotask(() => { if (visible() && Learn51.at === 4) next(); });
  }
}, true);
document.addEventListener('click', e => {
  if (!guiding()) return;
  const b = e.target.closest?.('#go,#done button,#quick button,#log button');
  if (b && !e.isTrusted) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);
// 실제 가방을 넘긴 뒤에만 이어 보기 표시를 남긴다.
export function continueGuide() { if (guiding()) flag('learnOn', JSON.stringify({ id: 'crew', at: 7, t: Date.now() })); }
// 재생기를 띄우기 전에 안내를 걷고, 직접 닫은 뒤 같은 걸음에서 잇는다. 첫 화면 순간에도 아무것도 덮지 않는다.
export function holdGuide() { if (visible()) { held = Learn51.at; Learn51.close(); } }
export function afterVideo(resume) {
  const at = held; held = null;
  if (resume === true && at !== null && !visible()) { Learn51.start('crew', Math.max(0, at), true); pause(); }
}
