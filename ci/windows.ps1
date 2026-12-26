$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
if ($env:GITHUB_REF_TYPE -eq 'tag' -and $env:GITHUB_REF_NAME -ne "v$version") { throw 'Version mismatch' }
$dir = Join-Path $env:RUNNER_TEMP 'CalmBuild'
./calmcode/build.ps1 -BuildRoot $dir -ParallelCli
$build = (Get-ChildItem "$dir/CalmCode-*" -Directory | Sort-Object Name -Descending | Select-Object -First 1).FullName
if ((& "$build/calmcode-cli.exe" --version) -ne "calmcode-cli v$version") { throw 'CLI version mismatch' }
if ((Get-Item "$build/CalmCode.exe").VersionInfo.ProductVersion -ne $version) { throw 'App version mismatch' }
New-Item -ItemType Directory release | Out-Null
./calmcode/package-windows.ps1 -Build $build -Compiler "${env:ProgramFiles(x86)}\NSIS\makensis.exe" -Output release
7z t release/CalmCode-Setup-x64.exe
python ci/portable.py $build release
