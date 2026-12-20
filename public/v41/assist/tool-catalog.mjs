import { definitions, localTools } from './tool-policy.mjs';

import { frameTools } from './tool-frames.mjs';
import { openTools } from './tool-open.mjs';

import { entryTools } from './tool-entry.mjs';
import { navigationTools } from './tool-navigation.mjs';

export const catalog = [...localTools, ...openTools, ...frameTools, ...navigationTools, ...entryTools];

// #2989: 창구 계약은 한 요청의 도구 선언을 32개까지 받는다. tree_tidy가 더해져 트리·지도 화면이 33개가 되면서
// 문맥을 붙인 ask 요청 전체가 400(assist_bad_request)으로 거절됐다 — 앞의 우선 도구(쓰기·정리·새 트리)를 남기고 뒤에서 덜어 32개를 지킨다.
export const ASSIST_TOOLS_LIMIT = 32;
export function toolsFor(context, access) {
  const tools = definitions(catalog, context, access);
  if (new Set(tools.map(tool => tool.name)).size !== tools.length) return [];
  return tools.length > ASSIST_TOOLS_LIMIT ? tools.slice(0, ASSIST_TOOLS_LIMIT) : tools;
}
