'use strict';
// #3063: 공유할 때 함께 가는 한마디. 받은 사람이 눌러 볼 까닭을 글로 준다(전에는 이름만 갔다).
// 글은 한국어 사전에만 있어 한국어 화면에서만 나온다. 메모 · 회원 이름 · 내 순간에 붙인 말은 넣지 않는다.
const Invite=(()=>{
 const ASKED=['whothis','first','cup','kin','binge','yeo','laugh','v','past','talk','stop','relay'];
 const ko=()=>Lang.now==='ko',row=$('shareLine'),text=$('shareText');
 let list=[],at=0,mine=false;
 // 해 본 결과가 있으면 그것이 첫마디다.
 function did(id,play){
  const res=String(play?.result||''),n=(res.match(/\d+/g)||[]).map(Number);if(!res)return '';
  if(id==='laugh')return n.length?T('playDid.laugh',n[0]):T('playDid.laughAll');
  if(id==='v'&&n.length>1)return T('playDid.v',{a:n[0],b:n[1]});
  if(id==='binge'&&n.length)return T('playDid.binge',n[0]);
  if(id==='past'&&n.length&&/거슬러/.test(res))return T('playDid.past',n[0]);
  // 내 순간으로 한 월드컵의 이름은 내가 붙인 말이라 글에 싣지 않는다.
  if(id==='cup'){const lead=T(play.pack?'pk_myWin':'myType',{x:''});return !play.custom&&res.startsWith(lead)&&res.length>lead.length?T(play.pack?'playDid.cupPack':'playDid.cup',{x:res.slice(lead.length)}):T('playDid.cupMine')}
  return ''
 }
 function lines({play='',tree=null,done=null,story=null}){
  if(story)return story;
  if(play)return [did(play,tree?.play),...(ASKED.includes(play)?T(`playAsk.${play}`):T('playAsk.any')).split('|')].filter(Boolean);
  if(done?.days)return T('shareSay.done',{n:done.k,d:done.days}).split('|');
  const n=(tree?.moments||[]).filter(m=>!m.out).length;
  return (tree?.mine?T('shareSay.mine',n):T('shareSay.theirs')).split('|')
 }
 function fill(what){
  row.hidden=!ko();if(!ko()){list=[];text.value='';return}
  if(!$('share').open){mine=false;list=[]}
  const next=lines(what),same=next.join('|')===list.join('|');list=next;
  if(mine)return;if(!same)at=0;text.value=list[at]||''
 }
 const said=()=>ko()?text.value.replace(/\s+/g,' ').trim():'';
 let tell=()=>{};
 $('shareTurn').onclick=()=>{mine=false;at=(at+1)%Math.max(1,list.length);text.value=list[at]||'';tell()};
 text.addEventListener('input',()=>{mine=true;tell()});
 text.addEventListener('keydown',e=>{if(e.key!=='Escape')e.stopPropagation()});
 $('share').addEventListener('close',()=>{mine=false;list=[]});
 // 심지 않은 놀이를 부르는 주소: 놀이 이름과(뭐야, 이 사람?이면) 영상 구간만 담는다. 결과나 내 자료는 담지 않는다.
 const num=v=>Math.round((Number(v)||0)*10)/10;
 function link(play,m,pack=''){
  if(pack&&globalThis.Packs51)return Packs51.link(pack);      // #3180: 편은 편 주소로 — 받은 사람도 같은 편을 한다
  const q=new URLSearchParams({play});
  if(play==='whothis'&&m&&/^[\w-]{11}$/.test(String(m.id))&&num(m.end)>num(m.start)){q.set('v',m.id);q.set('a',num(m.start));q.set('b',num(m.end))}
  return location.origin+'/v51/door?'+q
 }
 function clip(q){
  const id=q.get('v')||'',a=Number(q.get('a')),b=Number(q.get('b'));
  if(q.get('play')!=='whothis'||!/^[\w-]{11}$/.test(id)||!q.get('b')||!(a>=0&&b>a&&b<=86400))return null;
  return {moments:[{id,momentKey:newKey(),start:a,hit:a,end:Math.min(b,a+8),whole:false,note:'',memo:'',vertical:false,videoTitle:''}]}
 }
 return {fill,said,link,clip,watch(f){tell=f}}
})();
