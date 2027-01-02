import { createHmac } from 'node:crypto';
import { ApiError } from './errors.js';

export const REQUEST_RATE_LIMITS = Object.freeze({
  workspace: Object.freeze({
    account: Object.freeze([{limit:15,windowMs:10_000},{limit:90,windowMs:60_000}]),
    ip: Object.freeze([{limit:60,windowMs:10_000},{limit:300,windowMs:60_000}])
  }),
  sharePreview: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}]),
    ip: Object.freeze([{limit:30,windowMs:10_000},{limit:120,windowMs:60_000}])
  }),
  visitRead: Object.freeze({
    account: Object.freeze([{limit:30,windowMs:10_000},{limit:120,windowMs:60_000}]),
    ip: Object.freeze([{limit:30,windowMs:10_000},{limit:120,windowMs:60_000}])
  }),
  visitSave: Object.freeze({
    account: Object.freeze([{limit:5,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  sceneCandidates: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  youtubeSearch: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // #2502: 말로 찾기 — 다른 도우미 판 모드와 같은 분당 한도(같은 키로 센다). 하루 한도는 창구가 맡는다.
  aiAssistFind: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:60_000}])
  }),
  shareCreate: Object.freeze({
    account: Object.freeze([{limit:5,windowMs:10_000},{limit:10,windowMs:60_000}]),
    ip: Object.freeze([{limit:10,windowMs:10_000},{limit:40,windowMs:60_000}])
  }),
  // #2369: 영상별 자동 태그 읽기 — 화면 열기당 한 번이 정상 사용이다.
  videoAutoTagsRead: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}]),
    ip: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // 보안 점검 2026-12-18: 링크 미리보기(oEmbed) — 화면 열기·미리보기 몇 번은 넉넉히 지나간다(계정당 분당 60).
  // 유튜브·틱톡·비메오가 한 통(curl)을 쓰고, 로그인 사용자 기준으로 센다.
  oembed: Object.freeze({
    account: Object.freeze([{limit:60,windowMs:60_000}])
  }),
  // 재생목록 미리보기 — 한 번에 최대 50곱을 읽는 무거운 조회다(계정당 분당 20).
  youtubePlaylist: Object.freeze({
    account: Object.freeze([{limit:20,windowMs:60_000}])
  }),
  // 스카우트 초안(태그 제안) — AI 창구를 부른다(계정당 분당 10).
  scoutDraft: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:60_000}])
  }),
  // #2884 ①단계: 러브트리 5 혼자 놀이 기록 — 끝난 판 하나를 남긴다(계정당 10초 10번·분 30번).
  v5PlaySave: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // #2884 ①단계: 내 놀이 기록 읽기(계정당 분 120번).
  v5PlayRead: Object.freeze({
    account: Object.freeze([{limit:120,windowMs:60_000}])
  }),
  // #3000 묶음 C: 러브트리 5 트리 전용 값 저장·가져오기.
  // #3000 묶음 B: 쪽지 한 줄 저장·보기 모양·접기·기기 첫 값 올리기가 모두 이 한도 하나를 함께 쓴다 —
  // 짧은 순간에 열 번을 넘기기 쉬워(쪽지 네 줄 + 보기 셋 + 올리기 하나 + 공개 켜기) 계정당 10초 20번·분 60번으로 둔다.
  v5ExtrasSave: Object.freeze({
    account: Object.freeze([{limit:20,windowMs:10_000},{limit:60,windowMs:60_000}])
  }),
  // #3000 묶음 C: 트리 전용 값 읽기(로그인 계정·공개 읽기 모두 분 120번).
  v5ExtrasRead: Object.freeze({
    account: Object.freeze([{limit:120,windowMs:60_000}]),
    ip: Object.freeze([{limit:120,windowMs:60_000}])
  }),
  // #3000 묶음 E·F: 놀이 수 읽기(공개)·쓰기(로그인, 하루 1회만 셈).
  v5CountRead: Object.freeze({
    account: Object.freeze([{limit:60,windowMs:10_000},{limit:240,windowMs:60_000}]),
    ip: Object.freeze([{limit:60,windowMs:10_000},{limit:240,windowMs:60_000}])
  }),
  v5CountWrite: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // #3213 80-3: 세계 첫눈 반한 초 — 손님도 노는 놀이라 IP 기준으로 센다(한 영상 한 손님 한 줄).
  v5Taps: Object.freeze({
    ip: Object.freeze([{limit:60,windowMs:10_000},{limit:240,windowMs:60_000}])
  }),
  // #3000 묶음 E: 2인 방 — 만들기·들어가기·차례·나가기(로그인한 참가자만).
  v5Room: Object.freeze({
    account: Object.freeze([{limit:60,windowMs:10_000},{limit:240,windowMs:60_000}])
  }),
  // #3034 4): 방 상태 보기(로그인 전, IP 기준) — 분 120번.
  v5RoomPeek: Object.freeze({
    ip: Object.freeze([{limit:30,windowMs:10_000},{limit:120,windowMs:60_000}])
  }),
  // #3000 묶음 F: 축하 공유 상태 — 주인 쓰기·공개 읽기.
  v5ShareStateSave: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  v5ShareStateRead: Object.freeze({
    account: Object.freeze([{limit:60,windowMs:10_000},{limit:240,windowMs:60_000}]),
    ip: Object.freeze([{limit:60,windowMs:10_000},{limit:240,windowMs:60_000}])
  }),
  // #3000 묶음 D: 러브트리 5 사람 모으기·빠졌다 쓰기(계정당 10초 10번·분 30번).
  v5PeopleWrite: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // #3000 묶음 D: 러브트리 5 러비 목록·사람 화면·내 모으기 읽기(계정·IP 모두 분 120번).
  v5PeopleRead: Object.freeze({
    account: Object.freeze([{limit:120,windowMs:60_000}]),
    ip: Object.freeze([{limit:120,windowMs:60_000}])
  }),
  // #3021: 러브트리 5 발견 게시물 — 쓰기(올리기·고치기·지우기·반응, 계정당 10초 10번·분 30번).
  v5DiscoveryWrite: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // #3021: 발견 게시물 공개 읽기(계정·IP 모두 분 120번).
  v5DiscoveryRead: Object.freeze({
    account: Object.freeze([{limit:120,windowMs:60_000}]),
    ip: Object.freeze([{limit:120,windowMs:60_000}])
  }),
  // #3021 6번(취향 월드컵 작품): 월드컵 쓰기(만들기·고치기·지우기·참여, 계정당 10초 10번·분 30번).
  v5CupWrite: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // #3021 6번: 월드컵 공개 읽기(계정·IP 모두 분 120번).
  v5CupRead: Object.freeze({
    account: Object.freeze([{limit:120,windowMs:60_000}]),
    ip: Object.freeze([{limit:120,windowMs:60_000}])
  }),
  // #3021 5·7번: 계정별 동의(나라 공개·닮은 러비 매칭 참여) 쓰기 — 계정당 10초 10번·분 30번.
  v5ConsentWrite: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // #3021 5·7번: 계정별 동의 읽기 — 계정당 분 120번.
  v5ConsentRead: Object.freeze({
    account: Object.freeze([{limit:120,windowMs:60_000}])
  }),
  // #3213: 내가 고른 캐릭터 읽기·쓰기 — 동의와 같은 한도.
  v5CharacterRead: Object.freeze({
    account: Object.freeze([{limit:120,windowMs:60_000}])
  }),
  v5CharacterWrite: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // #3213: 닮은 러비 찾기 — 견주는 일이 무거워 계정당 10초 10번·분 30번.
  v5KinRead: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // #3182: 약관 동의 읽기·쓰기.
  agreementRead: Object.freeze({
    account: Object.freeze([{limit:120,windowMs:60_000}])
  }),
  agreementWrite: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // #3063: 이야기책 보내기. 보낼 때마다 사본과 공개 링크가 생기므로 계정당 한 시간에 6번.
  v5StorySend: Object.freeze({
    account: Object.freeze([{limit:6,windowMs:60*60_000}])
  }),
  // #3213: 내 채널 목록. 화면을 열 때 한 번이다.
  v5ChannelRead: Object.freeze({
    account: Object.freeze([{limit:60,windowMs:60_000}])
  }),
  // #3213: 따라가기·그만·알림. 주소를 알아보는 일은 서비스가 분당 20번으로 한 번 더 막는다.
  v5ChannelWrite: Object.freeze({
    account: Object.freeze([{limit:20,windowMs:60_000}])
  }),
  // #3063: 이야기책 읽기. 책 하나는 한 번의 읽기다. 다른 공개 읽기와 같이 계정·IP 모두 분 120번.
  v5StoryRead: Object.freeze({
    account: Object.freeze([{limit:120,windowMs:60_000}]),
    ip: Object.freeze([{limit:120,windowMs:60_000}])
  }),
  // #3063: 이야기책 없애기·신고. 보내기 횟수와 나누어, 없애거나 알리는 일을 보내기 한도에 묶지 않는다.
  v5StoryManage: Object.freeze({
    account: Object.freeze([{limit:10,windowMs:10_000},{limit:30,windowMs:60_000}])
  }),
  // #3213: 체험 기록 읽기·쓰기 — 화면을 열 때 읽고, 바꿀 때마다 보낸다(동의와 같은 한도).
  v5CoverRead: Object.freeze({account:Object.freeze([{limit:120,windowMs:60_000}])}),
  v5CoverWrite: Object.freeze({account:Object.freeze([{limit:20,windowMs:10_000},{limit:60,windowMs:60_000}])}),
  v5KeepRead: Object.freeze({
    account: Object.freeze([{limit:120,windowMs:60_000}])
  }),
  v5KeepWrite: Object.freeze({
    account: Object.freeze([{limit:20,windowMs:10_000},{limit:60,windowMs:60_000}])
  }),
  // #3376: 회원의 짧은 글(공연 속마음 등) 읽기 · 공감과 삭제 · 저장 · 신고.
  v5PostRead: Object.freeze({
    account: Object.freeze([{limit:120,windowMs:60_000}]),
    ip: Object.freeze([{limit:120,windowMs:60_000}])
  }),
  v5PostWrite: Object.freeze({
    account: Object.freeze([{limit:20,windowMs:10_000},{limit:60,windowMs:60_000}])
  }),
  // 내 춤: 한 번에 몇 MB 가 오가므로 저장과 열기를 따로 낮게 둔다.
  v5DanceSave: Object.freeze({
    account: Object.freeze([{limit:6,windowMs:60_000},{limit:40,windowMs:60*60_000}])
  }),
  v5DanceRead: Object.freeze({
    account: Object.freeze([{limit:30,windowMs:60_000},{limit:300,windowMs:60*60_000}]),
    ip: Object.freeze([{limit:30,windowMs:60_000},{limit:300,windowMs:60*60_000}])
  }),
  // 러비들이 멈춘 초: 공개 순간을 견주는 읽기라 조금 낮게 둔다.
  v5StopsRead: Object.freeze({
    account: Object.freeze([{limit:20,windowMs:10_000},{limit:60,windowMs:60_000}]),
    ip: Object.freeze([{limit:20,windowMs:10_000},{limit:60,windowMs:60_000}])
  }),
  // 쓰는 동안 저절로 저장되는 글이라 한 시간의 수로도 막는다. 가장 긴 창(한 시간)은 늘리지 않는다.
  v5SaySave: Object.freeze({
    account: Object.freeze([{limit:20,windowMs:10_000},{limit:120,windowMs:60*60_000}])
  }),
  v5PostReport: Object.freeze({
    account: Object.freeze([{limit:6,windowMs:60_000}])
  }),
  // 보안 점검 2026-12-18: 본인 것만 바꾸는 쓰기 — 화면에서 몇 번 누르기는 넉넉히 지나간다.
  selfWrite: Object.freeze({
    account: Object.freeze([{limit:30,windowMs:10_000},{limit:120,windowMs:60_000}])
  }),
  // 공개 읽기 — 화면 한 번에 몇 개씩 부르고 둘러보기를 넘겨도 넉넉히 지나간다(계정·아이피 각각).
  publicRead: Object.freeze({
    account: Object.freeze([{limit:60,windowMs:10_000},{limit:240,windowMs:60_000}]),
    ip: Object.freeze([{limit:60,windowMs:10_000},{limit:240,windowMs:60_000}])
  }),
  // 도우미 상태 읽기 — 화면·판을 열 때 한 번씩 부른다(계정당 분당 60).
  aiAssistStatus: Object.freeze({
    account: Object.freeze([{limit:60,windowMs:60_000}])
  }),
  // 게시판 덧붙임 붙이기·고치기·지우기 — 기존 붙이기 한도와 같은 창(계정당 10분 20).
  boardFollowup: Object.freeze({
    account: Object.freeze([{limit:20,windowMs:10*60_000}])
  })
});

// #3135: 가장 긴 창. 횟수 줄은 이 창이 끝난 뒤에만 삭제한다. 더 긴 한도를 더하면 저절로 따라 늘어난다.
export const LONGEST_RATE_WINDOW_MS = Math.max(...Object.values(REQUEST_RATE_LIMITS)
  .flatMap(limits => Object.values(limits).flat()).map(({windowMs}) => windowMs));

export function trustedClientIp(request, trusted = false) {
  if (!trusted) return null;
  const raw = request?.headers?.['x-lovetree-client-ip'];
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  return /^[0-9A-Fa-f.:]{3,64}$/.test(value) ? value : null;
}

export function retryAfterHeaders(headers, error) {
  const seconds = error?.details?.retryAfterSeconds;
  return Number.isSafeInteger(seconds) && seconds > 0 ? {...headers, 'retry-after': String(seconds)} : headers;
}

export function rateIpDigest(secret, productId, clientIp) {
  const key = typeof secret === 'string' ? secret.trim() : '';
  if (key.length < 32 || typeof productId !== 'string' || !productId || typeof clientIp !== 'string' || !clientIp) return '';
  return createHmac('sha256', createHmac('sha256', key).update('lovetree:rate-ip').digest())
    .update(JSON.stringify([productId, clientIp])).digest('hex');
}

export function createRateLimiter({now=()=>Date.now(),windowMs=60_000,message='잠시 뒤 다시 시도해 주세요.',store=null,secret=''}={}){
  const ipSecret = typeof secret === 'string' ? secret.trim() : '';
  const hits=new Map(), windows=new Map();
  function prune(){
    const at=now();
    for(const [key,list] of hits){
      const span=windows.get(key)||windowMs;
      const start=Math.floor(at/span)*span;
      const fresh=list.filter(time=>time>=start);
      if(fresh.length)hits.set(key,fresh);
      else{hits.delete(key);windows.delete(key);}
    }
  }
  function memoryRate(key,limit,customMessage,span,cost){
    prune();
    const at=now(),start=Math.floor(at/span)*span;
    let list=hits.get(key);
    if(!list||windows.get(key)!==span||!list.length||list[0]<start){
      list=[];hits.set(key,list);windows.set(key,span);
    }
    if(list.length+cost>limit){
      const retryAfterSeconds=Math.max(1,Math.ceil((start+span-at)/1000));
      throw new ApiError(429,'rate_limited',customMessage,{retryAfterSeconds});
    }
    for(let n=0;n<cost;n+=1)list.push(at);
  }
  // cost: 한 번의 요청이 여러 개를 물으면 그 수만큼 센다(#3135).
  function rate(key,limit,customMessage=message,span=windowMs,cost=1){
    const scopedKey=span===windowMs?key:`${key}\0${span}`;
    if(store?.rate){
      return Promise.resolve(store.rate({key:scopedKey.replaceAll('\0','|'),limit,windowMs:span,message:customMessage,cost})).catch(error=>{
        if(error instanceof ApiError)throw error;
        throw new ApiError(503,'rate_limit_unavailable','요청 수 확인을 잠시 할 수 없어요.');
      });
    }
    memoryRate(scopedKey,limit,customMessage,span,cost);
  }
  async function rateWindows(key,specs,customMessage=message,cost=1){
    for(const spec of specs)await rate(key,spec.limit,customMessage,spec.windowMs,cost);
  }
  return {rate,rateWindows,prune,hits,digestIp:(productId,clientIp)=>ipSecret?rateIpDigest(ipSecret,productId,clientIp):''};
}

export async function rateRequest(limiter,{productId,scope,subjectId,clientIp=null,account,ip=[],accountWindows=account,ipWindows=ip,message,cost=1}={}){
  if(!limiter)return;
  const base=`${productId}\0${scope}`;
  // 로그인한 쓰기는 계정별로 센다. 같은 네트워크의 다른 계정까지 묶지 않는다.
  if(typeof subjectId==='string'&&subjectId){
    await limiter.rateWindows(`${base}\0account\0${subjectId}`,accountWindows,message,cost);
  }else if(clientIp){
    // 계정 확인 전 요청만 프록시가 확인한 IP로 센다. 비밀 값을 섞은 요약값으로만 남긴다.
    const ip=limiter.digestIp?.(productId,clientIp)||clientIp;
    await limiter.rateWindows(`${base}\0ip\0${ip}`,ipWindows,message,cost);
  }
}
