// 그림 저장(디자인 11판 savepic.js): 보통은 바로 내려받는다. 휴대폰에서는 그림을 크게 띄우고 길게 눌러 저장하게 한다.
// 놀이 화면(/v51/pal/ · /v51/guess/)은 5.1 의 공통 연장 없이 뜨므로 여기에 작은 것을 둔다
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (cls, text, act) => { const b = el('button', cls, text); b.onclick = act; return b; };
export function savePic(blob, name) {
  if (!blob) return Promise.resolve('no');
  if (!matchMedia('(pointer: coarse)').matches) { const a = el('a'), u = URL.createObjectURL(blob); a.href = u; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 20000); return Promise.resolve('saved'); }
  return new Promise((done) => {
    const r = new FileReader(); r.onerror = () => done('no'); r.onload = () => {
      const d = el('dialog', 'savePic'), im = new Image(), was = document.activeElement, shut = () => { if (d.open) d.close(); d.remove(); was?.focus?.(); }, x = button('', '닫기', shut); x.type = 'button';
      d.setAttribute('aria-label', '그림 저장'); im.src = r.result; im.alt = name.replace(/\.\w+$/, '').replace(/_/g, ' '); d.append(el('p', '', '그림을 길게 눌러 저장하세요'), im, x);
      d.oncancel = (e) => { e.preventDefault(); shut(); }; addEventListener('popstate', shut, { once: true }); document.body.append(d); d.showModal(); x.focus(); done('shown');
    }; r.readAsDataURL(blob);
  });
}
