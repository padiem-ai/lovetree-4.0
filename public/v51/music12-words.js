// 음악 칸을 열 때 받는 한국어 글.
const KO={
 song:'노래 순위',stage:'가수 무대',cam:'멤버 직캠',show:'방송마다',moreArtists:'가수 더 보기',moreTeams:'팀 더 보기',many:'많은 순',new:'새 영상 순',name:'가나다순',
 all:'모두',era:'부른 때',now:'요즘',older:'90년대까지',decade:'{x}년대',artistSearch:'가수 이름으로 찾기',camSearch:'팀 · 멤버 이름으로 찾기',showSearch:'방송 이름으로 찾기',
 stageCount:'무대 {n}개',camCount:'직캠 {n}개',artists:'가수 {n}팀 · 무대 {m}개',teams:'팀 {n} · 직캠 {m}개',shows:'방송 {n}곳 · 무대 {m}개',broadcast:'방송과 라이브',fresh:'새 영상',
 year:'우리나라 해마다',month:'우리나라 달마다',us:'빌보드 연말 순위',criteria:'무엇을 기준으로 한 순위',allYears:'모든 해',when:'나온 때',latest:'최신순',earliest:'옛날순',
 yearSay:'음악방송(가요톱10 · 인기가요 · 뮤직뱅크)에서 자료에 기록된 1위 횟수 순 · 자료 집계일은 확인되지 않았어요.',
 monthSay:'그 달 음악방송에서 자료에 기록된 1위 횟수가 가장 많은 곡 · 공동 최다도 표시해요. 자료 집계일은 확인되지 않았어요.',
 usSay:'빌보드 연말 순위를 참고한 모음 · 공식 제휴가 아니며 발표일과 자료에 없는 순위는 확인되지 않았어요.',
 yearTitle:'{y}년 1위 노래',monthTitle:'{y}년, 달마다 1위',usTitle:'{y}년 빌보드 연말 순위 · 자료 {n}곡',
 play:'▶ 이어 듣기',topKr:'▶ 1위 횟수 상위 {n}곡 거꾸로',topUs:'▶ 10위~1위 중 자료 {n}곡',allSongs:'자료 {n}곡',allPlay:'트리로 이어 듣기',
 wins:'1위 {n}번',tied:'공동 최다',monthN:'{m}월',rank:'{n}위',perform:'{x} 무대 ›',artistChart:'{x} 순위 노래 ›',notFound:'그 이름의 자료는 아직 없어요'
};
export const MW=(k,v={})=>(KO[k]||k).replace(/\{(\w+)\}/g,(_,x)=>v[x]??'');
