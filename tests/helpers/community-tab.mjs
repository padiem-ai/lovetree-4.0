// #2543 보충: 휴대폰 [트리·순간]은 접은 단추 + 목록으로 고르고, PC는 펼친 탭 단추를 그대로 누른다.
export async function clickCommunityTab(page, which) {
  const narrow = await page.evaluate(() => matchMedia('(max-width: 780px)').matches).catch(() => false);
  if (narrow) {
    await page.locator('.community-mobile-tabs-button').click();
    await page.locator(`.community-mobile-tabs-menu .community-sort-option[data-tab="${which}"]`).click();
  } else {
    await page.locator(which === 'moments' ? '#community-tab-moments' : '#community-tab-trees').click();
  }
}
