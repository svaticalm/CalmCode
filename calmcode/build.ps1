# Windows x64, PowerShell 7. Run with Bun 1.4.4, Rust 1.99.1 and Visual Studio C++ Build Tools.
[CmdletBinding()]
param([string]$BuildRoot = 'C:\CalmCodeBuild', [switch]$ParallelCli)
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$repo = Split-Path $PSScriptRoot
$env:CARGO_HOME = Join-Path $BuildRoot 'cargo'
$env:CARGO_TARGET_DIR = Join-Path $BuildRoot 'target'
if (Test-Path "$BuildRoot\rustup") {
    $env:RUSTUP_HOME = "$BuildRoot\rustup"
    $env:PATH = "$env:CARGO_HOME\bin;$env:PATH"
}
$env:RUSTUP_TOOLCHAIN = '1.99.1'
$env:OPENCODE_VERSION = (Get-Content "$repo\package.json" -Raw | ConvertFrom-Json).version
$env:OPENCODE_CHANNEL = 'calmcode'
$env:OPENCODE_RUNE_WINDOW_TITLE = 'CalmCode'
# Match Windows release signing requirements even in dev-fast builds.
$env:OPENCODE_BROWSER_ENGINE_SOURCE = 'https://opencode.ai/update/api/latest/browser-engine/opencode'
$env:OPENCODE_BROWSER_ENGINE_TRUST = 'publisher:Anomaly Innovations, Inc https://anoma.ly/'
$env:OPENCODE_RUNE_BUNDLE_ID = 'com.calmcode.desktop'
$env:OPENCODE_RUNE_URL_SCHEME = 'calmcode'
$env:OPENCODE_RUNE_VERSION = $env:OPENCODE_VERSION
$env:OPENCODE_RUNE_SERVICE_FILE = 'service-calmcode.json'
Push-Location $repo
try {
    $compileCli = {
        param($repo)
        $ErrorActionPreference = 'Stop'
        $PSNativeCommandUseErrorActionPreference = $true
        Set-Location $repo
        bun install --ignore-scripts --frozen-lockfile --filter opencode --filter '@opencode/cli' --filter '@opencode/script' 2>&1 | ForEach-Object { "$_" }
        bun "$repo\calmcode\website\build.ts" 2>&1 | ForEach-Object { "$_" }
        Set-Location "$repo\packages\cli"
        bun run build --single --skip-install --skip-web-ui 2>&1 | ForEach-Object { "$_" }
    }
    $cliJob = $null
    if ($ParallelCli) {
        $cliJob = Start-Job -ScriptBlock $compileCli -ArgumentList $repo
    } else {
        & $compileCli $repo
    }
    Set-Location "$repo\packages\desktop"
    cargo fetch --locked --target x86_64-pc-windows-msvc
    # Patch only CalmCode's dedicated dependency checkout. Verify the complete pinned revision.
    $rune = Get-Item "$env:CARGO_HOME\git\checkouts\rune-*\d2a0133"
    if ((git -C $rune.FullName rev-parse HEAD) -ne 'd2a013388cea7e5d9e11986ecf7d385a30f89bba') {
        throw 'Recheck the Rune topology patch against the new dependency.'
    }
    $patch = Join-Path $PSScriptRoot 'rune-topology.patch'
    if (Select-String -Quiet -SimpleMatch 'unchanged cur_topo diverged' -Path "$($rune.FullName)\crates\rune-runtime-paint\src\runtime\paint\keep\topo.rs") {
        git -C $rune.FullName apply $patch
        cargo clean -p rune-runtime-paint --profile dev-fast
    }
    git -C $rune.FullName apply --reverse --check $patch
    $a11y = Join-Path $PSScriptRoot 'rune-accessibility.patch'
    if (!(Select-String -Quiet -SimpleMatch 'Sort a separate view for binary searches' -Path "$($rune.FullName)\crates\rune-runtime-a11y\src\a11y\tree\update.rs")) {
        git -C $rune.FullName apply $a11y
        cargo clean -p rune-runtime-a11y --profile dev-fast
    }
    git -C $rune.FullName apply --reverse --check $a11y
    $ranges = Join-Path $PSScriptRoot 'rune-paint-ranges.patch'
    $slices = Join-Path $rune.FullName 'crates/rune-runtime-paint/src/runtime/paint/keep/slices.rs'
    if (!(Select-String -Quiet -SimpleMatch 'fn previous_ranges_valid' -Path $slices)) {
        git -C $rune.FullName apply $ranges
        cargo clean -p rune-runtime-paint --profile dev-fast
    }
    $resources = Join-Path $PSScriptRoot 'rune-retained-resources.patch'
    if (!(Select-String -Quiet -SimpleMatch 'fn retained_resources_valid' -Path $slices)) {
        git -C $rune.FullName apply --reverse --check $ranges
        git -C $rune.FullName apply $resources
        cargo clean -p rune-runtime-paint --profile dev-fast
    }
    git -C $rune.FullName apply --reverse --check $resources
    cargo build --locked -p opencode-desktop --profile dev-fast --no-default-features --features knobs
    if ($cliJob) {
        Receive-Job $cliJob -Wait -ErrorAction Stop
        if ($cliJob.State -ne 'Completed') { throw 'CLI build failed' }
        Write-Host "CLI finished at $($cliJob.PSEndTime.ToUniversalTime().ToString('o'))"
    }
    $output = Join-Path $BuildRoot ('CalmCode-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
    New-Item -ItemType Directory -Path $output | Out-Null
    Copy-Item "$env:CARGO_TARGET_DIR\dev-fast\opencode-desktop.exe" "$output\CalmCode.exe"
    bun build "$repo\packages\core\integration\main.ts" --compile --outfile "$output\CalmConnect.exe"
    Copy-Item '..\cli\dist\cli-windows-x64\bin\calmcode-cli.exe' "$output\calmcode-cli.exe"
    Set-Content "$output\calmcode-cli.version" $env:OPENCODE_VERSION -Encoding ascii
    New-Item -ItemType Directory -Path "$output\plugins" | Out-Null
    Get-ChildItem -LiteralPath 'plugins' | Where-Object Name -NotIn 'updater','usage','connect' | Copy-Item -Destination "$output\plugins" -Recurse
    Copy-Item "$repo\LICENSE" $output
    Copy-Item "$PSScriptRoot\bin" $output -Recurse
    Copy-Item "$PSScriptRoot\website\dist\llms-full.txt" "$output\manual.txt"
    if ((Get-Content "$output\calmcode-cli.version" -Raw).Trim() -ne (Get-Content "$PSScriptRoot\website\dist\docs\api\openapi.json" -Raw | ConvertFrom-Json -AsHashtable -Depth 200).info.version) {
        throw 'CalmCode manual and service versions differ.'
    }
    Copy-Item "$PSScriptRoot\worktree.ps1","$PSScriptRoot\WINDOWS.md" $output
    Copy-Item "$PSScriptRoot\install-voice.ps1","$PSScriptRoot\transcribe.py" $output
    Write-Output $output
} finally {
    if ($cliJob) { Remove-Job $cliJob -Force }
    Pop-Location
}
