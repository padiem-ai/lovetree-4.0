// 정해진 시간만 기다리지 않고 화면 상태(자리·크기·값)가 이어진 프레임 동안 바뀌지 않을 때까지 기다린다.
// v73 시험의 still 과 같은 생각을 여러 화면 시험이 함께 쓰도록 한곳에 둔다.
export async function settle(p, read, arg = null, { label = '자리', timeout = 15000, frames = 9, tolerance = 1 } = {}) {
  await p.evaluate(() => { window.__steady2840 = null; });
  await p.waitForFunction(({ code, arg, frames, tolerance }) => {
    let value;
    try { value = (new Function('arg', 'return (' + code + ')(arg)'))(arg); } catch { window.__steady2840 = null; return false; }
    if (value == null) { window.__steady2840 = null; return false; }
    const raw = typeof value === 'object' && !Array.isArray(value) ? Object.values(value) : value;
    const nums = [raw].flat(Infinity).map(Number);
    if (!nums.length || nums.some((n) => !Number.isFinite(n))) { window.__steady2840 = null; return false; }
    const was = window.__steady2840;
    const same = !!was && was.at.length === nums.length && nums.every((n, i) => Math.abs(n - was.at[i]) < tolerance);
    window.__steady2840 = { at: nums, n: same ? was.n + 1 : 0 };
    return window.__steady2840.n >= frames;
  }, { code: read.toString(), arg, frames, tolerance }, { timeout }).catch((e) => { throw new Error(label + ': ' + e.message); });
}

// root 안(없으면 문서)의 선택자마다 요소들의 자리(왼쪽·위·너비·높이)가 이어진 프레임 동안 그대로일 때까지 기다린다.
// root 가 그림자 뿌리를 가진 요소('#door', '#arcade', '#treeShape .limeBox')면 그 그림자 안에서 찾는다.
export async function settleRects(p, selectors, { root = null, visible = false, label = '자리', timeout = 15000, frames = 9, tolerance = 1 } = {}) {
  const list = Array.isArray(selectors) ? selectors : [selectors];
  await p.evaluate(() => { window.__steady2840 = null; });
  await p.waitForFunction(({ root, list, visible, frames, tolerance }) => {
    const host = root ? document.querySelector(root) : document;
    if (!host) return false;
    const scope = host.shadowRoot || host;
    const out = [];
    for (const sel of list) {
      const els = [...scope.querySelectorAll(sel)];
      const picked = visible ? els.filter((e) => e.getClientRects().length > 0 && !e.closest('[hidden]')) : els;
      for (const e of picked) { const r = e.getBoundingClientRect(); out.push(r.left, r.top, r.width, r.height); }
    }
    if (!out.length || out.some((n) => !Number.isFinite(n))) { window.__steady2840 = null; return false; }
    const was = window.__steady2840;
    const same = !!was && was.at.length === out.length && out.every((n, i) => Math.abs(n - was.at[i]) < tolerance);
    window.__steady2840 = { at: out, n: same ? was.n + 1 : 0 };
    return window.__steady2840.n >= frames;
  }, { root, list, visible, frames, tolerance }, { timeout }).catch((e) => { throw new Error(label + ': ' + e.message); });
}

// v73 의 still 과 같은 본보기: 그림자 안 요소 하나의 자리가 아홉 장 동안 바뀌지 않을 때까지(center 면 판 가운데 근처인 동안).
export async function still(p, sel, label, { root = '#treeShape .limeBox', nth = 0, center = false, timeout = 15000 } = {}) {
  await p.evaluate(() => { window.__still = null; });
  await p.waitForFunction(({ root, sel, nth, center }) => {
    const host = document.querySelector(root), scope = host?.shadowRoot || host || document;
    const el = scope.querySelectorAll(sel)[nth];
    if (!el) return false;
    const b = el.getBoundingClientRect(), was = window.__still, now = [b.left, b.top, b.width, b.height];
    let near = true;
    if (center) {
      const area = scope.querySelector('.canvas')?.getBoundingClientRect();
      if (!area) return false;
      const y = scope.querySelector('.canvas').classList.contains('tight') ? 0.6 : 0.5;
      near = Math.hypot(b.left + b.width / 2 - area.left - area.width / 2, b.top + b.height / 2 - area.top - area.height * y) < Math.max(40, Math.min(area.width, area.height) * 0.08);
    }
    const same = near && !!was && now.every((v, i) => Math.abs(v - was.at[i]) < 1);
    window.__still = { at: now, n: same ? was.n + 1 : 0 };
    return window.__still.n >= 9;
  }, { root, sel, nth, center }, { timeout }).catch((e) => { throw new Error(label + ': ' + e.message); });
}
