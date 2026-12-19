import { definitions, localTools } from './tool-policy.mjs';

import { frameTools } from './tool-frames.mjs';
import { openTools } from './tool-open.mjs';

import { entryTools } from './tool-entry.mjs';
import { navigationTools } from './tool-navigation.mjs';

export const catalog = [...localTools, ...openTools, ...frameTools, ...navigationTools, ...entryTools];

export function toolsFor(context, access) {
  const tools = definitions(catalog, context, access);
  // #2989: tree_tidy 도구가 더해져 화면별 도구가 33개까지 는다.
  if (tools.length > 33 || new Set(tools.map(tool => tool.name)).size !== tools.length) return [];
  return tools;
}
