// 에이전트 화면이 쓰는 길: 찾는 규칙은 same-core.js 에 있고(AI 창도 같은 것을 쓴다), 여기서는 이 화면의 회원 층만 붙인다.
import { first } from '../vip/member.js';
import * as core from './same-core.js';
export const { dayOf, whoIn, pick, WHY } = core;
const member = async () => { await first; return !!window.VipMember?.id; };
export const sameTime = (text) => core.sameTime(text, member);
export const hunt = (text) => core.hunt(text, member);
