// #1367: click the visible tree selector in the active screen instead of the removed header control.
// #2134: 펼친 책(서재 리더) 머리줄에도 같은 클래스의 단추가 생겼으므로 도구 줄 쪽으로 범위를 좁힌다.
export async function clickToolbarTreeChoice(page) {
  const choice = page.frameLocator('iframe#view').locator('.lt-screen-toolbar button.lt-toolbar-tree-choice');
  if (!(await choice.isVisible().catch(() => false))) {
    await page.locator('[data-view="track32-bookshelf.html"]').first().evaluate(button => button.click());
  }
  await choice.click();
}
export async function treeChoiceExpanded(page) {
  return page.frameLocator('iframe#view').locator('.lt-screen-toolbar button.lt-toolbar-tree-choice').getAttribute('aria-expanded');
}
export async function treeChoiceFocused(page) {
  return page.frameLocator('iframe#view').locator('.lt-screen-toolbar button.lt-toolbar-tree-choice').evaluate(button => document.activeElement === button);
}
