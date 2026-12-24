# Offline inference. Only the installer needs the network for missing dependencies.
param([string]$InstallDir = "$env:LOCALAPPDATA\Programs\CalmCode", [string]$ModelDir)
$ErrorActionPreference = 'Stop'
$voice = Join-Path $InstallDir 'voice'
$revision = 'ebe41f70d5b6dfa9166e2c581c45c9c0cfc57b66'
if (!$ModelDir) { $ModelDir = Join-Path $HOME ".cache\huggingface\hub\models--Systran--faster-whisper-base\snapshots\$revision" }
$files = @{
    'model.bin' = 'D01C3014881C9C6F3133C182F3D2887EB6CA1C789A7538C5C007196857A0A6A9'
    'config.json' = '56A6D8110D311F19C8F0471E562832C7527F146B567275BFCA59FCF7C184DA9A'
    'tokenizer.json' = 'FB7B63191E9BB045082C79FD742A3106A12C99513AB30DF4A0D47FA6CB6FD0AB'
    'vocabulary.txt' = '34CE3FE1C5041027B3F8D42912270993F986DBC4BB34CF27F951E34A1E453913'
}
$python = Join-Path $voice 'Scripts\python.exe'
if (!(Test-Path -LiteralPath $python)) {
    python -m venv $voice
    if ($LASTEXITCODE) { throw 'Python venv failed' }
}
& $python -m pip install --only-binary=:all: faster-whisper==1.2.1 ctranslate2==4.9.1 av==16.1.0
if ($LASTEXITCODE) { throw 'Whisper installation failed' }
$model = Join-Path $voice 'whisper-base'
New-Item -ItemType Directory -Force -Path $model | Out-Null
foreach ($name in $files.Keys) {
    $target = Join-Path $model $name
    if ((Test-Path -LiteralPath $target) -and (Get-FileHash -LiteralPath $target).Hash -eq $files[$name]) { continue }
    $source = Join-Path $ModelDir $name
    $temp = "$target.partial"
    if (Test-Path -LiteralPath $source) {
        [System.IO.File]::Copy($source, $temp, $true)
    } else {
        Invoke-WebRequest "https://huggingface.co/Systran/faster-whisper-base/resolve/$revision/$name" -OutFile $temp
    }
    if ((Get-FileHash -LiteralPath $temp).Hash -ne $files[$name]) { throw "Invalid Whisper file: $name" }
    Move-Item -LiteralPath $temp -Destination $target -Force
}
Copy-Item -LiteralPath "$PSScriptRoot\transcribe.py" -Destination "$voice\pending.py"
& $python -I -X utf8 "$voice\pending.py" --check
if ($LASTEXITCODE) { throw 'Could not load the multilingual model' }
Move-Item -LiteralPath "$voice\pending.py" -Destination "$voice\transcribe.py" -Force
