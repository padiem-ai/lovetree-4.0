// 에이전트를 여는 차례: 누구인가(이 기기에 앞 회원의 것이 남아 있을 때만 기다린다) → 내 트리에 심는 길(다가가기의 bridge.js)
import { first, owned, script } from '../vip/member.js';
export const BAG = 'vip1633.agentBag';
export const ready = (async () => { if (owned) await first; await script('/v51/vip/bridge.js'); })();
