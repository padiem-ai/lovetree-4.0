$ErrorActionPreference='Continue'
Set-Location 'C:Userssjilt2372'
$env:LT_HOME_952_REQUIRE='1'
$env:LT_2372_QA_DIR='G:padiemworklt-2372qa'
node --test --test-name-pattern '2372' tests/v41-home-screen-952.test.mjs 2>&1 | Select-Object -Last 40
Write-Output ('SCREEN2372=' + $LASTEXITCODE)
Write-Output 'SCREEN2372_DONE'