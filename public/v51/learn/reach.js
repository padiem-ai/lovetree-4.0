// 즐기는 법의 도움 함수(디자인 11판 learn.js): 짚을 단추를 찾고, 보이는지 보고, 걸음이 함께 쓰는 일을 한다.
export const now = { id: '', at: -1 };      // 지금 단원과 걸음(learn.js 가 적는다)
export const app = () => typeof LT !== 'undefined' && typeof LT.here === 'function', ph = () => innerWidth <= 760, who = () => app() && !!Store.nick, $ = (id) => document.getElementById(id);
export const get = (k, d) => { try { return JSON.parse(localStorage.getItem('lt72.learn.' + k)) ?? d; } catch { return d; } };
export const put = (k, v) => { try { localStorage.setItem('lt72.learn.' + k, JSON.stringify(v)); } catch { /* 저장이 막힌 브라우저 */ } };
export const flag = (k, v) => { try { if (v === undefined) return sessionStorage.getItem('lt72.' + k); if (v === null) sessionStorage.removeItem('lt72.' + k); else sessionStorage.setItem('lt72.' + k, v); } catch { /* 저장이 막힌 브라우저 */ } return null; };
// 체험은 다른 문서라 걸음 수가 어디서나 같아야 한다: 손님인지는 앱에서 본 것을 이어 쓴다
export const guest = () => { if (!app()) return flag('learnG') === '1'; const g = !Store.nick; flag('learnG', g ? '1' : '0'); return g; };
// 문서와 그 안의 그늘(shadow)까지
const roots = () => { const o = [document]; for (let i = 0; i < o.length; i++) for (const n of o[i].querySelectorAll(i ? '*' : '#door,#arcade,#plays,#plays *,#treeShape,#treeShape *')) if (n.shadowRoot) o.push(n.shadowRoot); return o; };
export const all = (q) => roots().flatMap((r) => [...r.querySelectorAll(q)]);
export const show = (n) => { if (!n || !n.getClientRects().length) return false; const r = n.getBoundingClientRect(); return r.width > 4 && r.height > 4 && getComputedStyle(n).visibility !== 'hidden'; };
export const inView = (n) => { const r = n.getBoundingClientRect(); return r.top > 40 && r.bottom < innerHeight - 60 && r.left > 0 && r.right < innerWidth; };
export const inView2 = (n) => { const r = n.getBoundingClientRect(); return r.left > 0 && r.right < innerWidth; };
export const vis = (q) => all(q).find(show) || null;
export const text = (n) => n.textContent.trim(), said = (n) => (n.ariaLabel || '') + text(n);
export const textish = (q, t) => () => all(q).find((n) => show(n) && text(n).startsWith(t));
export const textOf = (q, t) => () => all(q).find((n) => show(n) && text(n) === t);
// 볼 때마다 다른 가수의 공연으로 보여 준다. 티켓의 속은 가까이 와야 그려지므로 글이 아니라 공연 자료로 고른다
export const concert = () => { const S = window.VIPL9?.shows() || [], l = all('#tkList .tk').map((n, i) => [n, S[i]]).filter(([n, w]) => w && show(n) && !window.VTicket?.has(w.key)), g = l.filter(([, w]) => w.list.filter((x) => x.자리 !== '전체').length > 4), use = (g.length ? g : l).slice(0, 8).map(([n]) => n); return use[get('turn', 0) % Math.max(1, use.length)] || vis('#tkList .tk'); };
export const turn = () => put('turn', (get('turn', 0) + 1) % 997);
export const again = (ok, ms = 9000) => (n) => { const t = performance.now(), f = () => { if (ok() || performance.now() - t > ms) return; n.click(); setTimeout(f, 650); }; f(); };
export const fill = (n, v) => { Object.getOwnPropertyDescriptor(n.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype, 'value').set.call(n, v); n.dispatchEvent(new Event('input', { bubbles: true })); };
export const box = (q, v) => { const n = vis(q); if (n && n.value !== v) fill(n, v); };
// 연습 트리(practice.js)의 모양을 바꾼다. 어디에도 저장하지 않는다
export const EX = '/tree?g=ex', wear = (k) => () => { if (app() && TreePage.tree?.key === 'ex') TreePage.peek(k); };
export const tapPin = (n, type) => { n.setPointerCapture = () => {}; const r = n.getBoundingClientRect(), o = { bubbles: true, composed: true, pointerId: 9, button: 0, pointerType: type, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }; n.dispatchEvent(new PointerEvent('pointerdown', o)); n.dispatchEvent(new PointerEvent('pointerup', o)); };
export const sample = () => { const m = app() && SITE.trees[0].moments[0]; return m ? 'https://youtu.be/' + m.id + '?t=' + Math.floor(m.start) : ''; };
// 우리말로 세기: 한 가지, 열일곱 가지
export const count = (n) => { const one = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'], ten = ['', '열', '스물', '서른', '마흔', '쉰']; return n > 0 && n < 60 ? n === 20 ? '스무' : ten[Math.floor(n / 10)] + one[n % 10] : String(n); };
export const ko = () => (typeof Lang !== 'undefined' ? Lang.now : document.documentElement.lang.slice(0, 2)) === 'ko';
export const outside = (g) => /^\/v51\/(vip|dance|agent|pal|guess)\//.test(g);      // 앱과 다른 문서
export const here = () => app() ? LT.here() : location.pathname + location.search;
export const page = () => { const p = location.pathname, q = location.search, a = app() ? LT.here().split('?')[0] : ''; return /\/vip\/onair/.test(p) ? 'onair' : /\/vip\/edit/.test(p) ? 'edit' : /\/vip\/split/.test(p) ? 'split' : p.startsWith('/v51/pal') ? 'say' : p.startsWith('/v51/guess') ? 'mv' : p.startsWith('/v51/vip') ? document.body.dataset.room === 'sport' || /list=sport/.test(q) ? 'eyes' : /door=love/.test(q) ? 'blind' : 'vip' : p.startsWith('/v51/dance') ? 'dance' : p.startsWith('/v51/agent') ? 'crew' : a === '/find' ? 'find' : a === '/moments' || a === '/reel' ? 'moments' : a === '/trees' || a === '/tree' || a === '/new' ? 'tree' : a === '/lovees' ? 'lovees' : a.startsWith('/play') ? /c=cam/.test(q) ? 'near' : 'plays' : a === '/space' ? 'space' : 'menu'; };
