// 기존 내 의견·새 소식은 열 때 읽음을 저장하고, 공유 판은 공개 전환을 물을 수 있다.
// 같은 조회 경로만 써서 읽기 전용으로 그린다. 원문은 이 판 밖으로 돌려주지 않는다.
import { openDialog, closeDialog } from '../dialog-host.mjs';
import { isVisitMode } from '../visit-mode.mjs';

const titles = {
  open_my_posts: '내 의견과 답글', open_updates: '새 소식', list_shares: '이 트리의 공유 주소',
  read_comments: '공개 트리 댓글', read_moment_comments: '공개 순간 댓글'
};

async function get(win, path, signal) {
  const response = await win.fetch(path, { credentials: 'same-origin', cache: 'no-store', signal });
  if (!response.ok) throw new Error();
  return response.json();
}

async function load(ctx, win, name, { shareId, momentId }, treeId, cursor, signal) {
  if (name === 'open_my_posts') {
    const { posts } = await get(win, '/api/board/mine', signal);
    return { rows: posts.map(post => [post.title, post.body, ...(post.replies || []).map(r => `↳ ${r.body}`)]) };
  }
  if (name === 'open_updates') {
    const updates = await get(win, '/v41/updates.json', signal);
    return { rows: updates.map(entry => [entry.version, ...entry.items.map(item => item.text)]) };
  }
  if (name === 'list_shares') {
    const page = await ctx.shareApi.list(cursor);
    if (!page.ok) throw new Error();
    const links = page.shares.filter(row => row.treeId === treeId && row.origin !== 'auto');
    return { rows: links.map(row => [row.status === 'active' && row.id
      ? new URL('/t/' + encodeURIComponent(row.id), win.location.origin).href : '공유 취소됨']), next: page.nextCursor };
  }
  const page = name === 'read_comments' ? await ctx.myNewsApi.comments(shareId, cursor)
    : await ctx.myNewsApi.momentComments(shareId, momentId);
  if (!page.ok) throw new Error();
  return { rows: page.comments.map(row => [row.body]), next: page.nextBefore };
}

export function readPanel(ctx, name, target = {}) {
  const doc = ctx.$?.('view')?.ownerDocument;
  const win = doc?.defaultView;
  const treeId = win?.LT41?.tree?.id;
  if (!doc?.body || !doc.createElement || !win || doc.getElementById('assist-read-panel') || doc.querySelector('dialog:modal')) return false;
  if (name === 'list_shares' && (!treeId || !ctx.shareApi?.list || !ctx.model?.trees?.some(t => t.id === treeId))) return false;
  if (name === 'read_comments' && (!target.shareId || !ctx.myNewsApi?.comments)) return false;
  if (name === 'read_moment_comments' && (!target.shareId || !target.momentId || !ctx.myNewsApi?.momentComments)) return false;
  if ((name === 'open_my_posts' || name === 'open_updates') && !win.fetch) return false;
  const member = ctx.member, subject = member?.snapshot?.()?.subject, source = ctx.source;
  const privateList = name === 'open_my_posts' || name === 'list_shares';
  if (privateList && !subject) return false;
  const controller = new AbortController();
  const { signal } = controller;
  const make = (tag, text = '', className = '') => {
    const node = doc.createElement(tag);
    node.className = className;
    node.textContent = text;
    return node;
  };
  const dialog = make('dialog');
  dialog.id = 'assist-read-panel';
  dialog.dataset.ltPanel = 'card';
  dialog.dataset.ltNewsOverlay = '';
  dialog.setAttribute('aria-label', titles[name]);
  const head = make('div', '', 'panel-heading');
  const close = make('button', '닫기');
  close.type = 'button';
  close.onclick = () => closeDialog(dialog);
  head.append(make('h2', titles[name]), close);
  const body = make('div', '', 'updates-surface');
  const list = make('div', '', 'guide-body');
  const status = make('p', '', 'panel-note');
  status.setAttribute('role', 'status');
  const more = make('button', '더 보기');
  more.type = 'button';
  body.append(list, status, more);
  dialog.append(head, body);
  dialog.addEventListener('close', () => { controller.abort(); dialog.remove(); }, { once: true });
  doc.body.append(dialog);
  openDialog(dialog);
  if (!dialog.open) { dialog.remove(); return false; }
  function active() {
    if (!dialog.open || signal.aborted) return false;
    const now = member?.snapshot?.();
    if (member !== ctx.member || subject !== now?.subject || source !== ctx.source ||
        (privateList && (!now?.owned || isVisitMode())) || treeId !== win.LT41?.tree?.id) {
      closeDialog(dialog);
      return false;
    }
    return true;
  }
  win.addEventListener?.('lt41:member-synced', active, { signal });
  async function page(cursor) {
    if (!active()) return;
    more.hidden = true;
    status.textContent = '불러오는 중이에요.';
    try {
      const { rows, next } = await load(ctx, win, name, target, treeId, cursor, signal);
      if (!active()) return;
      for (const row of rows) {
        const entry = make('article', '', 'myposts-item');
        for (const line of row) if (line) entry.append(make('p', line, 'myposts-body'));
        list.append(entry);
      }
      more.hidden = !next;
      more.onclick = () => { if (!more.hidden) void page(next); };
      status.textContent = list.children.length || next ? '' : '표시할 항목이 없어요.';
    } catch {
      if (active()) status.textContent = '목록을 불러오지 못했어요.';
    }
  }
  void page();
  return true;
}
