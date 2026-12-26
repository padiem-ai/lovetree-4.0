// 휴대폰 아래 메뉴: 글자를 크게 키워 이름이 칸을 넘을 때만, 다 보일 때까지 글자를 줄이고 [담기]의 노란 칸을 낮춘다(calm.js 가 부른다).
export function fit(menu, phone) {
  const cells = [...menu.querySelectorAll('button')].map((b) => [b, b.querySelector('span')]).filter(([, s]) => s && s.getClientRects().length);
  for (const [b, s] of cells) { s.style.removeProperty('font-size'); b.firstElementChild.style.removeProperty('height'); }
  if (!phone || !cells.length) return;
  const box = (e) => e.getBoundingClientRect(), past = ([b, s]) => box(s).bottom - box(b.firstElementChild).top - box(b).height;
  const over = () => cells.some((c) => (!c[0].classList.contains('add') && past(c) > 0.5) || c[1].scrollWidth > c[1].clientWidth + 1);
  const first = parseFloat(getComputedStyle(cells[0][1]).fontSize), least = first > 12 ? 12 : 6;
  for (let size = first; size > least && over();) { size = Math.max(least, size - 1); for (const [, s] of cells) s.style.setProperty('font-size', size + 'px', 'important'); }
  for (const c of cells) if (past(c) > 0.5) { const i = c[0].firstElementChild; i.style.setProperty('height', Math.max(20, Math.floor(box(i).height - past(c) - 2)) + 'px'); }
}
