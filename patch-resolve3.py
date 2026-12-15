import pathlib, re
files = [
 'tests/v41-i18n-overflow-2562.test.mjs',
 'tests/v41-moment-detail-2230.test.mjs',
 'tests/v41-tree-check-2521.test.mjs',
 'tests/v41-tree-layout-777.test.mjs',
]
pattern = re.compile(r'<<<<<<< HEAD\n(.*?)=======\n.*?>>>>>>> chore/ci-ubuntu-ready-only\n', re.S)
for f in files:
    p = pathlib.Path(f)
    s = p.read_text(encoding='utf-8')
    s2, n = pattern.subn(lambda m: m.group(1), s)
    assert '<<<<<<<' not in s2, f
    p.write_text(s2, encoding='utf-8')
    print(f, 'blocks=', n)
