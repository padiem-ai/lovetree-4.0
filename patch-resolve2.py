import pathlib, re
p = pathlib.Path('tests/v41-header-ia.test.mjs')
s = p.read_text(encoding='utf-8')
pattern = re.compile(r'<<<<<<< HEAD\n(.*?)=======\n.*?>>>>>>> chore/ci-ubuntu-ready-only\n', re.S)
s2, n = pattern.subn(lambda m: m.group(1), s)
assert '<<<<<<<' not in s2
p.write_text(s2, encoding='utf-8')
print('header-ia resolved blocks=', n)
