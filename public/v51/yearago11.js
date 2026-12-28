// 나의 공간의 "1년 전 오늘"(디자인 11판 tidy.js 의 YearAgo). 다른 해의 오늘과 같은 날짜가 있는 날에만 받는다.
const { el, button } = LT, css = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: import.meta.resolve('/v51/yearago11.css') });
export const ready = new Promise((ok) => { css.onload = css.onerror = ok; document.head.append(css); });
const end = (w, a, b = '') => { const c = w.charCodeAt(w.length - 1) - 44032; return w + (c >= 0 && c < 11172 && c % 28 ? a : b); };
export function draw({ rows, y, say, go, tongue, ko, againRow, againTitle, againBody }) {
  // 같은 트리의 같은 날은 카드 하나: 그날 적은 말이 있는 순간이 먼저
  const seen=new Map;for(const r of rows){const k=r.t.key+' '+r.year,had=seen.get(k);if(!had||!say(had.m)&&say(r.m))seen.set(k,r)}
  const got=[...seen.values()].sort((a,b)=>b.year-a.year).slice(0,3),ago=r=>y-r.year;
  againRow.hidden=!got.length;againTitle.textContent=got.length&&ko?ago(got[0])+'년 전 오늘':T('thatDayAgain');
  againBody.replaceChildren(...got.map((r,i)=>{
    const {t,m}=r,b=button('yaCard'+(i?'':' first'),'',()=>go(t,m)),p=LT.pic(el('img'),m,!i),x=el('span'),word=say(m),who=ko?People.wide(m,t)[0]:'',day=new Date(m.at).toLocaleDateString(tongue,{year:'numeric',month:'long',day:'numeric'});p.alt='';
    x.append(el('small','',(ko&&i&&ago(r)!==ago(got[0])?ago(r)+'년 전 · ':'')+day),el('b','',word?'“'+word.slice(0,70)+'”':who?end(People.name(who).split(' ').at(-1),'이')+'에게 멈춘 날':LT.line(m)||t.name),el('em','',t.name));b.append(p,x);return b
  }))
}
