<#
.SYNOPSIS
  将 wedding 云函数打包成可上传到 CloudBase 控制台的部署 zip。

.DESCRIPTION
  在系统临时目录里按 cloudfunctions/wedding/package-lock.json 安装生产依赖（跳过安装脚本），
  再把入口代理、config.json、业务代码、演示素材和 runtime/ 依赖一起打成 zip。
  不会写入或修改仓库中的源代码，也不会读取任何私密配置。

  默认输出到 <仓库>/artifacts/wedding-cloudfunction.zip（artifacts/ 已加入 .gitignore）。
  要求：Windows + PowerShell 5.1 或更高 + Node.js 24（npm 可用）+ 系统自带 tar.exe。

.PARAMETER OutputDirectory
  输出目录。目录不存在时会自动创建；未同时指定 -OutputFile 时，文件名固定为
  wedding-cloudfunction.zip。

.PARAMETER OutputFile
  直接指定 zip 的完整路径（父目录不存在时会自动创建）。不能与 -OutputDirectory 同时使用。

.PARAMETER Offline
  使用本机 npm 缓存离线安装依赖；需要缓存中已有锁文件对应的全部包。

.PARAMETER NpmRegistry
  npm 仓库地址，默认 https://registry.npmjs.org 。

.PARAMETER Force
  输出文件已存在时覆盖；默认拒绝覆盖。

.EXAMPLE
  ./scripts/package-wedding.ps1
  ./scripts/package-wedding.ps1 -OutputDirectory ../release
  ./scripts/package-wedding.ps1 -OutputFile D:/deploy/wedding.zip -Force
  ./scripts/package-wedding.ps1 -Offline
#>
[CmdletBinding()]
param(
    [string] $OutputDirectory,
    [string] $OutputFile,
    [switch] $Offline,
    [switch] $Force,
    [string] $NpmRegistry = 'https://registry.npmjs.org'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2.0

$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$source = Join-Path $repo 'cloudfunctions/wedding'
if (-not (Test-Path -LiteralPath (Join-Path $source 'index.js'))) {
    throw "找不到云函数源码：$source"
}
if ($OutputFile -and $OutputDirectory) {
    throw '不能同时指定 -OutputFile 和 -OutputDirectory，请二选一。'
}

$npm = Get-Command 'npm' -ErrorAction SilentlyContinue
if (-not $npm) { throw '找不到 npm，请先安装 Node.js 24 并确保 npm 在 PATH 中。' }
if (-not (Get-Command 'tar.exe' -ErrorAction SilentlyContinue)) {
    throw '找不到 tar.exe，请在 Windows 10/11 或更高版本中运行本脚本。'
}

if (-not $OutputFile) {
    if (-not $OutputDirectory) { $OutputDirectory = Join-Path $repo 'artifacts' }
    $OutputFile = Join-Path $OutputDirectory 'wedding-cloudfunction.zip'
}
if (-not [IO.Path]::IsPathRooted($OutputFile)) {
    $OutputFile = Join-Path (Get-Location).Path $OutputFile
}
$archive = [IO.Path]::GetFullPath($OutputFile)
if (Test-Path -LiteralPath $archive) {
    if (-not $Force) { throw "输出文件已存在：$archive（如需覆盖请加 -Force）" }
    Remove-Item -LiteralPath $archive -Force
}

$tempRoot = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$name = 'wedding-build-' + [guid]::NewGuid().ToString('N')
$work = (New-Item -ItemType Directory -Path (Join-Path $tempRoot $name)).FullName

try {
    $runtime = (New-Item -ItemType Directory -Path (Join-Path $work 'runtime')).FullName
    foreach ($item in 'index.js', 'service.js', 'seed', 'package.json', 'package-lock.json') {
        Copy-Item -LiteralPath (Join-Path $source $item) -Destination $runtime -Recurse
    }
    Copy-Item -LiteralPath (Join-Path $source 'config.json') -Destination $work

    # 把 SDK 与业务代码一起放在 runtime/，避免根目录的 npm install 修剪掉依赖。
    Set-Content -LiteralPath (Join-Path $work 'index.js') -Encoding ascii -Value "exports.main = require('./runtime/index.js').main"
    Set-Content -LiteralPath (Join-Path $work 'package.json') -Encoding ascii -Value '{"name":"wedding","version":"1.0.0","private":true,"main":"index.js"}'

    Push-Location -LiteralPath $runtime
    try {
        $ci = @('ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', "--registry=$NpmRegistry")
        if ($Offline) { $ci += '--offline' }
        & npm @ci
        if ($LASTEXITCODE -ne 0) { throw '按锁文件安装生产依赖失败（npm ci）。' }
        $native = Get-ChildItem -Path (Join-Path $runtime 'node_modules') -Recurse -Filter '*.node' -File -ErrorAction SilentlyContinue
        if ($native) {
            throw '检测到平台相关的原生模块（*.node）；请在 Linux 环境中构建该云函数。'
        }
    } finally {
        Pop-Location
    }

    $parent = [IO.Path]::GetDirectoryName($archive)
    if ($parent) { [void][IO.Directory]::CreateDirectory($parent) }

    $tarArgs = @(
        '-a', '-cf', $archive,
        '--exclude', '*.map',
        '--exclude', 'node_modules/.bin',
        '--exclude', '.package-lock.json',
        '-C', $work,
        'index.js', 'config.json', 'package.json', 'runtime'
    )
    & tar.exe @tarArgs
    if ($LASTEXITCODE -ne 0) { throw '创建 zip 失败（tar.exe）。' }

    $result = Get-Item -LiteralPath $archive
    [PSCustomObject]@{
        FullName = $result.FullName
        Length   = $result.Length
    } | Format-List
} finally {
    $resolvedWork = [IO.Path]::GetFullPath($work)
    $expectedWork = [IO.Path]::GetFullPath((Join-Path $tempRoot $name))
    if ($resolvedWork -eq $expectedWork -and (Test-Path -LiteralPath $resolvedWork)) {
        Remove-Item -LiteralPath $resolvedWork -Recurse -Force
    }
}
