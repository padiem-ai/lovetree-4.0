import { videoIdOf } from './youtube.ts';

export type Moment = { title: string; videoId: string; start: number };
export type Tree = { title: string; moments: Moment[] };

const origin = 'https://lovetree.padiem.net';
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const label = (v: unknown) => typeof v === 'string' ? v.trim() : '';

function playableCard(item: unknown) {
  if (!record(item) || typeof item.shareId !== 'string' || !/^[\w-]{20,64}$/.test(item.shareId)) {
    return false;
  }
  return record(item.cover) && !!videoIdOf(item.cover.url);
}

function momentOf(row: unknown): Moment[] {
  if (!record(row)) return [];
  const videoId = videoIdOf(row.url) ?? videoIdOf(row.externalUrl);
  if (!videoId) return [];
  const seconds = row.startSeconds;
  const start = typeof seconds === 'number' && Number.isSafeInteger(seconds) && seconds > 0 ? seconds : 0;
  const metadata = record(row.mediaMetadata) ? row.mediaMetadata : {};
  const title = label(row.title) || label(metadata.title) || '제목 없는 순간';
  return [{ title, videoId, start }];
}

export async function readTree(signal: AbortSignal, request = fetch): Promise<Tree | null> {
  async function get(path: string): Promise<unknown> {
    const response = await request(origin + path, {
      method: 'GET', credentials: 'omit', headers: { Accept: 'application/json' }, signal,
    });
    if (!response.ok) throw new Error('공개 트리를 읽을 수 없습니다.');
    return response.json();
  }

  const feed = await get('/api/community/shares?sort=latest&limit=24');
  if (!record(feed) || !Array.isArray(feed.items)) throw new Error('목록 형식 오류');
  const card = feed.items.find(playableCard);
  if (!card) return null;

  const data = await get(`/api/public/shares/${card.shareId}`);
  if (!record(data) || !record(data.tree) || !Array.isArray(data.tree.moments)) {
    throw new Error('트리 형식 오류');
  }
  return {
    title: label(data.tree.title) || '공개 트리',
    moments: data.tree.moments.flatMap(momentOf),
  };
}
