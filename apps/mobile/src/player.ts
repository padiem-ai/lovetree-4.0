import type { Moment } from './tree.ts';

export function playerSource({ videoId, start }: Moment, applicationId: string | null) {
  if (!applicationId || !/^[\w-]{11}$/.test(videoId)) return null;
  const offset = Number.isSafeInteger(start) && start > 0 ? `&start=${start}` : '';
  return {
    uri: `https://www.youtube.com/embed/${videoId}?playsinline=1${offset}`,
    headers: { Referer: `https://${applicationId.toLowerCase()}` },
  };
}

export function canPlay(state: string | null | undefined, width: number, height: number) {
  return state === 'active' && width >= 200 && height >= 200;
}
