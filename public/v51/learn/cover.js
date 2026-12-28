// 이야기 카드: '처음부터 끝까지 이어 보기'가 다른 문서로 넘어갈 때 새 화면이 그려지기 전에 먼저 선다. 다 온 뒤 이어 볼 것이 있을 때만 배우기를 받는다.
(() => {
  if (globalThis.LnCover) return;
  let n = null, off = 0;
  globalThis.LnCover = (c) => {
    clearTimeout(off);
    if (!c) { if (n) { const x = n; n = null; x.style.opacity = 0; x.style.pointerEvents = 'none'; setTimeout(() => x.remove(), 380); } return; }
    const first = !n; if (!n) { n = document.createElement('div'); n.id = 'lnCover'; n.style.cssText = 'position:fixed;inset:0;z-index:2147482000;display:grid;place-items:center;padding:24px;background:radial-gradient(90% 70% at 50% 30%,#3a2a4c,#17131f 70%);color:#fff;text-align:center;letter-spacing:-.05em;font-family:"Pretendard Variable",Pretendard,sans-serif;transition:opacity .35s;opacity:' + (c.now ? 1 : 0); document.documentElement.append(n); }
    const w = document.createElement('div'), i = document.createElement('img'), t = (k, x, s) => { const e = document.createElement(k); e.textContent = x; e.style.cssText = s; return e; };
    i.src = '/v5/lemon/' + (c.face || 'wave') + '.png'; i.alt = ''; i.style.cssText = 'display:block;margin:0 auto 14px;width:112px;height:112px;object-fit:contain'; w.style.maxWidth = '620px';
    w.append(i, t('p', c.card[0], 'margin:0;font-size:18px;font-weight:760;color:#ffcf7a'), t('h2', c.card[1], 'margin:10px 0 14px;font-size:clamp(30px,5vw,46px);font-weight:850;line-height:1.2;letter-spacing:-.065em;word-break:keep-all;color:#fff'), t('p', c.card[2], 'margin:0;font-size:clamp(17px,2vw,20px);font-weight:560;line-height:1.6;color:#ddd5e8;word-break:keep-all'));
    n.replaceChildren(w); n.setAttribute('role', 'status');
    if (first && !c.now) requestAnimationFrame(() => requestAnimationFrame(() => { if (n) n.style.opacity = 1; })); off = setTimeout(() => globalThis.LnCover(null), 30000);
  };
  let v = null; try { v = JSON.parse(sessionStorage.getItem('lt72.learnOn') || 'null'); } catch { /* 저장이 막힌 브라우저 */ }
  if (v && !(Date.now() - v.t < 20000)) v = null;
  if (v?.card) globalThis.LnCover({ card: v.card, now: 1 });
  if (v || /[?&]learn=/.test(location.search)) addEventListener('load', () => import('/v51/learn/learn.js').then((m) => m.wake(), () => globalThis.LnCover(null)));
  if (/^\/v51\/(vip|dance|agent)\//.test(location.pathname) && !/[?&]tour/.test(location.search)) addEventListener('load', () => setTimeout(() => import('/v51/learn/greet.js').then((m) => m.begin(), () => {}), 600));      // 체험 화면에 처음 온 한 번
})();
