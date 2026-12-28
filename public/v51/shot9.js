// 놀이 결과를 그림 한 장으로(디자인 11판 shot9.js). 영상 화면은 넣지 않는다. 글과 우리 친구만 그린다. 그림은 이 기기에서 만들고 서버로 보내지 않는다.
//   row(자료, 알림) → [그림으로 저장] 과 [공유하기] 단추 둘. 자료 = { title, big, unit, sub, rows: [[글, 0~1, 값]], lines: [글], face, bg, ink, tone, file, text, url }
import { savePic } from './savepic.js';

const F = (w, s) => w + ' ' + s + 'px "Pretendard Variable",Pretendard,"Malgun Gothic",sans-serif';
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; if (t === 'button') e.type = 'button'; return e; };
const load = (s) => new Promise((ok) => { if (!s) { ok(null); return; } const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = s; });
function wrap(g, t, w) { const out = []; let line = ''; for (const x of String(t).split(' ')) { const n = line ? line + ' ' + x : x; if (g.measureText(n).width > w && line) { out.push(line); line = x; } else line = n; } if (line) out.push(line); return out; }

export async function draw(o) {
  const W = 1080, H = 1350, c = document.createElement('canvas'), g = c.getContext('2d'), ink = o.ink || '#fbfaf6', tone = o.tone || '#ffd84a'; c.width = W; c.height = H;
  // 글꼴이 글자마다 조각나 있다. 그림에 쓸 글자의 조각을 먼저 받는다
  const all = [o.title, o.big, o.unit, o.sub, ...(o.lines || []), ...(o.rows || []).flat(), 'LoveTree…'].join('');
  try { await Promise.all([document.fonts.load(F(850, 90), all), document.fonts.load(F(600, 40), all)]); } catch { /* 글꼴 없이 */ }
  g.fillStyle = o.bg || '#17141f'; g.fillRect(0, 0, W, H); g.textBaseline = 'alphabetic'; g.textAlign = 'center'; try { g.letterSpacing = '-2px'; } catch { /* 모르는 브라우저 */ }
  const im = await load(o.face); let y = 150; g.fillStyle = ink; g.font = F(840, 68); for (const t of wrap(g, o.title, W - 160).slice(0, 2)) { g.fillText(t, W / 2, y); y += 82; }
  if (im) { const s = o.rows ? 190 : 330; g.drawImage(im, W / 2 - s / 2, y - 26, s, s); y += s + 24; }
  if (o.big) {
    const fs = o.big.length > 6 ? 130 : 210; g.fillStyle = tone; g.font = F(880, fs); const bw = g.measureText(o.big).width; g.font = F(800, 70); const uw = o.unit ? g.measureText(o.unit).width + 8 : 0;
    g.textAlign = 'left'; g.font = F(880, fs); g.fillText(o.big, (W - bw - uw) / 2, y + fs * 0.72); if (o.unit) { g.font = F(800, 70); g.fillText(o.unit, (W - bw - uw) / 2 + bw + 8, y + fs * 0.72); } g.textAlign = 'center'; y += fs * 0.72 + 76;
  }
  if (o.sub) { g.fillStyle = ink; g.font = F(700, 44); for (const t of wrap(g, o.sub, W - 180).slice(0, 2)) { g.fillText(t, W / 2, y); y += 58; } y += 8; }
  for (const t of o.lines || []) { g.fillStyle = ink; g.font = F(620, 40); for (const z of wrap(g, t, W - 200).slice(0, 3)) { g.fillText(z, W / 2, y); y += 54; } y += 10; }
  if (o.rows) {
    const n = Math.min(10, o.rows.length), room = Math.min(62, (H - 130 - y) / n); g.textAlign = 'left';
    for (const r of o.rows.slice(0, n)) {
      g.fillStyle = ink; g.font = F(640, Math.min(36, room * 0.62)); let t = r[0]; while (g.measureText(t).width > 520 && t.length > 4) t = t.slice(0, -2); if (t !== r[0]) t += '…'; g.fillText(t, 90, y + room * 0.62);
      g.fillStyle = 'rgba(128,128,140,.28)'; g.beginPath(); g.roundRect(650, y + room * 0.32, 200, 18, 9); g.fill(); g.fillStyle = tone; g.beginPath(); g.roundRect(650, y + room * 0.32, Math.max(14, 200 * r[1]), 18, 9); g.fill();
      g.fillStyle = ink; g.textAlign = 'right'; g.font = F(800, Math.min(36, room * 0.62)); g.fillText(r[2], W - 90, y + room * 0.62); g.textAlign = 'left'; y += room;
    }
  }
  g.textAlign = 'center'; g.fillStyle = ink; g.globalAlpha = 0.82; g.font = F(840, 44); g.fillText('LoveTree', W / 2, H - 62); g.globalAlpha = 1;
  return new Promise((ok) => { c.toBlob(ok, 'image/png'); });
}

export function row(get, say) {
  const w = el('div', 'shot9'), a = el('button', 'line', '그림으로 저장'), b = el('button', 'line', '공유하기'), name = (o) => (o.file || '러브트리_놀이') + '.png';
  a.onclick = async () => { a.disabled = true; try { const o = get(), done = await savePic(await draw(o), name(o)); if (done === 'saved') say('그림을 저장했어요'); else if (done === 'no') say('지금은 저장하지 못했어요'); } catch { say('지금은 저장하지 못했어요'); } a.disabled = false; };
  b.onclick = async () => {
    const o = get(), text = o.text + (o.url ? '\n' + o.url : '');
    try {
      if (navigator.canShare && matchMedia('(pointer:coarse)').matches) { const d = { title: o.title, text, files: [new File([await draw(o)], name(o), { type: 'image/png' })] }; if (navigator.canShare(d)) { await navigator.share(d); return; } }
      await navigator.clipboard.writeText(text); say('글과 주소를 복사했어요. 친구에게 붙여넣어 보내세요');
    } catch (e) { if (e?.name !== 'AbortError') say('지금은 보내지 못했어요'); }
  };
  w.append(a, b); return w;
}
