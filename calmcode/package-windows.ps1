[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Build,
    [string]$Compiler = 'makensis.exe',
    [string]$Output = (Get-Location).Path
)
# Package only a clean output of build.ps1. Never include a user's profile or voice environment.
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $Build).Path
$version = (Get-Content -LiteralPath "$root\calmcode-cli.version" -Raw).Trim()
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Expected a numeric release version' }
$icon = (Resolve-Path "$PSScriptRoot\..\packages\desktop\apps\desktop\assets\calmcode.ico").Path
$work = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString()))
$outFile = Join-Path (Resolve-Path $Output).Path 'CalmCode-Setup-x64.exe'
$files = @('CalmCode.exe','calmcode-cli.exe','calmcode-cli.version','CalmConnect.exe','LICENSE',
    'WINDOWS.md','worktree.ps1','install-voice.ps1','transcribe.py','manual.txt','bin\calmcode.cmd','bin\calmcode-cli.cmd')
$files += Get-ChildItem -LiteralPath "$root\plugins" -File -Recurse | ForEach-Object {
    if ($_.Extension -notin '.js','.ts','.json','.svg','.toml') { throw "Unexpected plugin asset $($_.Name)" }
    [IO.Path]::GetRelativePath($root, $_.FullName)
}
$dirs = [Collections.Generic.HashSet[string]]::new()
$install = foreach ($file in $files) {
    if ($file -match '[$"]' -or !(Test-Path -LiteralPath "$root\$file" -PathType Leaf)) { throw "Invalid file $file" }
    $dir = [IO.Path]::GetDirectoryName($file)
    'SetOutPath "$INSTDIR\' + $dir + '"'
    'File "' + $root + '\' + $file + '"'
    while ($dir) {
        [void]$dirs.Add($dir)
        $dir = [IO.Path]::GetDirectoryName($dir)
    }
}
$uninstall = foreach ($file in $files) { 'Delete "$INSTDIR\' + $file + '"' }
$uninstall += foreach ($dir in ($dirs | Sort-Object Length -Descending)) { 'RMDir "$INSTDIR\' + $dir + '"' }
Set-Content "$work\install.nsh" $install -Encoding utf8BOM
Set-Content "$work\uninstall.nsh" $uninstall -Encoding utf8BOM
& $Compiler /V2 "/DWORK=$work" "/DICON=$icon" "/DOUT=$outFile" "/DVERSION=$version" "$PSScriptRoot\setup.nsi"
if ($LASTEXITCODE) { throw 'NSIS failed' }
Write-Output $outFile
