// 주소 전체를 재생기에 넘기지 않고 공식 영상 주소에서 식별자만 고른다.
export function videoIdOf(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\\x00-\x1f\x7f]/.test(value)) return null;
  const short = /^https:\/\/youtu\.be\/([\w-]{11})\/?(?:[?#].*)?$/.exec(value);
  if (short) return short[1];
  const path = /^https:\/\/(?:(?:www|m|music)\.)?youtube\.com(\/[^#]*)/.exec(value)?.[1];
  if (!path) return null;
  if (path.startsWith('/watch?')) {
    const ids = path.slice('/watch?'.length).split('&').filter(part => part.startsWith('v='));
    return ids.length === 1 ? /^v=([\w-]{11})$/.exec(ids[0])?.[1] ?? null : null;
  }
  return /^\/(?:shorts|live|embed)\/([\w-]{11})\/?(?:\?.*)?$/.exec(path)?.[1] ?? null;
}
