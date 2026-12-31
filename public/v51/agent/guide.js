// 마당의 안내는 공통 따라 하기 단원을 쓴다. 실제 찾아 오기와 나무로 건너가기는 직접 누를 때만 한다.
import { flag, get, vis } from '../learn/reach.js';

const yard = () => /^\/v51\/agent\/(?:index\.html)?$/.test(location.pathname);
let held = null;
const visible = () => !!globalThis.Learn51?.on && Learn51.id === 'crew';
export const guiding = () => visible() || held !== null;
const pause = () => document.querySelector('#learn .lnGo[aria-label="잠깐 멈추기"]')?.click();
// 안내가 스스로 넘길 때(직접 시킨 뒤)만 문지기를 지나간다.
let passing = false;
const next = () => { passing = true; try { document.querySelector('#learn .lnBar button[aria-label="다음"]')?.click(); } finally { passing = false; } };

// ── 5 · 7걸음의 문지기: 대신 눌러 주지 않으므로, 직접 누르기 전에 넘기면 뒤의 걸음이 보여 줄 것이 없다 ──
const PRESS = '직접 눌러도 넘어가요';      // 배우기 목록(learn.js)에 있는 말 그대로
// 이미 시킨 것이 있으면(제목이나 물어 온 영상) 5걸음은 넘어가도 보여 줄 것이 있다.
const ordered = () => !!document.getElementById('job')?.textContent || !!document.querySelector('#act .vd');
const gated = () => yard() && visible() && (Learn51.at === 4 ? !ordered() : Learn51.at === 6 && !!vis('#done .big'));
// 넘기지 않은 까닭이 보이게: 말풍선에 한 줄을 더하고 짚은 단추를 다시 콕 짚는다.
function nudge() {
  const box = document.getElementById('learn'), say = box?.querySelector('.lnSay'); if (!say) return;
  if (!say.querySelector('small')) { const line = document.createElement('small'); line.textContent = PRESS; say.append(line); }
  for (const n of box.querySelectorAll('.lnHand,.lnSpot')) { n.classList.remove('hit'); void n.offsetWidth; n.classList.add('hit'); }
}
// [다음 ›]과 [이어서 보기]는 그 걸음에 머문다. [앞으로] · 잠깐 멈추기 · 닫기 · 목록은 그대로 둔다.
document.addEventListener('click', e => {
  if (passing || !gated()) return;
  const name = e.target.closest?.('#learn .lnBar button')?.getAttribute('aria-label');
  if (name !== '다음' && name !== '이어서 보기') return;
  e.preventDefault(); e.stopImmediatePropagation(); nudge();
}, true);
addEventListener('keydown', e => {
  if (e.key !== 'ArrowRight' || e.isComposing || !gated() || e.target !== document.body && !e.target.closest?.('#learn')) return;
  e.preventDefault(); e.stopImmediatePropagation(); nudge();
}, true);

// ── 4걸음의 예시 글: 쓰던 글은 잠깐 비켜 두었다가 안내가 닫히거나 끝나면 돌려놓는다 ──
let sample = '', draft = null, edited = null, late = null;
const field = () => yard() ? document.getElementById('i') : null;
const mine = () => !!edited && field()?.value === edited;      // 안내 중에 직접 고친 글이 그대로 있다
const keep = () => { const n = field(); if (n && draft === null) draft = n.value; };
// 직접 누를 5걸음에는 토막이 아니라 예시 글이 다 있어야 한다. 직접 고친 글은 건드리지 않는다.
const whole = () => { const n = field(); keep(); if (n && sample && !mine() && n.value !== sample) n.value = sample; };
// 예시 글 · 토막 글 · 빈 칸이면 쓰던 글로 되돌리고, 그 밖의 글은 그대로 둔다.
function giveBack() {
  const n = field();
  if (n && draft !== null && !mine() && (!n.value || sample.startsWith(n.value))) { n.value = draft; late = { text: draft, till: performance.now() + 400 }; }
  draft = edited = null;
}
document.addEventListener('input', e => {
  if (e.target !== field()) return;
  if (e.isTrusted) { if (guiding()) edited = e.target.value; return; }
  // 마지막 글자를 적던 참에 닫으면 공통 틀이 닫힌 뒤에 예시 글을 한 번 더 넣는다. 그때도 쓰던 글로 둔다.
  if (late && !guiding() && performance.now() < late.till && e.target.value === sample) e.target.value = late.text;
}, true);

let prepared;
const prepare = () => (prepared ??= import('../learn/lessons.js').then(({ LESSONS }) => {
  const crew = LESSONS.crew, steps = crew.steps, end = crew.end;
  // 닫을 때와 끝났을 때 모두 단원의 끝 처리를 지난다. 영상 때문에 잠깐 걷은 동안은 아니다.
  crew.end = function () { end?.call(this); if (held === null) giveBack(); };
  crew.steps = () => steps().map((s, i) => {
    if (i === 0 && yard()) return { ...s, go: location.pathname + location.search };
    // 다른 문서의 같은 이름 단추는 짚지 않는다(특히 나무에서 앞 걸음으로 갈 때).
    if (yard() ? i >= 7 : i < 7) return { ...s, q: () => null, tap: false, act: undefined, type: undefined };
    // 손가락은 짚기만 한다. 다음이나 자동 보기도 실제 요청을 하지 않는다.
    if (s.tap) return { ...s, q: i === 6 ? '#done .big' : s.q, tap: false, act: undefined, pre: i === 4 ? () => { whole(); pause(); } : pause };
    // 나무 전체를 짚으면 화면을 다 덮는다. 실제 눌러 볼 영상 조각을 짚는다.
    if (i === 5) return { ...s, q: () => vis('#act .vd:not(.off)') };
    // 예시 글을 적기 전에 쓰던 글을 기억한다. 직접 고친 글 위에는 다시 적지 않는다.
    if (i === 3) { sample = s.type || ''; return { ...s, pre: keep, get type() { return mine() ? undefined : sample; } }; }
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
  else if (at !== null) giveBack();      // 안내가 돌아오지 않을 때
}
