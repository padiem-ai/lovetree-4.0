// #1871 순간이 많은 트리: 화면 근처의 카드·가지만 DOM으로 둔다. DOM·상태를 모르는 작은 도우미만 둔다.
//
// 세계 좌표(레이아웃)와 화면 좌표의 관계는 tree.js 의 #world 변환과 같다: 화면 = 세계 × scale + (tx, ty).

export const WINDOW_CARD_LIMIT = 150; // 카드가 이 수를 넘는 트리만 창 방식(이하는 전부 그린다)
const MIN_VIEW_PX = 600;              // 작은 화면에서도 여분은 이만큼(화면 px)은 둔다
export const EDGE_PAD = 40;           // 그림자·가지 굵기·잎이 상자 밖으로 나가는 여유(세계 px)

/** 지금 화면이 덮는 세계 사각형과 여분(mx·my: 화면 한 장). */
export function viewRect({ tx, ty, scale }, w, h) {
  const k = 1 / scale;
  const x0 = -tx * k, y0 = -ty * k;
  return { x0, y0, x1: x0 + w * k, y1: y0 + h * k, mx: Math.max(w, MIN_VIEW_PX) * k, my: Math.max(h, MIN_VIEW_PX) * k };
}

/** 그릴 범위: 화면 + 사방으로 한 장씩. */
export const windowOf = (v) => ({ x0: v.x0 - v.mx, y0: v.y0 - v.my, x1: v.x1 + v.mx, y1: v.y1 + v.my });

/** 지난 맞춤 이후 화면이 여분의 절반보다 덜 움직였고 보이는 크기도 크게 안 바뀌었으면 다시 맞출 필요가 없다. */
export function stillInside(last, now) {
  if (!last) return false;
  const ratio = (now.x1 - now.x0) / (last.x1 - last.x0);
  if (!(ratio > 0.67 && ratio < 1.5)) return false;
  const hx = last.mx / 2, hy = last.my / 2;
  return now.x0 >= last.x0 - hx && now.x1 <= last.x1 + hx && now.y0 >= last.y0 - hy && now.y1 <= last.y1 + hy;
}

/** 상자({x,y,w,h}, 세계 좌표)가 그릴 범위와 겹치는가. */
export const hits = (r, win) => r.x + r.w + EDGE_PAD > win.x0 && r.x - EDGE_PAD < win.x1 && r.y + r.h + EDGE_PAD > win.y0 && r.y - EDGE_PAD < win.y1;

/** 가지 하나가 차지하는 세계 상자(부모 카드 위 ~ 자식 카드 아래, 가로는 두 중심 사이). */
export function edgeBox(e) {
  const x = Math.min(e.x0, e.x1), y = Math.min(e.y0, e.y1);
  return { x, y, w: Math.abs(e.x1 - e.x0), h: Math.max(e.y0, e.y1 + (e.rise || 0)) - y };
}

/**
 * container 의 자식을 items(늘 같은 전체 순서로 걸러 낸 목록)와 맞춘다.
 * store: key → 노드 배열. 목록에 없는 것은 떼고, 새 것은 create(item)으로 만들어 앞 항목 바로 뒤에 끼운다
 * (남은 노드는 늘 전체 순서이므로 순서가 유지된다). 이미 있는 노드는 그대로 둔다.
 */
export function syncOrdered(container, items, keyOf, store, create) {
  const want = new Set();
  for (const item of items) want.add(keyOf(item));
  for (const [key, nodes] of store) {
    if (want.has(key)) continue;
    for (const n of nodes) n.remove();
    store.delete(key);
  }
  let prev = null;
  for (const item of items) {
    const key = keyOf(item);
    let nodes = store.get(key);
    if (!nodes) {
      nodes = create(item);
      store.set(key, nodes);
      for (const n of nodes) {
        container.insertBefore(n, prev ? prev.nextSibling : container.firstChild);
        prev = n;
      }
    } else if (nodes.length) prev = nodes[nodes.length - 1];
  }
}
