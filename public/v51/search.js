'use strict';
// #3063 M2: 5.1 검색 규칙 — v6.17 site.js 의 Topic 을 /v51/ 갈래로 둔다.
// 순간·트리 검색이 같은 규칙을 쓴다(제목·한마디·영상 제목·사람 이름).
const Topic=(()=>{
 const norm=s=>String(s||'').normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
 const groups=[['ai','인공지능','인공 지능','에이아이','artificial intelligence','chatgpt','챗gpt','챗지피티','llm','생성형 ai'],['영어공부','영어 공부','영어','english'],['음악','music','뮤직비디오','mv'],['주식','stocks','stock'],['부동산','real estate','주택담보대출','mortgage'],['공부','학습','강의','study','lesson']];
 // 같은 것을 부르는 다른 이름(한글 · 일본어 · 영어). 어느 쪽으로 쳐도 나온다. 맨 앞이 화면에 적는 이름이다(디자인 11판 site.js)
 const ALIAS=[['스마스마','smap×smap','smapxsmap','スマスマ','smap smap'],['스맙','smap'],['아라시','嵐','arashi'],['킨키키즈','kinki kids','킨키 키즈','キンキ'],['도모토 쿄다이','堂本兄弟','신도모토쿄다이','도모토쿄다이'],['쟈니스','자니스','ジャニーズ','johnnys','쟈니즈'],['소년구락부','少年倶楽部','쇼넨구락부','少クラ'],['우타방','うたばん'],['헤이헤이헤이','hey!hey!hey!','heyheyhey'],['와랏테이이토모','笑っていいとも'],['칸쟈니','関ジャニ','kanjani','칸자니'],['캇툰','kat-tun'],['스노우맨','snow man','snowman'],['스톤즈','sixtones'],['타키앤츠바사','タッキー&翼','타키 앤 츠바사'],['야마시타 토모히사','山下智久','야마피'],['마츠다 세이코','松田聖子'],['나카모리 아키나','中森明菜'],['모리타카 치사토','森高千里'],['아무로 나미에','安室奈美恵','namie amuro'],['우타다 히카루','宇多田ヒカル','hikaru utada'],['하마사키 아유미','浜崎あゆみ','ayumi hamasaki'],['코다 쿠미','倖田來未','koda kumi'],['워터밤','waterbomb'],['코첼라','coachella'],['롤라팔루자','lollapalooza'],['대학축제','축제','대동제'],['음악방송','뮤직뱅크','인기가요','음악중심','엠카운트다운'],['방탄소년단','bts','방탄'],['에이티즈','ateez'],['스트레이 키즈','stray kids','스키즈'],['세븐틴','seventeen'],['투모로우바이투게더','txt','투바투'],['엔하이픈','enhypen'],['더보이즈','the boyz','theboyz','덥뽀'],['제로베이스원','zerobaseone','제베원'],['보이넥스트도어','boynextdoor','보넥도'],['라이즈','riize'],['투어스','tws'],['에스파','aespa'],['아이브','ive'],['르세라핌','le sserafim'],['뉴진스','newjeans'],['있지','itzy'],['엔믹스','nmixx'],['블랙핑크','blackpink','블핑'],['트와이스','twice'],['레드벨벳','red velvet','레벨'],['소녀시대','girls generation','snsd','소시'],['샤이니','shinee'],['엑소','exo'],['슈퍼주니어','super junior','슈주'],['동방신기','tvxq','東方神起'],['투애니원','2ne1'],['빅뱅','bigbang'],['보아','boa']];
 const spaced=ALIAS.flatMap(g=>g.filter(x=>x.includes(' ')).map(x=>[x,g])).sort((a,b)=>b[0].length-a[0].length);
 const contains=(s,q)=>/^[a-z]{1,3}$/.test(q)?new RegExp('(?:^|[^a-z])'+q+'(?=$|[^a-z])').test(s):s.includes(q);
 function query(raw){
   const q=norm(raw).replace(/^#\s*/,'');
   if(!q)return ()=>true;
   const group=groups.find(g=>g[0]===q||g[1]===q||(g[0]==='ai'&&['인공 지능','에이아이','artificial intelligence'].includes(q)));
   let rest=q;const got=[];if(!group)for(const [x,g] of spaced)if(rest.includes(x)){rest=rest.replace(x,' ').trim();got.push(g)}
   const terms=[...got,...(group?[q]:rest.split(/ +/).filter(Boolean)).map(v=>group||groups.find(g=>g[0]===v||g[1]===v)||ALIAS.find(g=>g.includes(v))||[v])];
   return (...fields)=>{const text=fields.map(norm).join(' ');return terms.every(set=>set.some(v=>contains(text,v)))}
 }
 function field(form,input){
   const glass=document.createElement('i');glass.setAttribute('aria-hidden','true');glass.innerHTML=icon('find');
   input.placeholder=input.ariaLabel=T('search');form.prepend(glass);
 }
 const shows=ALIAS.filter(g=>/^(스마스마|도모토|소년구락부|우타방|헤이|와랏|워터밤|코첼라|롤라|대학축제)/.test(g[0])).map(g=>[g[0],g]),show=text=>{const s=norm(text);return shows.filter(([,g])=>g.some(v=>contains(s,v))).map(x=>x[0])};
 // 트리 이름 아래의 누구 · 무엇. 친구들이 심은 트리는 적어 두었고, 나머지는 담긴 순간의 영상 제목에서 저절로 뽑는다(열에 넷 넘게 같을 때만). AI 를 쓰지 않는다
 const kept=new WeakMap(),tags=t=>{if(kept.has(t))return kept.get(t);let out=Array.isArray(t.tags)?t.tags.slice(0,3):[];if(!out.length&&!t.play){const ms=(t.moments||[]).filter(m=>!m.out),n=new Map(),c=new Map();for(const m of ms){for(const p of People.wide(m,t))n.set(p,(n.get(p)||0)+1);for(const s of show(m.videoTitle))c.set(s,(c.get(s)||0)+1)}const top=k=>[...k].filter(x=>x[1]>=Math.max(2,ms.length*.4)).sort((a,b)=>b[1]-a[1]).map(x=>x[0]);out=[...new Set([...top(n).slice(0,2).map(p=>People.name(p)),...top(c).slice(0,1)])].slice(0,3)}kept.set(t,out);return out};
 return {query,field,show,tags}
})();
