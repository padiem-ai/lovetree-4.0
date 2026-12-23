'use strict';
// #3115 트리 고치기: 좋아하는 대상 · 표지 · 처음 보일 모양. 대상과 표지와 4.1 의 처음 화면은 4.1 문서의 그 칸만, 5.1 의 모양은 5 전용 값(skin)만 바꾼다.
(()=>{
  const {el}=LT,C=Care51,YT=/(?:v=|shorts\/|embed\/|live\/|youtu\.be\/)([\w-]{11})(?![\w-])/;
  const NAMES={subject:'cr_subject',cover:'cr_cover',openView:'cr_view41',skin:'cr_view51'},VIEWS=[['tree','cr_v_tree'],['board','cr_v_board'],['book','cr_v_book'],['network','cr_v_map']],DESIGNS=[['','cr_d0'],['texture-1','cr_d1'],['texture-2','cr_d2'],['texture-3','cr_d3'],['texture-4','cr_d4'],['texture-5','cr_d5'],['texture-6','cr_d6']];
  const pick=(rows,now)=>{const s=el('select');s.append(...rows.map(([v,text])=>new Option(text,v,false,v===now)));return s};
  function coverBox(base,t){
    const box=el('fieldset','careCover'),modes=el('div','careModes'),part=el('div','carePart');box.append(el('legend','careLabel',T('cr_cover')),modes,part,el('small','careNote',T('cr_coverHint')));
    let mode=base.mode,design=base.design;const rows=t.moments.map((m,i)=>[m.id,(i+1)+'. '+(m.title||m.note||T('cr_noName')).slice(0,60)]),which=pick([...t.moments.some(m=>m.id===base.moment)?[]:[['',T('cr_coverPick')]],...rows],base.moment);which.setAttribute('aria-label',T('cr_coverPick'));
    const chip=(group,value,text,on,act)=>{const l=el('label','careChip'),r=el('input');r.type='radio';r.name=group;r.value=value;r.checked=on;r.onchange=act;l.append(r,el('span','',text));return l};
    modes.append(...[['basic','cr_c_first'],['moment','cr_c_moment'],['design','cr_c_design'],...base.mode==='photo'?[['photo','cr_c_photo']]:[]].map(([k,n])=>chip('careMode',k,T(n),k===mode,()=>{mode=k;paint()})));
    const pic=el('span','careThumb');
    function look(){const id=t.moments.find(m=>m.id===which.value)?.url?.match(YT)?.[1];pic.replaceChildren(...id?[LT.pic(Object.assign(el('img'),{alt:''}),{id})]:[])}
    which.onchange=look;
    function paint(){
      part.hidden=!['moment','design'].includes(mode);
      if(mode==='moment'){look();part.replaceChildren(pic,which)}
      else if(mode==='design'){const g=el('div','careDesigns');g.setAttribute('role','radiogroup');g.setAttribute('aria-label',T('cr_c_design'));g.append(...DESIGNS.map(([k,n])=>{const l=chip('careDesign',k,T(n),k===design,()=>{design=k}),b=el('i');b.dataset.design=k;l.firstChild.after(b);return l}));part.replaceChildren(g)}
      else part.replaceChildren()
    }
    paint();return {box,value:()=>({mode,moment:mode==='moment'?which.value:base.moment,design:mode==='design'?design:base.design})}
  }
  async function open(tree){
    const id=tree.key;C.page(T('cr_editTree'),[C.wait()]);let t,domain,skin;
    try{[t,domain,skin]=await Promise.all([ServerApi.record(id),import('/v41/domain.mjs'),ServerApi.extrasNow(id).then(x=>x?.skin||tree.skin||'mind')])}
    catch(e){if($('care').open)C.page(T('cr_editTree'),[C.fail(T(e.status===404?'cr_goneNow':'cr_openFail'),e.status===404?null:()=>open(tree))]);return}
    if(!$('care').open)return;
    const read=x=>({subject:x.subject||'',cover:{mode:domain.coverModeOf(x),moment:x.coverMomentId||'',design:x.coverDesign||''},openView:x.openView||'tree',skin}),base=read(t);
    const subject=el('input'),cover=coverBox(base.cover,t),view=pick(VIEWS.map(([k,n])=>[k,T(n)]),base.openView),shape=pick(Object.entries(SHAPES).filter(([,s])=>s).map(([k,s])=>[k,s.name]),skin);
    subject.type='text';subject.maxLength=60;subject.value=base.subject;subject.autocomplete='off';
    C.form(T('cr_editTree'),{
      id,base,names:NAMES,read,
      set:(x,want)=>{
        if('subject' in want)x.subject=want.subject;if('openView' in want)x.openView=want.openView;
        // 고른 방법의 칸만 바꾼다. 고르지 않은 방법에 저장해 둔 값은 4.1 처럼 남긴다. 장면(coverScene)은 고른 순간의 것이라 순간이 바뀌면 뺀다.
        if(want.cover){const c=want.cover;x.coverMode=c.mode;if(c.mode==='moment'&&c.moment!==x.coverMomentId){x.coverMomentId=c.moment;delete x.coverScene}if(c.mode==='design')x.coverDesign=c.design}
        return x
      },
      fields:[C.field('cr_subject',subject,T('cr_subjectHint')),cover.box,C.field('cr_view51',shape),C.field('cr_view41',view)],
      value:()=>({subject:subject.value.trim(),cover:cover.value(),openView:view.value,skin:shape.value}),
      check:()=>!subject.value.trim()?T('cr_subjectNeed'):cover.value().mode==='moment'&&!cover.value().moment?T('cr_coverNeed'):'',
      more:async want=>{if('skin' in want){await account.look(id,want.skin);skin=want.skin}},
      done:async()=>{await Store.load().catch(()=>{});if(TreePage.tree?.key===id)await TreePage.refresh()}
    })
  }
  C.tree=open
})();
