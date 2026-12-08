$ErrorActionPreference='Continue'
Set-Location 'C:Userssjilt2372'
git fetch --quiet origin ai/com1-2372-first-tree-guide
git checkout --quiet FETCH_HEAD -- .
npm run build 2>&1 | Select-Object -Last 2
Write-Output ('BUILD=' + $LASTEXITCODE)
node tools/v41-modulepreload.mjs --check
Write-Output ('PRELOAD=' + $LASTEXITCODE)
$env:LT_HOME_952_REQUIRE='1'
$env:LT_2372_QA_DIR='G:padiemworklt-2372qa'
node --test --test-name-pattern '2372' tests/v41-home-screen-952.test.mjs 2>&1 | Select-Object -Last 45
Write-Output ('SCREEN2372=' + $LASTEXITCODE)
Write-Output 'SCREEN2372_DONE'