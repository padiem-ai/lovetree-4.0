// 목차에 닿은 줄만 붙인다. 화면 밖 줄의 높이는 자리만 잡고, 실제 높이는 보일 때 잰다.
const EXTRA_ROWS = 5;

export function mountTocWindow(view, items, markup, rowHeight, saved = { index: 0, inset: 0 }) {
  const count = items.length;
  const track = document.createElement('div');
  track.className = 'book-toc-window';
  track.setAttribute('role', 'list');
  view.replaceChildren(track);

  // 누적 높이를 O(log n)에 읽고 고친다. 긴 한마디나 여러 줄 날짜도 원래 높이 그대로 놓는다.
  const heights = new Float64Array(count);
  const sums = new Float64Array(count + 1);
  for (let i = 1; i <= count; i++) {
    const height = rowHeight + (items[i - 1].reason ? 26 : 0);
    heights[i - 1] = height;
    sums[i] += height;
    const parent = i + (i & -i);
    if (parent <= count) sums[parent] += sums[i];
  }
  function topOf(index) {
    let height = 0;
    for (let i = index; i > 0; i -= i & -i) height += sums[i];
    return height;
  }
  function indexAt(top) {
    let low = 0, high = count;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (topOf(mid + 1) <= top) low = mid + 1;
      else high = mid;
    }
    return Math.max(0, Math.min(low, count - 1));
  }
  function position() {
    const index = indexAt(view.scrollTop);
    return { index, inset: view.scrollTop - topOf(index) };
  }

  const rows = new Map();
  function placeRows() {
    track.style.setProperty('--toc-height', topOf(count) + 'px');
    for (const [index, row] of rows) row.style.setProperty('--toc-top', topOf(index) + 'px');
  }
  let paintFrame = 0;
  const observer = new ResizeObserver(entries => {
    const anchor = position();
    const atBottom = view.scrollTop > 0 && view.scrollHeight - view.clientHeight - view.scrollTop <= 1;
    let changed = false;
    for (const entry of entries) {
      const index = Number(entry.target.dataset.tocRow);
      if (rows.get(index) !== entry.target) continue;
      const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;
      const change = height - heights[index];
      if (!height || !change) continue;
      changed = true;
      heights[index] = height;
      for (let i = index + 1; i <= count; i += i & -i) sums[i] += change;
    }
    if (changed) {
      placeRows();
      view.scrollTop = atBottom ? view.scrollHeight : topOf(anchor.index) + anchor.inset;
    }
    if (!paintFrame) paintFrame = requestAnimationFrame(() => {
      paintFrame = 0;
      paint();
    });
  });

  function paint() {
    if (!count) return;
    const start = Math.max(0, indexAt(view.scrollTop) - EXTRA_ROWS);
    const end = Math.min(count, indexAt(view.scrollTop + view.clientHeight) + EXTRA_ROWS + 1);
    const focused = document.activeElement?.closest('.book-toc-row');
    const pinned = focused?.parentElement === track ? Number(focused.dataset.tocRow) : -1;
    for (const [index, row] of rows) {
      if ((index >= start && index < end) || index === pinned) continue;
      observer.unobserve(row);
      row.remove();
      rows.delete(index);
    }
    // 초점이 있는 줄은 스크롤로 화면 밖에 나가도 같은 노드로 둔다.
    let next = pinned >= 0 && pinned < start ? rows.get(pinned).nextSibling : track.firstChild;
    for (let index = start; index < end; index++) {
      let row = rows.get(index);
      if (!row) {
        row = document.createElement('div');
        row.className = 'book-toc-row';
        row.dataset.tocRow = String(index);
        row.style.setProperty('--toc-top', topOf(index) + 'px');
        row.setAttribute('role', 'listitem');
        row.setAttribute('aria-posinset', String(index + 1));
        row.setAttribute('aria-setsize', String(count));
        row.innerHTML = markup(items[index], index);
        track.insertBefore(row, next);
        rows.set(index, row);
        observer.observe(row);
      }
      next = row.nextSibling;
    }
  }

  function continueTab(event) {
    if (event.key !== 'Tab' || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const current = event.target.closest('.book-toc-row');
    if (!current) return;
    const next = Number(current.dataset.tocRow) + (event.shiftKey ? -1 : 1);
    if (next < 0 || next >= count || rows.has(next)) return;
    event.preventDefault();
    view.scrollTop = topOf(next);
    paint();
    rows.get(next)?.firstElementChild?.focus({ preventScroll: true });
  }

  placeRows();
  view.scrollTop = topOf(Math.min(saved.index, count)) + saved.inset;
  paint();
  observer.observe(view);
  view.addEventListener('scroll', paint, { passive: true });
  view.addEventListener('keydown', continueTab);
  return {
    view,
    close() {
      const savedPosition = position();
      observer.disconnect();
      cancelAnimationFrame(paintFrame);
      view.removeEventListener('scroll', paint);
      view.removeEventListener('keydown', continueTab);
      track.remove();
      return savedPosition;
    },
  };
}
