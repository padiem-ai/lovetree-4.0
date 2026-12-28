// 나의 공간의 폴더 창 둘: 새 폴더 만들기와 트리 넣기. 폴더는 이 기기에 회원마다 따로 두는 이름표이고 트리는 그대로다(space51.js). 누를 때 받는다.
const { el, button } = LT;
function sheet(more, title, ...kids) {
  const s = el('dialog', 'spAsk'), h = el('h2', '', title), home = Reach.mark(() => more); h.id = 'spAskTitle'; s.setAttribute('aria-labelledby', h.id); s.append(h, ...kids); s.onclick = (e) => { if (e.target === s) s.close(); };
  s.addEventListener('close', () => { s.remove(); Reach.back(home, true); }); document.body.append(s); s.showModal(); return s;
}
export function make({ folders, keepFolders, more, open }) {
  const i = el('input'), go = button('yes wide', T('make'), () => { const n = i.value.trim().slice(0, 20); if (!n) return; const id = 'f' + Date.now().toString(36); keepFolders([...folders(), { id, name: n, keys: [] }]); s.close(); open(id); });
  i.maxLength = 20; i.placeholder = i.ariaLabel = T('folderName'); i.autocomplete = 'off'; i.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go.click(); } }; const s = sheet(more, T('newFolder'), i, go); i.focus();
}
export function fill({ folders, keepFolders, shown, pic, more, fold, again }) {
  const f = folders().find((f) => f.id === fold); if (!f) return; const on = new Set(f.keys), list = el('div', 'spPick');
  list.append(...Store.trees.map((t) => { const b = button('mineRow', '', () => { on.has(t.key) ? on.delete(t.key) : on.add(t.key); b.setAttribute('aria-pressed', String(on.has(t.key))); }), s = el('span'); s.append(el('b', '', t.name), el('small', '', T('momentsN', shown(t).length))); b.setAttribute('aria-pressed', String(on.has(t.key))); b.append(pic(shown(t)[0] || t.moments[0]), s); return b; }));
  const s = sheet(more, f.name, list, button('yes wide', T('doneChoosing'), () => s.close())); s.addEventListener('close', () => { keepFolders(folders().map((x) => x.id === f.id ? { ...x, keys: [...on] } : x)); again(); });
}
