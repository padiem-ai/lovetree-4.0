import { definitions, localTools } from './tool-policy.mjs';

export const catalog = [...localTools];

export function toolsFor(context, access) {
  const tools = definitions(catalog, context, access);
  if (tools.length > 32 || new Set(tools.map(tool => tool.name)).size !== tools.length) return [];
  return tools;
}
