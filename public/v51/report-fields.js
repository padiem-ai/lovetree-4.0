// 성적표와 과목표가 쓰는 분야(디자인 11판 sift.js). 제목 · 한 줄 · 트리 이름에 그 말이 있으면 그 분야로 센다. AI 가 아니고 서버에 묻지 않는다.
//   내 취향의 분야(taste.js)는 아홉이고 저장되는 열쇠라 그대로 둔다. 여기 것은 세는 데만 쓴다.
const KPOP = /방탄|\bBTS\b|에이티즈|ATEEZ|에스파|aespa|아이브|\bIVE\b|아일릿|ILLIT|라이즈|RIIZE|리센느|RESCENE|엔믹스|NMIXX|하츠투하츠|블랙핑크|BLACKPINK|스키즈|스트레이키즈|stray ?kids|\bTXT\b|코르티스|CORTIS|세븐틴|뉴진스|아이돌|직캠|k-?pop|fancam/i;
export const FIELDS = [['kpop','K팝',KPOP],
  ['music','음악',/음악|노래|라이브|콘서트|연주|피아노|보컬|뮤직|\bmusic\b|\bsong\b|concert|\bM\/?V\b|official video|j-?pop|\bplaylist\b/i],
  ['drama','영화 · 드라마',/드라마|영화|배우|명장면|넷플릭스|디즈니|티빙|웨이브|왓챠|\bnetflix\b|\bOTT\b|drama|movie|film|actor|디카프리오/i],
  ['fun','예능 · 일상',/예능|ㅋㅋ|웃긴|웃참|웃은|브이로그|vlog|funny/i],
  ['react','리액션',/리액션|\breact(s|ion|ions|ing)?\b/i],
  ['sport','스포츠',/선수|야구|축구|배구|농구|골프|올림픽|olympic|sport|ronaldo|messi|\bNBA\b|\bF1\b/i],
  ['beauty','패션 · 뷰티',/패션|코디|스타일링|옷장|룩북|메이크업|화장품|화장법|피부|스킨케어|향수|네일|헤어 ?스타일|올리브영|뷰티|\bfashion\b|\boutfit|\bmakeup\b|skin ?care|\bbeauty\b|\blookbook\b/i],
  ['food','먹방 · 요리',/먹방|요리|맛집|레시피|베이킹|디저트|mukbang|recipe|cooking/i],
  ['nature','반려동물 · 자연',/고양이|강아지|멍멍|야옹|판다|반려|바다|자연|\bcats?\b|\bdogs?\b|puppy|kitten|nature/i],
  ['asmr','ASMR',/\bASMR\b|팅글|빗소리|장작/i],
  ['anime','애니 · 웹툰',/애니|웹툰|만화|지브리|\banime\b|\bmanga\b|ghibli/i],
  ['game','게임',/게임|롤드컵|\bgame(play)?\b|esports|e스포츠|마인크래프트|닌텐도/i],
  ['travel','여행',/여행|호캉스|캠핑|세계일주|\btravel\b|\btrip\b/i],
  ['tech','테크',/아이폰|갤럭시|언박싱|노트북|신제품|로봇|우주|\btech\b|\biphone\b|unboxing|gadget/i],
  ['hobby','취미 · 만들기',/뜨개|프라모델|레고|그림 ?그리기|인테리어|\bDIY\b|자동차|\bdiy\b|crafts?\b/i],
  ['study','공부 · AI',/공부|강의|수업|영어|인공지능|lecture|study|lesson|chatgpt|language model|\bLLM\b/i],
  ['money','투자 · 경제',/투자|주식|경제|부동산|재테크|금리|환율|stock|invest|economy|finance/i]];
export const fieldName = (k) => FIELDS.find((f) => f[0] === k)?.[1] || '';
// 사람 없이 노래 이야기만 있는 것은 음악, 케이팝 낱말이 있으면 케이팝이다
export const fieldFits = (k, m, t) => { const f = FIELDS.find((x) => x[0] === k), say = [t.name, t.subject, m.videoTitle, m.note].filter(Boolean).join(' '); return !!f && f[2].test(say) && !(k === 'music' && KPOP.test(say)); };
