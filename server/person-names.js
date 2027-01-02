// 만든 파일: 고치지 말고 node tools/person-names.mjs 로 다시 만든다(#3213).
// 공개 순간의 제목에서 한 사람을 알아보는 규칙. 화면의 이름 책(public/v51/folks.js)과 사람 이름표(public/v51/people.js)를 그대로 옮겼다.
/* eslint-disable */
const Store={nick:'',trees:[]},Taste={saved:()=>({on:[]})},readJson=(_,none)=>none,storeLocal=()=>{};
const Folks=(()=>{
 // 이름|다른 이름|멤버. 18세 미만이 있는 그룹은 멤버를 안 적는다.
 const GROUPS=`방탄소년단|BTS|RM,진,슈가,제이홉,지민,뷔,정국
세븐틴|SEVENTEEN|에스쿱스,정한,조슈아,준,호시,원우,우지,디에잇,민규,도겸,승관,버논,디노
스트레이 키즈|Stray Kids,스키즈,스트레이키즈|방찬,리노,창빈,현진,한,필릭스,승민,아이엔
에이티즈|ATEEZ|홍중,성화,윤호,여상,산,민기,우영,종호
투모로우바이투게더|TXT,TOMORROW X TOGETHER,투바투|수빈,연준,범규,태현,휴닝카이
엔하이픈|ENHYPEN|정원,희승,제이,제이크,성훈,선우,니키
라이즈|RIIZE|쇼타로,은석,성찬,원빈,소희,앤톤
더보이즈|THE BOYZ,THEBOYZ|상연,제이콥,영훈,현재,주연,케빈,뉴,큐,선우,에릭
제로베이스원|ZEROBASEONE,ZB1|성한빈,김지웅,장하오,석매튜,김태래,리키,김규빈,박건욱,한유진
보이넥스트도어|BOYNEXTDOOR,보넥도|성호,리우,명재현,태산,이한,운학
엔시티|NCT|태용,쟈니,유타,도영,재현,정우,해찬,마크,런쥔,제노,재민,천러,지성,시온,리쿠,유우시,재희,료
투어스|TWS|신유,도훈,영재,한진,지훈,경민
코르티스|CORTIS|
엑소|EXO|수호,시우민,백현,첸,찬열,디오,카이,세훈,레이
샤이니|SHINee|온유,키,민호,태민
몬스타엑스|MONSTA X|셔누,민혁,기현,형원,주헌,아이엠
데이식스|DAY6|성진,영케이,원필,도운
플레이브|PLAVE|예준,노아,밤비,은호,하민
빅뱅|BIGBANG|지드래곤,태양,대성
에스파|aespa|카리나,지젤,윈터,닝닝
아이브|IVE|안유진,가을,레이,장원영,리즈,이서
르세라핌|LE SSERAFIM|사쿠라,김채원,허윤진,카즈하,홍은채
뉴진스|NewJeans|민지,하니,다니엘,해린,혜인
아일릿|ILLIT|윤아,민주,모카,원희,이로하
블랙핑크|BLACKPINK|지수,제니,로제,리사
트와이스|TWICE|나연,정연,모모,사나,지효,미나,다현,채영,쯔위
레드벨벳|Red Velvet|아이린,슬기,웬디,조이,예리
엔믹스|NMIXX|릴리,해원,설윤,배이,지우,규진
있지|ITZY|예지,리아,류진,채령,유나
아이들|i-dle,(G)I-DLE,여자아이들|미연,민니,소연,우기,슈화
리센느|RESCENE|원이,리브,미나미,메이,제나
베이비몬스터|BABYMONSTER,베몬|
하츠투하츠|Hearts2Hearts|
키키|KiiiKiii|
큐더블유이알|QWER|쵸단,마젠타,히나,시연
캣츠아이|KATSEYE|
킥플립|KickFlip|
트레저|TREASURE|
크래비티|CRAVITY|
싸이커스|xikers|
미야오|MEOVV|
올데이 프로젝트|ALLDAY PROJECT|
케플러|Kep1er|
이즈나|izna|
알파드라이브원|ALPHA DRIVE ONE|
키스오브라이프|KISS OF LIFE,키오프|
스테이씨|STAYC|
피프티피프티|FIFTY FIFTY|
트리플에스|tripleS|
피원하모니|P1Harmony|
유니스|UNIS|
마마무|MAMAMOO|
우주소녀|WJSN|
프로미스나인|fromis_9|
오마이걸|OH MY GIRL|
에이핑크|Apink|
엔플라잉|N.Flying|
씨엔블루|CNBLUE|
원위|ONEWE|
루네이트|LUN8|
영파씨|YOUNG POSSE|
엑스디너리 히어로즈|Xdinary Heroes|
앤팀|&TEAM|
비투비|BTOB|`;
 // 영어 멤버 이름(그룹 이름과 함께일 때). 차례는 위와 같다
 const ENG=new Map(`방탄소년단:RM,Jin,SUGA,j-hope,Jimin,V,Jung ?Kook
세븐틴:S.COUPS,JEONGHAN,JOSHUA,JUN,HOSHI,WONWOO,WOOZI,THE 8,MINGYU,DK,SEUNGKWAN,VERNON,DINO
스트레이 키즈:Bang Chan,Lee Know,Changbin,Hyunjin,HAN,Felix,Seungmin,I.N
에이티즈:HONGJOONG,SEONGHWA,YUNHO,YEOSANG(IE)?[S]?,SAN,MINGI,WOOYOUNG,JONGHO
투모로우바이투게더:SOOBIN,YEONJUN,BEOMGYU,TAEHYUN,HUENINGKAI
엔하이픈:JUNGWON,HEESEUNG,JAY,JAKE,SUNGHOON,SUNOO,NI-KI
라이즈:SHOTARO,EUNSEOK,SUNGCHAN,WONBIN,SOHEE,ANTON
더보이즈:SANGYEON,JACOB,YOUNGHOON,HYUNJAE,JUYEON,KEVIN,,Q,SUNWOO,ERIC
제로베이스원:SUNG HANBIN,KIM JIWOONG,ZHANG HAO,SEOK MATTHEW,KIM TAERAE,RICKY,KIM GYUVIN,PARK GUNWOOK,HAN YUJIN
보이넥스트도어:SUNGHO,RIWOO,JAEHYUN,TAESAN,LEEHAN,WOONHAK
엔시티:TAEYONG,JOHNNY,YUTA,DOYOUNG,JAEHYUN,JUNGWOO,HAECHAN,MARK,RENJUN,JENO,JAEMIN,CHENLE,JISUNG,SION,RIKU,YUSHI,JAEHEE,RYO
투어스:SHINYU,DOHOON,YOUNGJAE,HANJIN,JIHOON,KYUNGMIN
엑소:SUHO,XIUMIN,BAEKHYUN,CHEN,CHANYEOL,D.O.,KAI,SEHUN,LAY
샤이니:ONEW,KEY,MINHO,TAEMIN
몬스타엑스:SHOWNU,MINHYUK,KIHYUN,HYUNGWON,JOOHONEY,I.M
데이식스:SUNGJIN,YOUNG K,WONPIL,DOWOON
플레이브:YEJUN,NOAH,BAMBY,EUNHO,HAMIN
빅뱅:G-DRAGON,TAEYANG,DAESUNG
에스파:KARINA,GISELLE,WINTER,NINGNING
아이브:AN YUJIN,GAEUL,REI,WONYOUNG,LIZ,LEESEO
르세라핌:SAKURA,KIM CHAEWON,HUH YUNJIN,KAZUHA,HONG EUNCHAE
뉴진스:MINJI,HANNI,DANIELLE,HAERIN,HYEIN
아일릿:YUNAH,MINJU,MOKA,WONHEE,IROHA
블랙핑크:JISOO,JENNIE,ROS[EÉ],LISA
트와이스:NAYEON,JEONGYEON,MOMO,SANA,JIHYO,MINA,DAHYUN,CHAEYOUNG,TZUYU
레드벨벳:IRENE,SEULGI,WENDY,JOY,YERI
엔믹스:LILY,HAEWON,SULLYOON,BAE,JIWOO,KYUJIN
있지:YEJI,LIA,RYUJIN,CHAERYEONG,YUNA
아이들:MIYEON,MINNIE,SOYEON,YUQI,SHUHUA
리센느:WONI,LIV,MINAMI,MAY,ZENA
큐더블유이알:CHODAN,MAGENTA,HINA,SIYEON`.split('\n').map(l=>{const [g,m]=l.split(':');return [g,m.split(',')]}));
 // 일본어 이름. 가타카나가 이어지면 다른 말(ヨサン 속 サン)
 const JPG={'방탄소년단':['防弾少年団','バンタン'],'세븐틴':['セブチ','セブンティーン'],'스트레이 키즈':['スキズ','ストレイキッズ'],'에이티즈':['アチズ','エイティーズ','エイティズ'],'투모로우바이투게더':['トゥバ'],'엔하이픈':['エナプ','エンハイプン'],'라이즈':['ライズ'],'더보이즈':['ドボイズ'],'제로베이스원':['ゼベワン'],'보이넥스트도어':['ボネクド'],'에스파':['エスパ'],'르세라핌':['ルセラフィム','ルセラ'],'뉴진스':['ニュジ'],'아일릿':['アイリット'],'블랙핑크':['ブルピン','ブラックピンク'],'트와이스':['トゥワイス']},JPN=new Map(`방탄소년단:,ジン,シュガ,ジェイホープ,ジミン,テテ,ジョングク
세븐틴:エスクプス,ジョンハン,ジョシュア,ジュン,ホシ,ウォヌ,ウジ,ディエイト,ミンギュ,ドギョム,スングァン,バーノン,ディノ
스트레이 키즈:バンチャン,リノ,チャンビン,ヒョンジン,ハン,フィリックス,スンミン,アイエン
에이티즈:ホンジュン,ソンファ,ユンホ,ヨサン,サン|チェサン,ミンギ,ウヨン,ジョンホ
투모로우바이투게더:スビン,ヨンジュン,ボムギュ,テヒョン,ヒュニンカイ
엔하이픈:ジョンウォン,ヒスン,ジェイ,ジェイク,ソンフン,ソヌ,ニキ
라이즈:ショウタロウ,ウンソク,ソンチャン,ウォンビン,ソヒ,アントン
더보이즈:サンヨン,ジェイコブ,ヨンフン,ヒョンジェ,ジュヨン,ケビン,,,ソヌ,エリック
제로베이스원:ハンビン|ソンハンビン,ジウン,ジャンハオ,マシュー,テレ,リッキー,ギュビン,ゴヌク,ユジン
보이넥스트도어:ソンホ,リウ,ジェヒョン,テサン,イハン,ウナク
에스파:カリナ,ジゼル,ウィンター,ニンニン
아이브:ユジン,ガウル,レイ,ウォニョン,リズ,イソ
르세라핌:サクラ,チェウォン,ユンジン,カズハ,ウンチェ
뉴진스:ミンジ,ハニ,ダニエル,ヘリン,ヘイン
아일릿:ユナ,ミンジュ,モカ,ウォンヒ,イロハ
블랙핑크:ジス,ジェニ,ロゼ,リサ
트와이스:ナヨン,ジョンヨン,モモ,サナ,ジヒョ,ミナ,ダヒョン,チェヨン,ツウィ`.split('\n').map(l=>{const [g,m]=l.split(':');return [g,m.split(',')]})),kana=n=>{const re=new RegExp('(?<![ァ-ヶー])(?:'+n+')(?![ァ-ヶー])');return {jp:JAPAN.test(n)&&!/[a-z]/i.test(n),test:s=>re.test(s)}};
 const LONE={'에이티즈':/(?<![ァ-ヶー])(?:ヨサン|ホンジュン|ウヨン|チェサン)(?![ァ-ヶー])|(^|[^a-z])(?:yeosang|wooyoung|hongjoong)/i,'방탄소년단':/ジョングク/,'스트레이 키즈':/フィリックス|ヒョンジン/,'라이즈':/ウォンビン/,'아이브':/ウォニョン/,'더보이즈':/ジュヨン/};
 // 고른 나라의 이름이 앞
 const PLACES={
  KR:'아이유|IU,이영지|Lee Young ?ji,지코|ZICO,박재범|Jay Park,화사|HWASA,우즈|WOODZ,잔나비|JANNABI,한로로|HANRORO,실리카겔|Silica Gel,십센치|10CM,악뮤|AKMU,이무진|LEE MU ?JIN,로이킴|Roy Kim,헤이즈|Heize,크러쉬|\\bCrush\\b,영탁,이찬원,장민호,송가인,박서진,임영웅,성시경,박효신,태연|TAEYEON,!비비|\\bBIBI\\b,변우석,박보검,!공유|Gong Yoo;배우 공유,손석구,이정재,김태리,박은빈,유재석,문상훈|빠더너스,손흥민|Son Heung,이강인,김연아|Yuna Kim,안세영,김연경,이정후,페이커|Faker',
  JP:'요네즈 켄시|Kenshi Yonezu;米津玄師,아도|\\bAdo\\b,요아소비|YOASOBI,후지이 카제|Fujii Kaze;藤井風,미세스 그린 애플|Mrs. GREEN APPLE,스노우맨|Snow Man,킹누|King Gnu,메구로 렌|目黒蓮,오타니 쇼헤이|Ohtani;大谷翔平',
  US:'테일러 스위프트|Taylor Swift,비욘세|Beyonc[eé],사브리나 카펜터|Sabrina Carpenter,빌리 아일리시|Billie Eilish,브루노 마스|Bruno Mars,티모시 샬라메|Chalamet,젠데이아|Zendaya,라이언 고슬링|Ryan Gosling,레오나르도 디카프리오,브래드 피트,르브론 제임스|LeBron',
  GB:'해리 스타일스|Harry Styles,아델|\\bAdele\\b,에드 시런|Ed Sheeran,두아 리파|Dua Lipa,콜드플레이|Coldplay,톰 홀랜드|Tom Holland',
  TH:'뱀뱀|BamBam,빌킨|Billkin,피피 크릿|PP Krit,!브라이트|Bright Vachirawit,!윈|Win Metawin',
  TW:'주걸륜|Jay Chou;周杰倫,허광한|Greg Hsu;許光漢,등자기|G.E.M.;鄧紫棋,오월천|Mayday;五月天',
  CN:'왕이보|Wang Yibo;王一博,샤오잔|Xiao Zhan;肖战,등자기|G.E.M.;邓紫棋,주걸륜|Jay Chou;周杰伦',
  HK:'등자기|G.E.M.;鄧紫棋,주걸륜|Jay Chou;周杰倫,진혁신|Eason Chan;陳奕迅',
  PH:'에스비나인틴|SB19,!비니|\\bBINI\\b',VN:'선뚱 엠티피|Sơn Tùng;Son Tung',ID:'!니키|\\bNIKI\\b,라이사|Raisa,리치 브라이언|Rich Brian',
  IN:'샤룩 칸|Shah Rukh,디피카 파두콘|Deepika,아리짓 싱|Arijit Singh,비라트 콜리|Virat Kohli',
  BR:'아니타|Anitta,네이마르|Neymar,비니시우스|Vini',MX:'페소 플루마|Peso Pluma,배드 버니|Bad Bunny,카롤 지|Karol G',ES:'로살리아|Rosal[ií]a,배드 버니|Bad Bunny,라민 야말|Lamine Yamal',CO:'카롤 지|Karol G,샤키라|Shakira',
  AR:'리오넬 메시|Messi',PT:'크리스티아누 호날두|Ronaldo',FR:'스트로마에|Stromae,킬리안 음바페|Mbapp[eé]',BE:'스트로마에|Stromae',
  '':'테일러 스위프트|Taylor Swift,해리 스타일스|Harry Styles,배드 버니|Bad Bunny,리오넬 메시|Messi,크리스티아누 호날두|Ronaldo,티모시 샬라메|Chalamet,알랭 드롱,리버 피닉스'};
 const THINGS='푸바오|Fu Bao,짱구,도라에몽|Doraemon,피카츄|Pikachu,헬로키티|Hello Kitty,포켓몬|Pokemon;포켓몬스터,지브리|Ghibli';
 const esc=s=>/\\b|\[| \?/.test(s)?s:s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),flat=s=>String(s||'').normalize('NFC').replace(/[\u0000-\u001f<>|]/g,' ').replace(/\s+/g,' ').trim(),clean=s=>[...flat(s)].slice(0,20).join('').trim();
 // 앞은 한글이 아니고 뒤는 끝이나 조사. 한 글자 이름은 뒤에 한글 불가
 const wordRe=n=>new RegExp('(^|[^가-힣a-z0-9])'+esc(n)+(n.length<2?'(?![가-힣])':/[가-힣]$/.test(n)?'(?=$|[^가-힣]|(이|가|은|는|을|를|의|도|랑|과|와|이랑|한테|에게|님|씨)(?![가-힣]))':'(?![a-z0-9])'),'i');
 // 글을 한 번 훑어 들어 있는 글자의 이름만 견준다(답은 같다).
 const lits=new Map();let seen=null,have=null;const code=l=>l.length<2?l.charCodeAt(0):l.charCodeAt(0)*65536+l.charCodeAt(1);
 const register=l=>{const k=code(l);(lits.get(k)||lits.set(k,new Set()).get(k)).add(l);seen=null;return l};
 const within=s=>{if(s===seen)return have;const l=String(seen=s).toLowerCase(),h=new Set();for(let i=0;i<l.length;i++){const c=l.charCodeAt(i),one=lits.get(c),two=lits.get(c*65536+l.charCodeAt(i+1));if(one)for(const x of one)h.add(x);if(two)for(const x of two)if(l.startsWith(x,i))h.add(x)}return have=h};
 // 영문 · 한글 꼴만 거른다(특수 표기는 늘 견준다)
 const word=n=>{const re=wordRe(n),l=n.toLowerCase();if(!l||/\\b|\[| \?|[^ -~가-힣]/.test(n))return re;register(l);return {source:re.source,lit:l,test:s=>within(s).has(l)&&re.test(s)}};
 // 견줄 때: keys 가 글에 있거나 jp 이고 일본 글자. null 은 늘
 const JAPAN=/[\u3040-\u30ff\u4e00-\u9fff]/,when=(tests,more=[])=>tests.every(r=>r.lit||r.jp)?{keys:[...tests.filter(r=>r.lit).map(r=>r.lit),...more.map(register)],jp:tests.some(r=>r.jp)}:null;
 const OLD=new Map(),book=new Map(),groups=[];
  // 번호를 그대로 쓸 사람
 const FIRST='karina:에스파 카리나,woni:리센느 원이,minami:리센느 미나미,wonyoung:아이브 장원영,wonhee:아일릿 원희,sullyoon:엔믹스 설윤,wonbin:라이즈 원빈,yeosang:에이티즈 여상,san:에이티즈 산,jungkook:방탄소년단 정국,v:방탄소년단 뷔,suga:방탄소년단 슈가,jimin:방탄소년단 지민,rm:방탄소년단 RM,iu:아이유,dicaprio:레오나르도 디카프리오,delon:알랭 드롱,phoenix:리버 피닉스,pitt:브래드 피트';
 const idOf=n=>OLD.get(n)||'u:'+n;
 function put(name,test,more={}){const id=idOf(name);if(!book.has(id))book.set(id,{id,name,test,...more});return id}
 function one(x){const [raw,al]=x.split('|'),n=raw.replace('!',''),t=[...(raw===n?[n]:[]),...(al?al.split(';'):[])].map(a=>/^[\u3040-\u30ff\u4e00-\u9fff]/.test(a)?(re=>({jp:!/[a-z|]/i.test(a),test:s=>re.test(s)}))(new RegExp(a)):word(a));return put(n,s=>t.some(r=>r.test(s)),{when:when(t),al:(al||'').replace(/\\b|\[.*?\]/g,'').toLowerCase()})}
 {
   for(const x of FIRST.split(',')){const [id,n]=x.split(':');OLD.set(n,id)}
   for(const row of GROUPS.split('\n')){const [g,al,ms]=row.split('|'),tests=[...[g,...al.split(',')].map(word),...(JPG[g]||[]).map(kana),...(LONE[g]?[LONE[g]]:[])],stuck=al.split(',').map(a=>a.replace(/[^a-z]/gi,'')).filter(a=>a.length>2).join('|'),hit=s=>tests.some(r=>r.test(s));
     const id=put(g,hit,{group:true,al:al.toLowerCase()}),eng=ENG.get(g)||[],jp=JPN.get(g)||[],kids=(ms?ms.split(','):[]).map((n,i)=>{const r=word(n),x=!eng[i]?null:/^(WINTER|SAN|MAY|JOY|MARK|HAN|KEY|JUN|LAY|V|Q|LILY|BAE|JAY|RM|DK|KAI|REI)$/.test(eng[i])?new RegExp(word(eng[i]).source+'|#'+eng[i].toLowerCase()+'(?![a-z0-9])'+(eng[i]==='SAN'?"|(^|[^A-Za-z])San(?![a-z]| (?:Francisco|Diego|Jose|Antonio|Juan|Marino))":'')):word(eng[i]),y=jp[i]?kana(jp[i]):null,en=(eng[i]||'').replace(/\(.*?\)|\[.*?\]/g,'').replace(/[^a-z]/gi,''),w=stuck&&en.length>2?new RegExp('(?:'+stuck+')'+en+'(?![a-z])','i'):null;return put(g+' '+n,s=>hit(s)&&(r.test(s)||!!x&&x.test(s)||!!y&&y.test(s))||!!w&&w.test(s),{al:eng[i]?.toLowerCase()})});groups.push({id,name:g,kids,when:when(tests,stuck?stuck.toLowerCase().split('|'):[]),al:al.toLowerCase(),test:hit,stuck:stuck?new RegExp('(?:'+stuck+')[a-z]','i'):null})}
   for(const l of [...Object.values(PLACES),THINGS])for(const x of l.split(','))one(x)
 }
 // 내가 적은 이름(#3213): 이 기기에만, 회원마다. 계정에는 책의 번호만 남는다(only 는 저장하지 않는다).
 const MINE=()=>'folks.'+(Store.nick||'');let ownNow=null,liked=null;const later=()=>queueMicrotask(()=>{ownNow=liked=null});
 const own=()=>{if(!ownNow){const v=readJson(MINE(),[]);ownNow=Array.isArray(v)?v.filter(x=>typeof x==='string'&&x.startsWith('u:')):[];later()}return ownNow};
 const likes=()=>{if(!liked){liked=new Set(Store.nick?Taste.saved().on:[]);later()}return liked},only=id=>typeof id==='string'&&id.startsWith('u:')&&!book.has(id);
 function add(text){const n=clean(text);if(!n)return '';const same=[...OLD].find(([k])=>k.toLowerCase()===n.toLowerCase())?.[1]||[...book.values()].find(b=>b.name.toLowerCase()===n.toLowerCase())?.id;if(same)return same;const id='u:'+n;storeLocal(MINE(),JSON.stringify([...new Set([id,...own()])].slice(0,200)));ownNow=null;return id}
 const land=c=>(PLACES[c]||'').split(',').filter(Boolean).map(one);
 // 그룹은 내가 고른 것만
 const tests=new Map();
 const kept=new Map();
 let shelf=null;
 function stock(){const taken=new Set(groups.flatMap(g=>[g.id,...g.kids])),list=[...groups.map(g=>({g,when:g.when})),...[...book.values()].filter(b=>!taken.has(b.id)).map(b=>({b,when:b.when}))],by=new Map(),jp=[],always=[];
   list.forEach(({when},i)=>{if(!when)return always.push(i);for(const k of when.keys)(by.get(k)||by.set(k,[]).get(k)).push(i);if(when.jp)jp.push(i)});return {list,by,jp,always}}
 function look(s){const {list,by,jp,always}=shelf||=stock(),near=new Set(always),out=[],solo=[];for(const k of within(s))for(const i of by.get(k)||[])near.add(i);if(JAPAN.test(s))for(const i of jp)near.add(i);
   for(const i of [...near].sort((a,b)=>a-b)){const {g,b}=list[i];if(b){if(b.test(s))solo.push(b);continue}const hit=g.test(s);if(hit)out.push(book.get(g.id));if(hit||g.stuck?.test(s))out.push(...g.kids.map(k=>book.get(k)).filter(x=>x.test(s)))}
   return out.concat(solo)}
 function match(s){const mine=own(),out=[];let hits=kept.get(s);if(!hits){hits=look(s);if(kept.size>30000)kept.clear();kept.set(s,hits)}for(const b of hits)if(!b.group||likes().has('p:'+b.id))out.push(b.id);for(const id of mine)if(!book.has(id)){if(!tests.has(id))tests.set(id,word(id.slice(2)));if(id.length>3&&tests.get(id).test(s))out.push(id)}return out}
 const isGroup=id=>!!book.get(id)?.group,kidsOf=id=>groups.find(g=>g.id===id)?.kids||[];
 // 그룹은 멤버가 나와도 맞다
 const hit=(id,who)=>who.includes(id)||isGroup(id)&&kidsOf(id).some(k=>who.includes(k));
 // 부탁하는 말: 부른 그룹도. 멤버를 부르면 멤버만
 const called=s=>{const out=match(s);for(const g of groups)if(g.test(s)&&!out.includes(g.id)&&!g.kids.some(k=>out.includes(k)))out.push(g.id);return out.filter(id=>!isGroup(id)||!kidsOf(id).some(k=>out.includes(k)))};
 // 발표회의 [전체 이름, 부르는 이름]
 const bareOf=s=>String(s||'').split('|')[0].replace(/\(.*?\)\??|\[.*?\]\??/g,'').replace(/ \?/g,' ').trim();
 function callOf(id,l){const row=g=>GROUPS.split('\n').find(r=>r.startsWith(g.name+'|'))?.split('|')[1].split(',')[0]||g.name,h=groups.find(g=>g.id===id);if(h)return [row(h),row(h)];const g=groups.find(g=>g.kids.includes(id)),n=book.get(id)?.name||clean(id.slice(2));if(!g)return [n,n];const s=bareOf((l==='ja'?JPN:ENG).get(g.name)?.[g.kids.indexOf(id)])||bareOf(ENG.get(g.name)?.[g.kids.indexOf(id)]);return s?[row(g)+' '+s,s]:[n,n.split(' ').at(-1)]}
 return {book,match,call:callOf,called,only,add,own,land,groups,isGroup,hit,clean,things:()=>THINGS.split(',').map(one),world:()=>land(''),
   // 이름 · 다른 이름
   find(q){const w=flat(q).toLowerCase();if(!w)return [];const g=groups.filter(g=>g.name.toLowerCase().includes(w)||w.length>1&&g.al.includes(w));return [...new Set([...g.flatMap(x=>[x.id,...x.kids]),...[...book.values()].filter(b=>b.name.toLowerCase().includes(w)||w.length>1&&!b.group&&b.al?.includes(w)).map(b=>b.id),...own().filter(id=>id.toLowerCase().slice(2).includes(w))])]},has:id=>typeof id==='string'&&id.startsWith('u:')&&id.length>2,name:id=>book.get(id)?.name||clean(id.slice(2)),group:id=>groups.find(g=>g.kids.includes(id))?.id||'',kidsOf}
})();
const LIST=[
  ['karina','aespaKarina',[/카리나/,/\bKARINA\b/i]],
  ['woni','resceneWoni',[/(^|[^가-힣])원이/,/\bWONI\b/i]],
  ['minami','resceneMinami',[/(^|[^가-힣])미나미/]],
  ['wonyoung','iveJangWonyoung',[/장원영/,/\bWONYOUNG\b/i]],
  ['wonhee','illitWonhee',[/(^|[^가-힣])원희/,/\bWONHEE\b/i]],
  ['sullyoon','nmixxSullyoon',[/설윤/,/\bSULLYOON\b/i]],
  ['ian','hearts2heartsIan',[/하츠투하츠 이안/,/Hearts2Hearts IAN/i]],
  ['wonbin','riizeWonbin',[/(^|[^가-힣])원빈/,/\bWONBIN\b/i]],
  ['yeosang','ateezYeosang',[/(^|[^가-힣])여상/,/\bYEOSANG\b/i]],
  ['san','ateezSan',[/에이티즈 산/,/최산/,/ATEEZ SAN/i,/자기소개 - 산/]],
  ['jungkook','btsJungKook',[/(^|[^가-힣])정국/,/\bJung ?Kook\b/i]],
  ['v','btsV',[/(^|[^가-힣])뷔/,/\bV(?='s|’s| Makes| ")/,/&V\b/,/"V"/,/\bBTS V\b/]],
  ['suga','suga',[/슈가/,/\bSUGA\b/i]],
  ['jimin','btsJimin',[/(^|[^가-힣])지민/,/\bJimin\b/i]],
  ['rm','',[/김남준/,/알엠/,/\(RM\)/],'RM'],
  ['iu','iuName',[/아이유/]],
  ['dicaprio','leonardoDicaprio',[/디카프리오/,/DiCaprio/i]],
  ['werner','wernerSchreyer',[/Werner Schreyer/i]],
  ['delon','alainDelon',[/Alain Delon/i]],
  ['phoenix','riverPhoenix',[/River Phoenix/i]],
  ['pitt','bradPitt',[/Brad Pitt/i]]
 ];
const KIDS=new Set(['ian']),NAMES={"aespaKarina":"에스파 카리나","resceneWoni":"리센느 원이","resceneMinami":"리센느 미나미","iveJangWonyoung":"아이브 장원영","illitWonhee":"아일릿 원희","nmixxSullyoon":"엔믹스 설윤","hearts2heartsIan":"하츠투하츠 이안","riizeWonbin":"라이즈 원빈","ateezYeosang":"에이티즈 여상","ateezSan":"에이티즈 산","btsJungKook":"방탄소년단 정국","btsV":"방탄소년단 뷔","suga":"슈가","btsJimin":"방탄소년단 지민","iuName":"아이유","leonardoDicaprio":"레오나르도 디카프리오","wernerSchreyer":"베르너 슈라이어","alainDelon":"알랭 드롱","riverPhoenix":"리버 피닉스","bradPitt":"브래드 피트"};
const FIRST=new Map(LIST.map(([id,key,find,plain])=>[id,s=>find.some(r=>r.test(s))||s.includes(plain||NAMES[key])]));

// 이름 책에 있는 사람과 그룹의 번호. 직접 적은 이름은 여기에 없다.
export const PERSON_BOOK = Object.freeze([...Folks.book.keys()]);
// 이 사람(그룹이면 그 멤버까지)이 제목에 나오는지 보는 함수. 이름 책에 없는 사람(직접 적은 이름)은 null 이다.
export function personTest(id) {
  if (typeof id !== 'string' || KIDS.has(id) || !(FIRST.has(id) || Folks.book.has(id))) return null;
  const tests = [id, ...Folks.kidsOf(id)].flatMap(k => [FIRST.get(k), Folks.book.get(k)?.test]).filter(Boolean);
  return text => { const s = String(text || ''); return !!s && tests.some(test => test(s)); };
}
