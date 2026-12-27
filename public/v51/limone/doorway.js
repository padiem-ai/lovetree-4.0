// 받은 링크로 와서 트리를 끝까지 본 손님에게, 대문으로 이어지는 카드 하나(디자인 11판 doorway.js). 먼저 막지 않는다.
//   아직 대문을 안 본 손님에게만, 링크마다 한 번. 끝까지 봤을 때(lt-treedone) main.js 가 받는다.
import {DW} from './door-words.js';
const {el,button}=LT,KEY='lt72.doorway',here=()=>{const q=new URLSearchParams(location.search);return LT.here().split('?')[0]==='/tree'?q.get('t')||q.get('g')||'':''};
const said=()=>{try{const v=JSON.parse(sessionStorage.getItem(KEY)||'[]');return Array.isArray(v)?v:[]}catch{return []}};
const css=document.createElement('link');css.rel='stylesheet';css.href=import.meta.resolve('/v51/limone/doorway.css');
let box=null,watch=0,id='';
function off(){clearInterval(watch);box?.remove();box=null}
export async function show(){
 id=here();if(box||!id||Store.nick||readLocal('doorSeen')==='1'||said().includes(id))return;
 if(!css.isConnected)await new Promise(ok=>{css.onload=css.onerror=ok;document.head.append(css)});
 if(box||here()!==id||Store.nick||TreePage.playing||document.querySelector('dialog[open]'))return;      // 그새 다른 것을 보고 있으면 띄우지 않는다
 try{sessionStorage.setItem(KEY,JSON.stringify([...said(),id]))}catch{}
 const row=el('div','dwPals'),t=el('div','dwSay'),acts=el('div','dwActs');
 ['wave','heart','sleep','glasses','phones','laugh','rewind'].forEach((k,i)=>{const p=el('img');p.alt='';p.src=LT.lemon(k);p.style.setProperty('--i',i);row.append(p)});
 t.append(el('b','',DW('dwT')),el('p','',DW('dwS')));
 acts.append(button('dwGo',DW('dwGo'),()=>{off();LT.go('/door')}),button('dwAgain',DW('dwAgain'),()=>{off();const m=TreePage.tree?.moments.find(m=>!m.out);if(m)TreePage.play(m.momentKey)}));
 box=el('section','');box.id='doorway';box.setAttribute('aria-label',DW('look'));box.append(row,t,acts,button('dwX','✕',off,T('close')));document.body.append(box);
 // 다른 화면으로 가거나 로그인하면 거둔다
 watch=setInterval(()=>{if(here()!==id||Store.nick||TreePage.playing)off()},600)
}
