// #3075: 화면 언어 고르기 한 벌 — 설정 창과 4.1 첫 화면(손님) 언어 고르기가 같은 목록·같은 저장 길을 쓴다.
import {getLang,setDisplayLang} from './i18n/index.mjs';

export const DISPLAY_LANGS=[['ko','한국어'],['en','English'],['ja','日本語'],['es','Español'],['pt','Português'],['th','ไทย']];

// 고르면 기기에 저장하고 셸·프레임을 그 언어로 다시 그린다. 이미 그 언어로 저장돼 있으면 아무것도 하지 않는다.
export function chooseDisplayLang(code){
 let settled=false;
 try{
  const query=new URLSearchParams(location.search).has('lang')||!!sessionStorage.getItem('lt41.lang.query');
  settled=!query&&getLang()===code&&localStorage.getItem('lt41.lang')===code&&localStorage.getItem('lt72.lang')===code;
 }catch{}
 if(settled)return false;
 setDisplayLang(code);location.reload();return true;
}

export function displayLangButton(code,label,{className=''}={}){
 const b=document.createElement('button');b.type='button';if(className)b.className=className;
 b.setAttribute('role','radio');b.lang=code;b.dataset.displayLang=code;b.textContent=label;b.setAttribute('aria-checked','false');
 b.onclick=()=>chooseDisplayLang(code);
 return b;
}

export function paintDisplayLangChoices(box){
 if(!box)return;
 if(!box.children.length)for(const[code,label]of DISPLAY_LANGS)box.append(displayLangButton(code,label));
 const cur=getLang();
 for(const b of box.querySelectorAll('[data-display-lang]'))b.setAttribute('aria-checked',String(b.dataset.displayLang===cur));
}
