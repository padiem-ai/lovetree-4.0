import {esc,photo} from './kit.js';
import {mount} from './common.js';
// #3000 묶음 C: 재생목록(2판 views/list.js). 지금 나오는 줄에 막대가 뛴다. 끝나면 다음 줄로 이어진다(트리 페이지의 이어 보기).
const time=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
export function draw(host,tree,o){mount(host,tree,o,'list',({rows,start,selected,items,slip,onAdd})=>'<ol>'+rows.map((m,i)=>{const k=start+i,on=k===selected;return '<li><button data-pick="'+k+'" aria-pressed="'+on+'"><span class="no">'+(on?'<i class="eq"><u></u><u></u><u></u></i>':k+1)+'</span><span class="thumb">'+photo(m)+'</span><span class="what">'+(on?'':'<b>'+esc(m.label||T('nthMoment',k+1))+'</b>')+'<small>'+esc(m.whole?(on?T('whole'):''):time(m.start)+' – '+time(m.end))+(m.videoTitle&&m.videoTitle!==m.label&&!on?'<u>'+(m.whole?'':' · ')+esc(m.videoTitle)+'</u>':'')+'</small></span></button>'+slip(m)+'</li>'}).join('')+(onAdd&&rows.length<30?'<li><button data-add class="more"><span class="no">+</span><span class="what"><b>'+T('saveMore')+'</b></span></button></li>':'')+'</ol>',()=>{
 const on=host.querySelector('[aria-pressed=true]'),box=host.querySelector('.canvas');if(on){const li=on.parentNode;box.scrollTop=li.offsetTop-box.clientHeight/2+li.offsetHeight/2}
})}
