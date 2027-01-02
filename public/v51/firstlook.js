// "처음이지?"(디자인 11판의 firstlook.js): 처음 온 사람에게 무엇이 몇 가지 있는지 열두 칸으로 먼저 보여 준다. 누르면 그 모양이 카드 안에서 움직이고, [해 보기]로 바로 간다.
//   수는 적어 두지 않고 여는 때에 실제로 있는 것을 센다. 친구 고르기(welcome.js)가 끝난 뒤 홈에서 한 번 나오고(taste.js 의 first), 도움말에서 다시 연다. 열 때 받는다. 말은 한국어뿐이라 한국어 화면에서만 연다.
const { el, button } = LT, d = el('dialog'); d.id = 'firstLook'; d.setAttribute('aria-label', '처음이지? 이런 걸 할 수 있어'); document.body.append(d);
const css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/firstlook.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
let C = [], resume = null;
const R=(x,y,w,h,r,c,k='')=>'<rect class="'+k+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+c+'"/>',V=(x,y,w,h)=>R(x,y,w,h,7,'#2c2a33')+'<path d="M'+(x+w/2-6)+' '+(y+h/2-8)+'v16l13-8z" fill="#fff"/>',svg=s=>'<svg viewBox="0 0 320 180" aria-hidden="true">'+s+'</svg>',P=['#ffcf4a','#ff9dbb','#9ad6ff','#c9b6ff','#baf0a0','#ffb98a'];
const ART={
 tree:()=>svg('<path d="M160 172C158 130 162 112 160 92M160 132C130 118 104 108 84 84M160 124c34-12 58-20 78-46M160 100C146 76 132 62 118 42M160 98c12-24 28-36 44-56" fill="none" stroke="#b98a5e" stroke-width="5" stroke-linecap="round"/>'+[[60,58],[214,50],[96,16],[182,14],[138,64]].map(([x,y],i)=>'<g class="flPop" style="--i:'+i+'">'+R(x,y,46,32,9,P[i])+'</g>').join('')),
 say:()=>svg('<g class="flSwap"><g>'+R(70,34,180,110,6,'#ffe98f')+'<path d="M92 66h120M92 88h136M92 110h80" stroke="#8d7a35" stroke-width="6" stroke-linecap="round"/></g><g>'+R(46,66,228,50,12,'#0b0912')+'<path d="M70 91h180" stroke="#ff9f5a" stroke-width="9" stroke-linecap="round" stroke-dasharray="2 14"/></g><g><text x="160" y="108" text-anchor="middle" font-size="44" font-weight="900" fill="#ffdf4a" stroke="#23211c" stroke-width="7" paint-order="stroke" font-family="Pretendard Variable,Pretendard,sans-serif">심장 멈춤</text></g></g>'),
 close:()=>svg(V(70,14,180,102)+'<g class="flCut">'+[0,1,2,3].map(i=>R(50+i*56,130,52,34,9,P[i])).join('')+'</g>'),
 eye:()=>svg('<g class="flSwap">'+['선수의 눈','중계석','관중석'].map((t,i)=>'<g>'+R(50,14,220,124,12,['#355e3b','#334a6b','#5b3f63'][i])+'<circle cx="'+[200,160,120][i]+'" cy="'+[96,80,60][i]+'" r="'+[17,9,6][i]+'" fill="#fff"/><text x="160" y="164" text-anchor="middle" font-size="17" font-weight="760" fill="currentColor" font-family="Pretendard Variable,Pretendard,sans-serif">'+t+'</text></g>').join('')+'</g>'),
 dance:()=>svg('<g class="flBeat"><circle cx="100" cy="44" r="15" fill="#2c2a33"/><path d="M100 60v48M100 72 72 50M100 72l30-14M100 108l-20 44M100 108l24 40" stroke="#2c2a33" stroke-width="9" stroke-linecap="round" fill="none"/></g><g class="flBeat"><circle cx="222" cy="42" r="21" fill="#ffcf4a"/><path d="M222 62v46M222 74l-28-24M222 74l30-14M222 108l-20 42M222 108l24 40" stroke="#ff9dbb" stroke-width="12" stroke-linecap="round" fill="none"/></g>'),
 talk:()=>svg(V(80,10,160,90)+'<g class="flSay">'+[[60,112,110],[150,136,116],[74,158,90]].map(([x,y,w],i)=>'<g style="--i:'+i+'">'+R(x,y,w,17,8.5,P[i+1])+'</g>').join('')+'</g>'),
 book:()=>svg('<g>'+R(60,26,98,128,6,'#fffdf5')+R(162,26,98,128,6,'#fffdf5')+'<g class="flPage">'+R(162,26,98,128,6,'#ffe98f')+'</g>'+R(74,40,70,44,5,'#9ad6ff')+'<path d="M74 100h70M74 116h52" stroke="#cbb98f" stroke-width="5" stroke-linecap="round"/></g>'),
 plays:()=>svg(R(34,34,104,112,14,P[1])+R(182,34,104,112,14,P[2])+'<circle cx="86" cy="76" r="20" fill="#fff"/><path d="M54 130c4-24 60-24 64 0z" fill="#fff"/><circle cx="234" cy="76" r="20" fill="#fff"/><path d="M202 130c4-24 60-24 64 0z" fill="#fff"/><g class="flBeat"><circle cx="160" cy="90" r="29" fill="#2c2a33"/><text x="160" y="99" text-anchor="middle" font-size="24" font-weight="850" fill="#ffdf4a" font-family="Pretendard Variable,Pretendard,sans-serif">VS</text></g>'),
 split:()=>svg('<g class="flSwap">'+[[[50,40,106,100],[164,40,106,100]],[[42,46,74,88],[123,46,74,88],[204,46,74,88]],[[64,18,92,68],[164,18,92,68],[64,94,92,68],[164,94,92,68]]].map(l=>'<g>'+l.map(([x,y,w,h],i)=>R(x,y,w,h,9,P[i])+'<path d="M'+(x+w/2-6)+' '+(y+h/2-9)+'v18l15-9z" fill="#fff"/>').join('')+'</g>').join('')+'</g>'),
 ticket:()=>svg('<path d="M46 44h150v92H46a0 0 0 0 1 0 0V106a16 16 0 0 0 0-32z" fill="#2c2a33"/><path d="M70 74h78M70 94h98M70 114h52" stroke="#ffdf4a" stroke-width="7" stroke-linecap="round"/><g class="flBeat"><path d="M210 40l66 8-3 28a16 16 0 0 0-3 30l-3 28-66-8z" fill="#ff9dbb"/><path d="M228 66l28 3M225 90l26 3" stroke="#fff" stroke-width="7" stroke-linecap="round"/></g>'),
 crew:()=>svg([[86,'#ffcf4a'],[160,'#baf0a0'],[234,'#c9b6ff']].map(([x,c],i)=>'<g class="flPop" style="--i:'+i+'">'+R(x-25,18,50,34,8,P[(i+1)%6])+'<circle cx="'+x+'" cy="112" r="33" fill="'+c+'"/><path d="M'+x+' 80c4-16 18-20 28-16-2 12-14 20-28 16z" fill="#4d9a3f"/><circle cx="'+(x-11)+'" cy="108" r="4.5" fill="#2c2a33"/><circle cx="'+(x+11)+'" cy="108" r="4.5" fill="#2c2a33"/><path d="M'+(x-7)+' 120q7 7 14 0" stroke="#2c2a33" stroke-width="3.5" fill="none" stroke-linecap="round"/></g>').join('')),
 show:()=>svg('<g class="flSwap">'+['#fffdf5','#28483a','#c9b6ff'].map((c,i)=>'<g>'+R(50,20,220,140,10,c)+R(70,44,86,92,6,'#2c2a33')+'<path d="M174 62h74M174 84h60M174 106h40" stroke="'+(i===1?'#fff':'#6d685c')+'" stroke-width="7" stroke-linecap="round"/></g>').join('')+'</g>')};
// 나란히 보기의 예시: 같은 노래를 네 사람 앞에서 찍은 넷
const FOUR = ['wh5-sAwOX2s', 'LDWjHK9Ipko', 'cIgo0kujoO8', '__D5b9Iifg4'];
const TOPS = 4;      // 놀이 칸의 맨 위 넷(limone/plays.js 의 tops): 이름 가리고 보기 · 말 놀이 둘 · 뮤비 맞히기
async function cards() {
  const [near, look, book, mine, show, play] = await Promise.all([fetch(import.meta.resolve('/v51/vip/count.json')).then((r) => (r.ok ? r.json() : null)).catch(() => null), import('/v51/look12.js'), import('/v51/storylook.mjs'), import('/v51/mine11.js'), import('/v51/show11-words.js'), import('/v51/limone/playcard.js')]);
  const shapes = Object.entries(SHAPES).filter(([id, s]) => s && id !== 'shorts' && !s.only).length, looks = look.VIEW.reduce((n, v) => n + look.KIND[v].length, 0), go = (u) => () => { shut(); LT.go(u); }, out = (u) => () => { try { sessionStorage.setItem('lt72.vipFrom', '/'); } catch { /* 돌아올 자리는 없어도 된다 */ } location.assign(u); };
  // 네 칸씩 세 줄. 모든 카드에 수가 있어야 글자 줄이 맞는다
  return [['tree', shapes, '트리 템플릿', '같은 순간도 나무, 달력, 그림책, LP판으로 바꿔 볼 수 있어', go('/play'), '#fff0ae', '가지'],
    ['say', looks, '속마음 꾸미기', '포스트잇, 편지지, 전광판, 예능 자막으로 내 마음을 적어', go('/moments'), '#ffd9e5', '가지'],
    ['talk', TalkWay.WAYS.length, '댓글 보기', '안 보기, 쌓이게, 흐르게, 전체 보기', go('/moments'), '#e6dcff', '가지'],
    ['plays', play.cats.flatMap((c) => c.ids).length + TOPS, '놀이', '취향 월드컵, 대사 맞히기, 뮤비 맞히기. 친구에게 보내서 같이 놀아', go('/play'), '#dff5d2', '가지'],
    ['close', near?.다가가기 || '', '다가가기 공연', '노래는 그대로, 카메라만 바꿔. 고른 순서는 내 방송으로 남아', out('/v51/vip/?list=1'), '#d9ebff', '개'],
    ['eye', near?.이해하기 || '', '이해하기 장면', '한 골을 선수의 눈, 중계, 관중석에서 봐', out('/v51/vip/?list=sport'), '#dff5d2', '개'],
    ['dance', mine.ROOMS.length, '따라 하기 무대', '춤 영상 링크를 넣으면 캐릭터가 그대로 따라 춰. 연습실도 콘서트장도 있어', out('/v51/dance/'), '#ffe3cf', '곳'],
    ['split', FOUR.length, '나란히 보기', '둘, 셋, 네 명까지 한 화면에. 노래의 같은 초에 맞춰서 나와', out('/v51/vip/split/?v=' + FOUR.join(',') + '&t=13'), '#fff0ae', '칸까지'],
    ['ticket', mine.PAPERS.length, '티켓 종이', '공연마다 티켓을 끊어. 티켓북에 모이고, 감상도 적어', out('/v51/vip/?list=1'), '#ffd9e5', '가지'],
    ['crew', TASTE_DATA.friends.length, '에이전트 친구', '말만 하면 레몬 친구들이 영상을 찾아서 나무에 달아 줘', out('/v51/agent/'), '#dff5d2', '명'],
    ['book', book.LOOKS.length, '이야기책', '내가 멈춘 순간이 한 권의 책이 돼', () => { shut(); Storybook.weave(); }, '#ffe3cf', '가지'],
    ['show', show.INKS.length, '최애 발표회', '왜 좋아하는지 친구들 앞에서 넘겨 보여', go('/play'), '#d9ebff', '가지']].map(([id, n, t, s, f, c, u]) => ({ id, n, t, s, f, c, u }));
}
const shut = () => { if (d.open) d.close(); }, face = () => { const i = el('img', 'flFace'); i.src = LT.lemon(Brand.now || 'wave'); i.alt = ''; return i; };
const svgOf = (n, id) => { n.innerHTML = ART[id](); return n; }, focus = (q) => d.querySelector(q)?.focus({ preventScroll: true });
function grid(from = -1) {
  const h = el('header'), b = el('p', 'flSay'), g = el('div', 'flGrid'), f = el('footer'); b.append('처음이지?', el('br'), '이런 걸 할 수 있어'); h.append(face(), b, button('flX', '✕', shut, T('close')));
  g.append(...C.map((c, i) => { const x = button('flCard', '', () => one(i)), s = el('span'); x.style.setProperty('--c', c.c); s.append(el('b', '', c.n ? (+c.n).toLocaleString() : '\u00a0'), el('strong', '', c.t)); x.append(svgOf(el('i'), c.id), s); return x; }));
  f.append(button('line', '바로 시작하기', shut), button('yes', '하나씩 눈으로 보기', () => one(0))); d.replaceChildren(h, g, f); g.scrollTop = 0; if (from >= 0) g.children[from]?.focus();
}
function one(i) {
  const c = C[i], h = el('header'), dots = el('span', 'flDots'), big = svgOf(el('div', 'flBig'), c.id), t = el('h2'), f = el('footer'); dots.append(...C.map((_, k) => el('i', k === i ? 'on' : ''))); dots.setAttribute('role', 'img'); dots.ariaLabel = (i + 1) + ' / ' + C.length;
  h.append(button('flX back', '‹', () => grid(i), '모두 보기'), dots, button('flX', '✕', shut, T('close'))); big.style.setProperty('--c', c.c); t.append(c.t, ...(c.n ? [' ', el('b', '', c.n + c.u)] : []));
  f.append(button('line', '해 보기', c.f), i < C.length - 1 ? button('yes', '다음', () => one(i + 1)) : button('yes', '시작하기', shut)); d.replaceChildren(h, big, t, el('p', 'flWhy', c.s), f); focus('footer .yes');
}
d.addEventListener('click', (e) => { if (e.target === d) shut(); });
d.addEventListener('close', () => { d.replaceChildren(); const r = resume; resume = null; r?.(); });
addEventListener('popstate', shut);
// ok: 저절로 열 때, 다 세고 나서도 열어도 되는지 한 번 더 묻는다. 열었으면 true
export async function open(ok = () => true) {
  const got = await cards(); if (d.open || !ok()) return false;
  C = got; resume = globalThis.Limo51?.hush() || null; grid(); d.showModal(); focus('footer .yes'); return true;
}
