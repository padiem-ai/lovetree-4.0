// 작품 화면을 열 때만 받는 한국어 사전.
const KO={
 "workDrama":"드라마",
 "workFilm":"영화",
 "workAi":"AI 드라마",
 "workGem":"비밀 보석함 열기",
 "workGenre":"갈래",
 "workEra":"나온 때",
 "workAllYears":"모든 해",
 "workBefore80":"80년대까지",
 "workDecade":"{x}년대",
 "workMost":"많이 본 순",
 "workRecent":"새 작품 순",
 "workOlder":"옛 작품 순",
 "workName":"가나다순",
 "workViewAll":"모두 보기 {n}",
 "workContinue":"▶ {era} {kind} 이어 보기",
 "workMostAi":"많이 본 AI 드라마",
 "workMostNow":"요즘 많이 본 {x}",
 "workMostEver":"역대 많이 본 {x}",
 "workMostEra":"{era} 많이 본 {kind}"
};
export const WK=(k,v={})=>(KO[k]||k).replace(/\{(\w+)\}/g,(_,x)=>v[x]??'');
