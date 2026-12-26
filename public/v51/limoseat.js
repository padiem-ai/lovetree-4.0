// 휴대폰의 구석 친구: 보이는 단추 · 입력 칸 · 링크 · 재생기를 조금도 덮지 않는 자리를 고른다(limo.js 가 부른다).
// 앉던 자리가 비어 있으면 그대로 두고, 아니면 같은 쪽에서 가장 가까운 빈자리, 반대쪽, 작은 크기 차례로 찾는다. 그래도 없으면 null(나오지 않는다).
const SMALL = 44;
export function pick({ ball, spot, players, bottom, vacant }) {
  const root = document.documentElement, s = ball.offsetWidth, wish = { x: ball.offsetLeft, y: ball.offsetTop }, left = ball.classList.contains('left');
  const here = LT.here().split('?')[0] + (root.hasAttribute('data-pb-open') ? ' book' : '');      // 다른 화면이나 편 그림책에서는 새로 고른다
  if (!s) return null;
  const low = Math.min(wish.y, bottom - s - 8), top = Math.max(64, innerHeight * 0.3), rows = [];
  for (let y = low; y >= top; y -= 12) rows.push(y);
  const tries = [...(spot?.here === here ? [[spot.x, spot.y, spot.s]] : []), [wish.x, wish.y, s]];
  for (const size of [s, SMALL]) for (const x of [left ? wish.x : wish.x + s - size, left ? root.clientWidth - size - 10 : 10]) for (const y of rows) tries.push([x, y + s - size, size]);
  const go = tries.find((t) => vacant(...t, players)); if (!go) return null;
  const [x, y, size] = go;
  if (x !== wish.x || y !== wish.y || size !== s) ball.style.cssText = 'left:' + x + 'px;top:' + y + 'px;right:auto;bottom:auto;width:' + size + 'px;height:' + size + 'px';
  return { here, x, y, s: size };
}
