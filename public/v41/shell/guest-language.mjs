// #3075: 4.1 첫 화면의 손님 언어 고르기 — 넓은 화면은 머리줄 단추(#guest-lang)와 여섯 언어 판, 좁은 화면은 ☰ 메뉴 안 묶음.
// 설정 창(shell/settings.mjs)과 같은 목록·같은 저장 길(display-lang-choices.mjs)을 쓴다.
import {t,getLang} from '../i18n/index.mjs';
import {paintDisplayLangChoices} from '../display-lang-choices.mjs';

export function createGuestLanguage(ctx){
 let mounted=false;
 function mount(){
  if(mounted)return;
  const actions=document.querySelector('.app-header .header-actions');
  if(!actions)return;
  mounted=true;
  let btn=document.getElementById('guest-lang');
  if(!btn){
   btn=document.createElement('button');btn.type='button';btn.id='guest-lang';btn.className='guest-lang';
   btn.setAttribute('aria-haspopup','dialog');btn.setAttribute('aria-controls','guest-lang-panel');btn.setAttribute('aria-expanded','false');
   const theme=document.getElementById('theme-toggle');
   if(theme&&theme.parentElement===actions)actions.insertBefore(btn,theme);else actions.append(btn);
  }
  let panel=document.getElementById('guest-lang-panel');
  if(!panel){
   panel=document.createElement('div');panel.id='guest-lang-panel';panel.className='guest-lang-panel';panel.setAttribute('role','dialog');panel.hidden=true;
   const box=document.createElement('div');box.id='guest-lang-choices';box.className='guest-lang-choices';box.setAttribute('role','radiogroup');
   panel.append(box);document.body.append(panel);
  }
  const box=panel.querySelector('#guest-lang-choices');
  const label=()=>t('settings.displayLang');
  const paint=()=>{
   const cur=getLang();
   btn.textContent=cur.toUpperCase();btn.lang=cur;btn.setAttribute('aria-label',label());btn.title=label();panel.setAttribute('aria-label',label());
   box.setAttribute('aria-label',label());
   paintDisplayLangChoices(box);
   for(const b of box.querySelectorAll('[data-display-lang]'))b.title=b.textContent;
  };
  const close=()=>{if(panel.hidden)return;panel.hidden=true;btn.setAttribute('aria-expanded','false')};
  const open=()=>{
   paint();panel.hidden=false;btn.setAttribute('aria-expanded','true');
   const r=btn.getBoundingClientRect();
   panel.style.top=Math.round(r.bottom+8)+'px';panel.style.right=Math.max(12,Math.round(innerWidth-r.right))+'px';
   panel.querySelector('[data-display-lang]')?.focus?.({preventScroll:true});
  };
  btn.addEventListener('click',e=>{e.stopPropagation();panel.hidden?open():close()});
  document.addEventListener('click',e=>{if(panel.hidden)return;if(!panel.contains(e.target)&&!btn.contains(e.target))close()});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!panel.hidden){close();btn.focus({preventScroll:true})}});
  paint();
 }
 return {mount};
}
