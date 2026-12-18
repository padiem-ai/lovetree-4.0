// #2824 B: 사람 단위 둘러보기 — 사람 목록 응답을 카드 목록 모양으로 바꾸는 순수 함수와, 사람 줄·띠를 짓는 조각.
// 화면 문장은 부르는 쪽이 t()로 지어 넘긴다. 이 파일은 DOM을 찾지 않고 받은 el()로 조각만 짓는다.

// 사람 카드로 보는 때: 찾는 말·가수·한 사람 좁히기가 모두 없을 때(전체·팔로우 범위, 정렬·지역은 그대로 넘긴다).
export const peopleMode=({q='',artist='',owner=''}={})=>!q&&!artist&&!owner;

// 쓸 수 있는 사람 목록 응답인가 — 목록과 사람 수(counts.people)가 있어야 한다.
export const peopleUsable=answer=>answer?.ok===true&&Array.isArray(answer.items)&&typeof answer.counts?.people==='number'&&Number.isFinite(answer.counts.people);

// 사람 목록 대신 트리 목록으로 돌아갈지 정한다.
// 'always' = 사람 목록이 없는 서버(404·405)나 다른 모양의 응답 — 이 화면에서는 더 묻지 않는다.
// 'once' = 서버가 이번에만 실패를 답함 — 이번 한 번만 트리 목록으로 받는다.
// '' = 쓸 수 있거나, 시간 초과·끊김(트리 목록도 같을 테니 지금처럼 실패 안내를 보인다).
export const peopleFallback=answer=>{
  if(!answer)return 'once';
  if(answer.ok===true)return peopleUsable(answer)?'':'always';
  if(answer.status===404||answer.status===405)return 'always';
  return answer.status>0?'once':'';
};

// 사람 목록 한 쪽을 카드 목록으로: 대표 트리 카드에 사람 정보(person)를 얹는다. 같은 사람은 한 번만.
export function peopleItems(answer){
  const out=[],seen=new Set();
  for(const row of Array.isArray(answer?.items)?answer.items:[]){
    const card=row?.card,handle=typeof row?.owner?.handle==='string'?row.owner.handle:'';
    if(!card?.shareId||handle&&seen.has(handle))continue;
    if(handle)seen.add(handle);
    const count=Number(row.treeCount);
    // #2869: 사람 페이지와 같은 공개 규칙 — 서버가 숨김·빈 값을 null로 내려보내고, 화면은 한 줄로만 보여 준다.
    const bio=row?.bioHidden===true?'':typeof row?.bio==='string'?row.bio.replace(/\s+/g,' ').trim():'';
    const person={handle,treeCount:Number.isSafeInteger(count)&&count>0?count:1,fresh:row.fresh===true,lastActivityAt:typeof row.lastActivityAt==='string'?row.lastActivityAt:''};
    if(bio)person.bio=bio;
    out.push({
      ...card,
      owner:card.owner?.handle||!handle?card.owner:{...(card.owner||{}),handle},
      person
    });
  }
  return out;
}

// 이어 붙인 목록에서 같은 트리·같은 사람을 한 번만 남긴다(앞에 온 것이 남는다).
export function uniqueCards(list){
  const ids=new Set(),people=new Set();
  return (Array.isArray(list)?list:[]).filter(item=>{
    const handle=item?.person?.handle||'';
    if(!item?.shareId||ids.has(item.shareId)||handle&&people.has(handle))return false;
    ids.add(item.shareId);
    if(handle)people.add(handle);
    return true;
  });
}

// 얼굴 사진이 없으므로 공개 아이디의 첫 글자를 동그라미에 쓴다.
export const personInitial=handle=>(String(handle||'').match(/[a-z0-9]/i)?.[0]||'·').toUpperCase();

// 글자는 CSS(::before)로 그린다 — 꾸밈이라서, 올린 사람 줄의 글(@아이디·'나')에 섞이지 않게 한다.
function avatar(el,handle,large=false){
  const node=el('span','community-person-avatar'+(large?' community-person-avatar-large':''),null);
  node.setAttribute('aria-hidden','true');
  node.setAttribute('data-initial',personInitial(handle));
  return node;
}

// 카드 안 사람 줄의 내용: 첫 글자 동그라미 · 이름 · (있으면) '트리 N개'.
export function personRowParts(el,{handle,name,countText=''}){
  const parts=[avatar(el,handle),el('span','community-card-person-name',name)];
  if(countText)parts.push(el('span','community-card-person-count',countText));
  return parts;
}

// 전체 범위 맨 위 '팔로우한 사람들' 띠 — 사람 페이지로 가는 칩 줄.
export function followStrip({el,title,countText='',people,href}){
  const box=el('nav','community-follow-strip');
  box.setAttribute('aria-label',title);
  const head=el('strong','community-follow-strip-title',title);
  if(countText)head.append(el('span','community-follow-strip-count',countText));
  const list=el('ul','community-follow-strip-list');
  for(const handle of people){
    const item=el('li',''),chip=el('a','community-follow-chip');
    chip.href=href(handle);
    chip.append(avatar(el,handle),el('span','community-follow-chip-name','@'+handle));
    item.append(chip);
    list.append(item);
  }
  box.append(head,list);
  return box;
}

// 팔로우 범위의 사람별 줄 — 사람마다 첫 글자·@아이디(사람 페이지 링크)·트리 수와 마지막 활동. 그 아래에 카드 제목을 둔다.
export function followPeopleRows({el,title,cardsTitle,people,href,metaText}){
  const box=el('section','community-follow-people');
  box.setAttribute('aria-label',title);
  const list=el('ul','community-follow-people-list');
  for(const person of people){
    const item=el('li','community-follow-person'),id=el('div','community-follow-person-id');
    const link=el('a','community-follow-person-handle','@'+person.handle);
    link.href=href(person.handle);
    id.append(link,el('span','community-follow-person-meta',metaText(person)));
    item.append(avatar(el,person.handle,true),id);
    list.append(item);
  }
  box.append(el('h3','community-follow-people-title',title),list,el('h3','community-follow-trees-title',cardsTitle));
  return box;
}
