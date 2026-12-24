# Run inside the target repository. Never merges, deletes or resets changes.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidateSet('Create','Check')][string]$Action,
    [Parameter(Mandatory)][ValidatePattern('^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$')][string]$Name
)
$ErrorActionPreference = 'Stop'
$root = git rev-parse --show-toplevel
if ($LASTEXITCODE -ne 0) { throw 'Откройте репозиторий Git.' }
$branch = "calm/$Name"
$folder = Join-Path (Split-Path $root) ((Split-Path $root -Leaf) + "-calm-$Name")
if ($Action -eq 'Create') {
    if (Test-Path -LiteralPath $folder) { throw "Папка уже существует — $folder" }
    git worktree add -b $branch -- $folder HEAD
    if ($LASTEXITCODE -ne 0) { throw 'Git не смог создать рабочее дерево.' }
    Write-Output $folder
    return
}
$ref = "refs/heads/$branch"
$tip = git rev-parse --verify "$ref^{commit}"
if ($LASTEXITCODE -ne 0) { throw "Нет ветки $branch" }
$target = git rev-parse --verify HEAD
if ($LASTEXITCODE -ne 0) { throw 'Нет текущего коммита.' }
$source = git -C $folder symbolic-ref -q HEAD
if ($LASTEXITCODE -ne 0 -or $source -ne $ref) { throw 'Рабочее дерево не соответствует ветке.' }
foreach ($tree in @($root,$folder)) {
    $dirty = git -C $tree status --porcelain --untracked-files=normal
    if ($LASTEXITCODE -ne 0 -or $dirty) { throw "Невозможно проверить все изменения. Проверьте git status в $tree" }
}
git diff --stat "$target...$tip"
if ($LASTEXITCODE -ne 0) { throw 'Не удалось сравнить ветки.' }
git diff --check "$target...$tip"
if ($LASTEXITCODE -ne 0) { throw 'Проверьте пробелы и маркеры конфликтов.' }
git merge-tree --write-tree $target $tip
if ($LASTEXITCODE -ne 0) { throw 'Git не смог объединить коммиты без конфликтов.' }
Write-Output "Пробное слияние прошло. Ветка $branch остаётся отдельно."
