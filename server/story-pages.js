// 새 사본은 원본 짝을 빼고 책 안의 번호로 풀며, 옛 사본은 그대로 읽는다.
export function storyPages(book, hidden = new Set()) {
  const pages = [];
  for (const [index, item] of (Array.isArray(book?.moments) ? book.moments : []).entries()) {
    if (!Object.hasOwn(item, 'from')) {
      pages.push(item);
      continue;
    }
    const { from, v, s, e, w, ...rest } = item;
    if (hidden.has(from)) continue;
    pages.push({ id: 'm' + (index + 1), ...(v ? { videoId: v } : {}),
      ...(s !== undefined ? { start: s, end: e } : {}), ...(w ? { whole: true } : {}), ...rest });
  }
  return pages;
}
