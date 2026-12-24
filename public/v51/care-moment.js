'use strict';
// #3115 담은 순간 고치기: 제목 · 한마디 · 날짜 · 꼬리표. 4.1 문서의 그 칸만 바꾸고 나머지 칸(감정 · 이어진 까닭 · 링크 · 다시 남긴 마음 …)은 그대로 둔다.
(()=>{
  const {el,button}=LT,C=Care51,MOST=20,LONG=24,NAMES={title:'cr_title',note:'cr_note',date:'cr_date',keywords:'cr_tags'};
  const one=(t,id)=>t.moments.find(m=>m.id===id),read=id=>t=>{const m=one(t,id);if(!m)throw Object.assign(Error('404'),{status:404});return {title:m.title||'',note:m.note||'',date:m.date||'',keywords:Array.isArray(m.keywords)?m.keywords:[]}};
  const set=id=>(t,want,domain)=>{
    const m=one(t,id);Object.assign(m,want);
    if('title' in want||'note' in want)m.title=domain.suggestMomentTitle({title:m.title,note:'',url:m.url,mediaMetadata:m.mediaMetadata});      // #3115: 제목을 비우면 한마디가 아니라 영상 제목(없으면 주소 자동 제목)으로 채운다
    if(!m.keywords?.length)delete m.keywords;
    return t
  };
  // 꼬리표 칸: 적고 Enter(또는 쉼표)로 더하고 × 로 뺀다. 규칙은 4.1 과 같다(tags.mjs: 24자 · 20개 · 같은 말은 하나).
  function tagBox(first,tags){
    let rows=first.slice();const box=el('div','careTags'),list=el('ul'),input=el('input'),say=el('small','careNote'),add=button('line',T('cr_tagAdd'),()=>{put();input.focus()});add.type='button';
    input.type='text';input.id='careTag';input.autocomplete='off';input.enterKeyHint='done';input.placeholder=T('cr_tagHint');input.setAttribute('aria-label',T('cr_tags'));say.setAttribute('role','status');
    function put(){
      const words=input.value.split(/[,，]/).map(s=>s.trim().replace(/^#/,'')).filter(Boolean);if(!words.length)return true;
      const {tags:next,dropped}=tags.normalizeTags([...rows,...words]);rows=next;
      const long=dropped.filter(d=>d.reason==='length').map(d=>d.value);input.value=long.join(', ');
      say.textContent=long.length?T('cr_tagLong',LONG):dropped.some(d=>d.reason==='duplicate')?T('cr_tagSame'):dropped.length?T('cr_tagMany',MOST):'';paint();return !dropped.some(d=>d.reason!=='duplicate')
    }
    function paint(){list.replaceChildren(...rows.map(x=>{const li=el('li'),b=button('','',()=>{const i=rows.indexOf(x);rows=rows.filter(y=>y!==x);say.textContent='';paint();(list.querySelectorAll('button')[Math.min(i,rows.length-1)]||input).focus()},T('cr_tagOff',{x}));b.type='button';b.append(el('span','',x),el('i','','×'));li.append(b);return li}));list.hidden=!rows.length}
    input.onkeydown=e=>{if(e.isComposing||e.keyCode===229)return;if(e.key==='Enter'||e.key===','){e.preventDefault();put()}};
    const line=el('div','careTagAdd');line.append(input,add);box.append(el('span','careLabel',T('cr_tags')),list,line,say);paint();
    return {box,put,value:()=>rows,waiting:()=>!!input.value.trim()}
  }
  const realDay=v=>/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
  async function open(id,key){
    C.page(T('cr_editMoment'),[C.wait()]);let base,tags;
    try{const [t,mod]=await Promise.all([ServerApi.record(id),import('/v41/tags.mjs')]);tags=mod;base=read(key)(t)}
    catch(e){if($('care').open)C.page(T('cr_editMoment'),[C.fail(T(e.status===404?'cr_goneNow':'cr_openFail'),e.status===404?null:()=>open(id,key))]);return}
    if(!$('care').open)return;
    const title=el('input'),note=el('textarea'),date=el('input'),box=tagBox(base.keywords,tags);
    title.type='text';title.maxLength=80;title.value=base.title;title.autocomplete='off';note.maxLength=500;note.rows=3;note.value=base.note;date.type='date';date.value=base.date;date.min='1900-01-01';date.max='2100-12-31';
    C.form(T('cr_editMoment'),{
      id,base,names:NAMES,read:read(key),set:set(key),
      fields:[C.field('cr_title',title,T('cr_titleHint')),C.field('cr_note',note),C.field('cr_date',date,T('cr_dateHint')),box.box],
      value:()=>({title:title.value.trim(),note:note.value.trim(),date:date.value,keywords:[...box.value(),...box.waiting()?[$('careTag').value.trim()]:[]]}),
      check:()=>!box.put()?T('cr_tagCheck'):!realDay(date.value)?T('cr_dateBad'):'',
      done:async()=>{await Store.load().catch(()=>{});if(TreePage.tree?.key===id)await TreePage.refresh()}
    })
  }
  C.moment=open
})();
