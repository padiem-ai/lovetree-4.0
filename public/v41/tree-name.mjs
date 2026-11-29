// #1693: Classic and module entry points use the same tree-title rules.
import './tree-name.js';

const rules = globalThis.LTTreeName;
export const AUTO_TITLE_SUFFIX = rules.AUTO_TITLE_SUFFIX;
export const autoTreeTitle = (subject) => rules.autoTreeTitle(subject);
export const displayTreeTitle = (title) => rules.displayTreeTitle(title);
export const hasAutoTitleSuffix = (title) => rules.hasAutoTitleSuffix(title);
