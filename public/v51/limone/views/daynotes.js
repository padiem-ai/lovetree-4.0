// #3063 M4b 날짜 메모지 — 달력의 날짜마다 붙이는 나만 보는 메모지(하루 5장 · 한 장 200자 · 트리 400장).
// 저장 자리는 이미 있는 looks.dayNotes 하나다(새 표·칸 없음). 서버에는 dayNotes 칸만 따로 보내고(saveExtrasStrict),
// 다른 기기·창이 바꾼 꾸미기(looks)를 덮지 않는다. 남의 트리·손님·예시 트리에는 아무것도 그리지 않는다.
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_DAY = 5;
const MAX_NOTE = 200;
export const MAX_TREE = 400;
const pad = n => String(n).padStart(2, '0');
const keyOf = d => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const dateOf = key => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
const tidy = value => String(value == null ? '' : value).replace(/\r\n?/g, '\n').trim();
const listOf = (map, key) => Array.isArray(map[key]) ? map[key].filter(n => n && typeof n.t === 'string' && n.t.trim()) : [];
export const totalOf = map => Object.values(map || {}).reduce((n, list) => n + (Array.isArray(list) ? list.length : 0), 0);
const colorOf = (note, i) => Number.isInteger(note?.c) && note.c >= 0 && note.c <= 3 ? note.c : i % 4;
const button = (cls, text, fn) => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = text; b.onclick = fn; return b; };

export async function saveDayNotes(t, next) {
  const key = String(t.key || '');
  if (key && typeof account === 'object' && typeof account.saveTreeExtrasStrict === 'function' && (typeof account.server !== 'function' || account.server())) {
    const got = await account.saveTreeExtrasStrict(key, { looks: { dayNotes: next } });
    if (!got) throw Error('save');
    const looks = got.looks && typeof got.looks === 'object' ? got.looks : { ...(t.looks || {}), dayNotes: next };
    t.looks = looks;
    return;
  }
  if (!key) {
    t.looks = { ...(t.looks || {}), dayNotes: next };
    if (typeof Store === 'object' && Store && typeof Store.edit === 'function') Store.edit(t, d => { d.looks = { ...(d.looks || {}), dayNotes: next }; });
    return;
  }
  const looks = { ...(t.looks || {}), dayNotes: next };
  await account.looks(key, looks);
  t.looks = looks;
  try { Store.load().catch(() => {}); } catch {}
}

export function attachDayNotes(host, tree, o, ctx, redraw, inline = false) {
  if (!ctx || !ctx.can) return;
  const live = () => {
    try {
      const t = typeof TreePage === 'object' && TreePage ? TreePage.tree : null;
      if (!t || !t.mine || t.mix) return null;
      if (String(t.key || '') !== String(tree.key || '')) return null;
      return t;
    } catch { return null; }
  };
  const first = live();
  if (!first) return;
  const lang = document.documentElement.lang || undefined;
  const mapOf = t => t.looks && typeof t.looks === 'object' && t.looks.dayNotes && typeof t.looks.dayNotes === 'object' && !Array.isArray(t.looks.dayNotes) ? t.looks.dayNotes : {};
  const notes = mapOf(first);
  const base = new Date(host.calBase ?? (ctx.items[ctx.selected]?.at || Date.now()));
  const prefix = base.getFullYear() + '-' + pad(base.getMonth() + 1) + '-';
  const grid = host.querySelector('.cmGrid');
  if (!grid) return;

  // 달 칸마다 날짜 키와 메모지 표시를 붙이고, 메모지가 없는 날도 전체 보기에서는 눌러 고를 수 있게 한다.
  const cells = [];
  for (const node of [...grid.children]) {
    if (node.tagName === 'I' || !node.querySelector('b')) continue;
    const day = Number(node.querySelector('b').textContent);
    if (!Number.isInteger(day)) continue;
    const key = prefix + pad(day);
    let cell = node;
    if (o.mode === 'full' && !cell.classList.contains('has') && cell.tagName !== 'BUTTON') {
      const b = document.createElement('button');
      b.type = 'button'; b.className = cell.className; b.innerHTML = cell.innerHTML;
      cell.replaceWith(b); cell = b;
    }
    cell.dataset.date = key;
    if (o.mode === 'full' && !cell.classList.contains('has')) cell.ariaLabel = new Intl.DateTimeFormat(lang, { month: 'long', day: 'numeric', weekday: 'long' }).format(dateOf(key));
    const list = listOf(notes, key);
    let dot = cell.querySelector('.nt');
    if (list.length) {
      if (!dot) { dot = document.createElement('i'); dot.className = 'nt'; dot.setAttribute('aria-hidden', 'true'); cell.append(dot); }
      dot.dataset.c = String(colorOf(list[0], 0));
      dot.textContent = list.length > 1 ? String(list.length) : '';
    } else if (dot) dot.remove();
    cells.push(cell);
  }

  // 고른 날: 빈 날을 누르면 그 날, 순간이 있는 날을 누르면 그 순간의 날. 보고 있는 달 밖이면 오늘/그 달 첫 날.
  let chosen = DAY.test(host.calDay || '') && host.calDay.startsWith(prefix) ? host.calDay : '';
  if (!chosen) {
    const at = ctx.items[ctx.selected]?.at ? new Date(ctx.items[ctx.selected].at) : null;
    if (at && keyOf(at).startsWith(prefix)) chosen = keyOf(at);
  }
  if (!chosen) {
    const today = keyOf(new Date());
    chosen = today.startsWith(prefix) ? today : prefix + '01';
  }
  host.calDay = chosen;

  grid.addEventListener('click', e => {
    const cell = e.target.closest?.('.cd');
    if (!cell || !grid.contains(cell)) return;
    if (cell.classList.contains('has')) { host.calDay = ''; return; }
    e.preventDefault(); e.stopPropagation();
    host.calDay = prefix + pad(Number(cell.querySelector('b')?.textContent || '1'));
    redraw();
  }, true);

  if (o.mode !== 'full') return;
  const month = host.querySelector('.calMonth');
  if (!month) return;

  const section = document.createElement('section');
  section.className = 'dayMemo' + (inline ? ' dmInline' : '');
  section.dataset.date = chosen;
  section.setAttribute('aria-label', T('dayNoteTitle'));
  const head = document.createElement('header');
  head.className = 'dmHead';
  const title = document.createElement('b');
  title.textContent = new Intl.DateTimeFormat(lang, inline ? { month: 'long', day: 'numeric' } : { month: 'long', day: 'numeric', weekday: 'long' }).format(dateOf(chosen));
  const only = document.createElement('span');
  only.className = 'dmOnly'; only.textContent = T('onlyYouCanSeeThis');
  const count = document.createElement('span');
  count.className = 'dmCount';
  const add = button('dmAdd', T('dayNoteAdd'), () => openEditor(null));
  head.append(title, only, count, add);
  const row = document.createElement('div');
  row.className = 'dmRow';
  const msg = document.createElement('p');
  msg.className = 'dmMsg'; msg.setAttribute('role', 'status');
  section.append(head, row, msg);
  month.append(section);

  function paintCount() {
    const list = listOf(mapOf(live() || first), chosen);
    count.textContent = list.length + ' / ' + MAX_DAY;
  }
  function paintRow() {
    const t = live(); if (!t) return;
    const map = mapOf(t), list = listOf(map, chosen);
    paintCount();
    row.replaceChildren();
    if (!list.length) {
      const none = document.createElement('p');
      none.className = 'dmNone'; none.textContent = T(inline ? 'dayNoteHere' : 'dayNoteNone');
      row.append(none);
      return;
    }
    list.forEach((note, i) => {
      const card = document.createElement('article');
      card.className = (inline ? 'stk c' : 'dnote c') + colorOf(note, i);
      if (inline) { card.style.setProperty('--c', ['#fff3a6','#ffd0dc','#cfeccb','#cfe3ff'][colorOf(note,i)]); card.style.setProperty('--r', [-1.6,1.2,-.6,1.8][i%4]+'deg'); }
      card.dataset.i = String(i);
      const p = document.createElement('p'); p.textContent = note.t;
      const acts = document.createElement('span'); acts.className = 'dmActs';
      const edit = button('dmEdit', T('editWord'), () => openEditor(i)), off = button('dmDel', T('delete'), () => { void removeNote(i, card); });
      if (inline) { edit.ariaLabel = T('editWord') + ': ' + note.t; edit.replaceChildren(p); off.ariaLabel = T('delete');off.textContent='×';card.append(edit,off); }
      else { acts.append(edit,off);card.append(p, acts); }
      row.append(card);
    });
  }
  function closeEditor() { row.querySelector('.dnote.editor')?.remove(); msg.textContent = ''; add.hidden = false; }
  function openEditor(index) {
    const t = live(); if (!t) return;
    const map = mapOf(t), list = listOf(map, chosen);
    if (index == null) {
      if (list.length >= MAX_DAY) { msg.textContent = T('dayNoteDayFull'); return; }
      if (totalOf(map) >= MAX_TREE) { msg.textContent = T('dayNoteTreeFull'); return; }
    } else if (index < 0 || index >= list.length) return;
    closeEditor();
    const form = document.createElement('form');
    form.className = 'dnote editor c' + colorOf(list[index], index == null ? list.length : index);
    const input = document.createElement('textarea');
    input.className = 'dmInput';
    input.maxLength = MAX_NOTE;
    input.rows = 2;
    input.placeholder = T('dayNotePlaceholder');
    input.ariaLabel = T('dayNotePlaceholder');
    input.value = index == null ? '' : list[index].t;
    const acts = document.createElement('span');
    acts.className = 'dmActs';
    const save = document.createElement('button');
    save.type = 'submit'; save.className = 'dmSave'; save.textContent = T('dayNoteSave');
    const cancel = button('dmCancel', T('cancel'), () => closeEditor());
    acts.append(save, cancel);
    form.append(input, acts);
    form.onsubmit = async e => {
      e.preventDefault();
      const text = tidy(input.value);
      if (!text) { msg.textContent = T('dayNoteEmpty'); input.focus(); return; }
      if (Array.from(text).length > MAX_NOTE) { msg.textContent = T('dayNoteTooLong'); input.focus(); return; }
      const now = live(); if (!now) return;
      const all = mapOf(now), dayList = listOf(all, chosen).map(x => ({ ...x }));
      if (index == null) {
        if (dayList.length >= MAX_DAY) { msg.textContent = T('dayNoteDayFull'); return; }
        if (totalOf(all) >= MAX_TREE) { msg.textContent = T('dayNoteTreeFull'); return; }
      } else if (index < 0 || index >= dayList.length) return;
      const nextDay = index == null
        ? [...dayList, { t: text, c: dayList.length % 4 }]
        : dayList.map((x, i) => i === index ? { ...x, t: text, c: colorOf(x, i) } : x);
      const next = { ...all };
      if (nextDay.length) next[chosen] = nextDay; else delete next[chosen];
      save.disabled = true; cancel.disabled = true; input.readOnly = true;
      try {
        await saveDayNotes(now, next);
        refresh();
      } catch (error) {
        save.disabled = false; cancel.disabled = false; input.readOnly = false;
        msg.textContent = ['member_write_restricted', 'account_suspended'].includes(String(error?.code || '')) ? T('sanctionBlocked') : T('pleaseTryAgain');
        input.focus();
      }
    };
    input.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape' && !e.isComposing) { e.preventDefault(); closeEditor(); } });
    row.append(form);
    add.hidden = true;      // 쓴 뒤에 다시 누르면 쓰던 글이 사라진다. 저장이나 취소로 끝낸 뒤에 다시 보인다.
    msg.textContent = '';
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  }
  async function removeNote(index, card) {
    const t = live(); if (!t) return;
    const map = mapOf(t), list = listOf(map, chosen);
    if (index < 0 || index >= list.length) return;
    const nextDay = list.filter((_, i) => i !== index);
    const next = { ...map };
    if (nextDay.length) next[chosen] = nextDay; else delete next[chosen];
    const buttons = [...card.querySelectorAll('button')];
    buttons.forEach(b => { b.disabled = true; });
    try { await saveDayNotes(t, next); refresh(); }
    catch (error) {
      buttons.forEach(b => { b.disabled = false; });
      msg.textContent = ['member_write_restricted', 'account_suspended'].includes(String(error?.code || '')) ? T('sanctionBlocked') : T('pleaseTryAgain');
    }
  }
  function refresh() {
    try {
      if (typeof TreePage === 'object' && TreePage && typeof TreePage.repaint === 'function') { TreePage.repaint(); return; }
    } catch {}
    tree.looks = live()?.looks || tree.looks;
    redraw();
  }
  paintRow();
}
