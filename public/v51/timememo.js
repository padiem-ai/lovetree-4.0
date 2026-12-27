// 보면서 쓰기(디자인 11판 timememo.js): 새 줄에 첫 글자를 쓰면 그때의 초가 저절로 찍히고, [0:12 찍기]를 누르면 그 초로 새 줄이 생긴다. 찍힌 초를 누르면 영상이 그 자리로 간다.
//   저장되는 모양은 전과 같다: memo(줄) + ticks([{line,t}])
const clock = (t) => cutTime(Math.max(0, Math.floor(t)));
// 글이 a 에서 b 로 바뀌면 줄마다의 초도 제 줄을 따라간다. fresh: 이번에 새로 쓰기 시작한 줄
export function carry(a, b, T0) {
  const A = a.split('\n'), B = b.split('\n'), out = Array(B.length).fill(null), fresh = []; let p = 0, s = 0; const n = Math.min(A.length, B.length);
  while (p < n && A[p] === B[p]) { out[p] = T0[p] ?? null; p++; } while (s < n - p && A[A.length - 1 - s] === B[B.length - 1 - s]) { out[B.length - 1 - s] = T0[A.length - 1 - s] ?? null; s++; }
  for (let i = p; i < B.length - s; i++) { const was = i < A.length - s ? A[i] : ''; out[i] = i < A.length - s ? T0[i] ?? null : null; if (B[i].trim() && !was.trim() && out[i] == null) fresh.push(i); }
  return { T: out, fresh };
}
export function attach(ta, { time, seek, can = () => true, row, btn, most = 2000 }) {
  let text = ta.value, sec = [], shown = ''; const one = (t) => Math.round(t * 10) / 10;
  const line = () => ta.value.slice(0, ta.selectionStart ?? ta.value.length).split('\n').length - 1;
  const paint = () => {
    const L = ta.value.split('\n'), now = line(), on = L.map((x, i) => [i, sec[i]]).filter(([, t]) => t != null), sig = on.join('|') + '#' + now; if (sig === shown) return; shown = sig; row.hidden = !on.length;
    row.replaceChildren(...on.map(([i, t]) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = clock(t); b.title = b.ariaLabel = T('cp_toSec', { x: clock(t) }); b.setAttribute('aria-pressed', String(i === now)); b.onpointerdown = (e) => e.preventDefault(); b.onclick = () => seek(t); return b; }));
    if (on.length) row.scrollLeft = row.scrollWidth;
  };
  ta.addEventListener('input', () => { const r = carry(text, ta.value, sec); sec = r.T; text = ta.value; if (can() && r.fresh.length === 1) { const t = time(); if (Number.isFinite(t)) sec[r.fresh[0]] = one(t); } paint(); });
  for (const k of ['keyup', 'click', 'focus']) ta.addEventListener(k, paint);
  btn.type = 'button'; btn.onpointerdown = (e) => e.preventDefault();      // 눌러도 글 쓰던 자리와 자판이 그대로
  btn.onclick = () => {
    const t = time(); if (!can() || !Number.isFinite(t)) return; const L = ta.value.split('\n');
    if (!L.at(-1).trim()) { sec.length = L.length; sec[L.length - 1] = one(t); }
    else { if (ta.value.length + 1 >= most) return; ta.value += '\n'; sec.length = L.length + 1; sec[L.length] = one(t); }
    text = ta.value; ta.focus({ preventScroll: true }); ta.setSelectionRange(text.length, text.length); ta.scrollTop = ta.scrollHeight; shown = ''; paint();
    if (!reduced()) btn.animate([{ scale: 1 }, { scale: .92 }, { scale: 1.04 }, { scale: 1 }], { duration: 260 });
  };
  const live = () => {
    if (!btn.isConnected) return; btn.hidden = !can(); if (!btn.getClientRects().length) return; const t = time(), x = can() && Number.isFinite(t) ? clock(t) : '0:00', s = T('cp_stamp', { x });
    if (btn.lastChild?.textContent !== s) { btn.replaceChildren(document.createElement('i'), Object.assign(document.createElement('b'), { textContent: s })); btn.ariaLabel = T('cp_stampSay', { x }); }
  };
  setInterval(live, 250);
  return {
    live, set(v, ticks) { text = ta.value = v || ''; sec = []; for (const k of ticks || []) sec[k.line] = k.t; shown = ''; paint(); live(); },
    // 저장할 모양: 빈 줄은 빼고, 초는 남은 줄을 따라간다
    get() { const memo = [], ticks = []; ta.value.split('\n').forEach((x, i) => { x = x.trim(); if (!x) return; if (sec[i] != null && ticks.length < 60) ticks.push({ line: memo.length, t: sec[i] }); memo.push(x); }); return { memo: memo.join('\n').slice(0, most), ticks }; }
  };
}
