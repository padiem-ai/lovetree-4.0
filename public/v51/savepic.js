// 그림 저장(디자인 11판 savepic.js): 보통은 바로 내려받는다. 휴대폰에서는 그림을 크게 띄우고 길게 눌러 저장하게 한다.
const { el, button } = LT;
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
