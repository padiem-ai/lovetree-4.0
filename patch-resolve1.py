import pathlib
p = pathlib.Path('tests/updates-screen-611.test.mjs')
s = p.read_text(encoding='utf-8')

# C1: heading/kinds — keep main (HEAD) version
a = s.index('<<<<<<< HEAD')
b = s.index('>>>>>>> chore/ci-ubuntu-ready-only') + len('>>>>>>> chore/ci-ubuntu-ready-only')
head_block = s[s.index('\n', a) + 1:s.index('=======', a)]
s = s[:a] + head_block.rstrip('\n') + s[b:]

# history stub: generalize 4.1.21 -> latestVersion
s = s.replace("const release = UPDATES_JSON.findIndex(entry => entry.version === '4.1.21');\n  assert.notEqual(release, -1, '4.1.21 실제 새 소식이 남아 있다');",
              "const release = UPDATES_JSON.findIndex(entry => entry.version === latestVersion);\n  assert.notEqual(release, -1, '최신 실제 새 소식이 남아 있다');")

# C2: addInitScript seen arg + route stub
old2 = """<<<<<<< HEAD
        });
        await ctx.route('**/v41/updates.json', route => route.fulfill({ json: history }));
=======
        }, previousVersion);
>>>>>>> chore/ci-ubuntu-ready-only"""
new2 = """        }, previousVersion);
        await ctx.route('**/v41/updates.json', route => route.fulfill({ json: history }));"""
assert old2 in s
s = s.replace(old2, new2)

# C3: heading generic + expand generic (replace conflict + main hard-coded expand block)
old3 = """<<<<<<< HEAD
        assert.match(await version.locator('h2').textContent(),/러브트리 4\\.1\\.21/);
=======
        assert.match(await version.locator('h2').textContent(),new RegExp('러브트리 ' + latestVersion.replaceAll('.','\\\\.')));
        const newestItems=version.locator('li');
        const expandBtn=version.locator('[data-updates-expand]').first();
        if (await expandBtn.count()) await expandBtn.click();
        const expectedLines=latest.items.length;
        await page.waitForFunction((n)=>document.querySelectorAll('#updates-list .updates-version[data-active="true"] li').length===n,expectedLines,{timeout:8000});
        assert.equal(await newestItems.count(),expectedLines,'확정 문구 전체 줄');
>>>>>>> chore/ci-ubuntu-ready-only
        await page.waitForFunction(()=>!document.getElementById('account-avatar').classList.contains('has-dot'));
        const newestItems=version.locator('li');
        assert.equal(await newestItems.count(),6,'처음에는 여섯 줄만 보인다');
        const more=version.getByRole('button',{name:'더 보기 (4개)',exact:true});
        await more.click();
        assert.equal(await newestItems.count(),10,'펼치면 확정 문구 열 줄이 모두 보인다');
        assert.equal(await more.count(),0,'펼친 뒤 더 보기 단추가 남지 않는다');"""
new3 = """        assert.match(await version.locator('h2').textContent(),new RegExp('러브트리 ' + latestVersion.replaceAll('.','\\\\.')));
        await page.waitForFunction(()=>!document.getElementById('account-avatar').classList.contains('has-dot'));
        const newestItems=version.locator('li');
        const totalLines=latest.items.length;
        assert.equal(await newestItems.count(),Math.min(6,totalLines),'처음에는 여섯 줄만 보인다');
        if (totalLines > 6) {
          const more=version.getByRole('button',{name:`더 보기 (${totalLines - 6}개)`,exact:true});
          await more.click();
          assert.equal(await newestItems.count(),totalLines,'펼치면 확정 문구 전체 줄이 모두 보인다');
          assert.equal(await more.count(),0,'펼친 뒤 더 보기 단추가 남지 않는다');
        }"""
assert old3 in s, 'C3 not found'
s = s.replace(old3, new3)

# rows length: generalize 10 -> totalLines (latest items)
s = s.replace("assert.equal(sizes.rows.length,10,'펼친 최신 판 열 줄의 넘침을 모두 잰다');",
              "assert.equal(sizes.rows.length,totalLines,'펼친 최신 판 전체 줄의 넘침을 모두 잰다');")

assert '<<<<<<<' not in s and '>>>>>>>' not in s
p.write_text(s, encoding='utf-8')
print('updates-screen-611 resolved')
