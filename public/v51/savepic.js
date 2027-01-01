// 그림 저장(디자인 11판 savepic.js): 보통은 바로 내려받는다. 휴대폰에서는 그림을 크게 띄우고 길게 눌러 저장하게 한다.
// 놀이 화면(/v51/pal/ · /v51/guess/)은 5.1 의 공통 연장 없이 뜨므로 여기에 작은 것을 둔다
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (cls, text, act) => { const b = el('button', cls, text); b.onclick = act; return b; };
export function savePic(blob, name) {
  if (!blob) return Promise.resolve('no');
  // 11판과 같다: 안전한 주소(https)이거나 터치가 아닌 기기면 바로 내려받고, 집 안 폰 주소(http)에서만 크게 띄운다
  if (window.isSecureContext || !matchMedia('(pointer: coarse)').matches) { const a = el('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); return Promise.resolve('saved'); }
  return new Promise((done) => {
    const r = new FileReader(); r.onerror = () => done('no'); r.onload = () => {
      const d = el('dialog', 'savePic'), im = new Image(), was = document.activeElement, shut = () => { if (d.open) d.close(); d.remove(); was?.focus?.(); }, x = button('', '닫기', shut); x.type = 'button';
      // 이 창은 어느 화면에서나 뜨므로 11판처럼 모양을 스스로 들고 있는다
      d.setAttribute('aria-label', '그림 저장'); d.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;margin:0;border:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:16px;background:rgba(10,9,16,.94);box-sizing:border-box';
      im.src = r.result; im.alt = name.replace(/\.\w+$/, '').replace(/_/g, ' '); im.style.cssText = 'max-width:100%;max-height:72vh;border-radius:10px;-webkit-touch-callout:default;-webkit-user-select:auto;user-select:auto;touch-action:auto;pointer-events:auto';
      const say = el('p', '', '그림을 길게 눌러 저장하세요'); say.style.cssText = 'margin:0;color:#faf9f3;font-size:17px;font-weight:700;letter-spacing:-.03em';
      x.style.cssText = 'height:46px;padding:0 26px;border:0;border-radius:23px;background:#faf9f3;color:#14121b;font:inherit;font-size:16px;font-weight:700';
      d.append(say, im, x);
      d.oncancel = (e) => { e.preventDefault(); shut(); }; addEventListener('popstate', shut, { once: true }); document.body.append(d); d.showModal(); x.focus(); done('shown');
    }; r.readAsDataURL(blob);
  });
}
