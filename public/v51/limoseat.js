// #3376 11판의 가장자리 자리와 반쯤 숨기기. 보이는 누름 칸은 44px을 남긴다.
const SMALL = 44, EDGE = 6;
export const SPOTS = [[1,.80],[1,.52],[0,.66],[1,.34],[0,.42]];
const where = () => LT.here().split('?')[0] + (document.documentElement.hasAttribute('data-pb-open') ? ' book' : '');
export function paint(ball, at) {
  ball.classList.toggle('left', at.left); ball.classList.toggle('peek9', !!at.peek);
  ball.style.cssText = 'left:' + at.x + 'px;top:' + at.y + 'px;right:auto;bottom:auto;width:' + at.s + 'px;height:' + (at.h || at.s) + 'px';
  if (at.peek) {
    // 11판 phone10.css 213행의 58%만큼 그림을 옮기고 단추의 누름 칸은 화면 안에 둔다.
    const imgX = at.left ? 10 - at.base * .58 : document.documentElement.clientWidth - at.base * .42 - 10;
    ball.style.setProperty('--peek-size', at.base + 'px'); ball.style.setProperty('--peek-left', imgX - at.x + 'px');
  }
}
export function pick({ ball, spot, players, bottom, vacant, clear9, edgeFree, near = false, force = false, saved = false }) {
  const root = document.documentElement, here = where(), same = spot?.here === here, s = force && same ? spot.base || spot.s : ball.offsetWidth;
  if (!s) return null;
  const left = ball.classList.contains('left'), wish = { x: ball.offsetLeft, y: ball.offsetTop };
  const anchor = same && (!saved || force) ? spot.anchor : { ...wish, s, left };
  const a = anchor || { ...wish, s, left }, size = a.s || s;
  const tuck = (p) => {
    const x = p.left ? EDGE : root.clientWidth - SMALL - EDGE, y0 = Math.min(p.y, bottom - size - EDGE), ys=[y0];
    if(near) for(let d=8;d<=96;d+=8)ys.push(y0-d,y0+d);
    const y=ys.find(v=>edgeFree(x,v,size,players,p.left));
    if(y===undefined)return null;
    return { here, x, y, s: SMALL, h: size, base: size, left: p.left, peek: true, anchor: p };
  };
  if (force) { const r = tuck(a); if (r) paint(ball, r); return r; }
  const full = (x,y,s) => vacant(x,y,s,players) && clear9(x,y,s);
  const face = (x,y,s) => ({ here, x, y, s, base:s, left:x+s/2<innerWidth/2, anchor:{x,y,s,left:x+s/2<innerWidth/2} });
  // 앉던 자리가 비면 나온다. 가려졌으면 그 가장자리로 숨는다.
  let at = full(a.x,a.y,size) ? face(a.x,a.y,size) : tuck(a);
  if (!at) {
    // 가장자리도 단추나 재생기라면 기존의 안전한 빈자리 탐색을 그대로 쓴다.
    const low = Math.min(wish.y, bottom - s - 8), top = Math.max(64, innerHeight * .3), rows = [];
    for (let y=low;y>=top;y-=12) rows.push(y);
    const tries = [[wish.x,wish.y,s]];
    for (const n of [s,SMALL]) for (const x of [left?wish.x:wish.x+s-n,left?root.clientWidth-n-10:10]) for (const y of rows) tries.push([x,y+s-n,n]);
    const go=tries.find(t=>vacant(...t,players)); if(go) at=face(...go);
  }
  if (at) paint(ball, at);
  return at || null;
}
export function walkTo(x,y,s) { const left=x+s/2<innerWidth/2; return {here:where(),x,y,s,base:s,left,anchor:{x,y,s,left}}; }
