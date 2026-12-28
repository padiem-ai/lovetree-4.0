// 내 자료 내려받기에 넣는 나만 보는 공연 속마음(/api/v5/keep). 본인만 읽고, 되가져올 때는 읽지 않는다. 내려받을 때에만 받는 파일이다.
// 아직 저장하지 않는 서버(503, 404)면 비어 있고, 그 밖에 읽지 못하면 빠진 채로 받았다고 하지 않도록 멈춘다.
export async function ownSays(file) {
  const res = await fetch('/api/v5/keep', { credentials: 'same-origin', headers: { accept: 'application/json' } });
  if (res.status === 503 || res.status === 404) return [];
  if (!res.ok) throw new Error('keep');
  const says = Object.entries((await res.json())?.data?.says || {}).map(([show, x]) => ({ show, text: x.text, feel: x.feel, at: x.at ? new Date(x.at).toISOString() : '' }));
  if (says.length) file.showSays = says;
  return says;
}
