import { definitions, localTools } from './tool-policy.mjs';

import { frameTools } from './tool-frames.mjs';
import { openTools } from './tool-open.mjs';

import { entryTools } from './tool-entry.mjs';
import { navigationTools } from './tool-navigation.mjs';

export const catalog = [...localTools, ...openTools, ...frameTools, ...navigationTools, ...entryTools];

export function toolsFor(context, access) {
  const tools = definitions(catalog, context, access);
  if (tools.length > 32 || new Set(tools.map(tool => tool.name)).size !== tools.length) return [];
  return tools;
}
