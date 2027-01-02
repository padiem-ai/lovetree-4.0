// 내 자료 내보내기에 본인이 보낸 신청만 넣는다. 가져올 때는 읽지 않는다.
export async function ownAsks(file, same, fetcher = fetch) {
  same();
  const res = await fetcher('/api/v5/show-asks', { credentials: 'same-origin', headers: { accept: 'application/json' } });
  same();
  if (!res.ok) throw new Error('asks');
  const data = await res.json();
  same();
  if (!data || typeof data.on !== 'boolean' || !Array.isArray(data.asks)) throw new Error('asks');
  if (!data.on && data.asks.length) throw new Error('asks');
  const asks = data.asks.map(({ id, kind, what, state, at }) => ({ id, kind, what, state, at }));
  if (asks.length) file.showAsks = asks;
  return asks;
}
