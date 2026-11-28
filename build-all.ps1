$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

$root = $PSScriptRoot
$cache = Join-Path $root 'build-cache'
$downloads = Join-Path $cache 'electron'
$engines = Join-Path $cache 'qemu'
New-Item -ItemType Directory -Force -Path $downloads,$engines | Out-Null

function Get-ElectronRuntime([string]$FileName, [string]$Uri) {
  $target = Join-Path $downloads $FileName
  if (-not (Test-Path -LiteralPath $target -PathType Leaf) -or (Get-Item -LiteralPath $target).Length -lt 1000000) {
    $partial = $target + '.part'
    if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial -Force }
    Write-Host "Downloading $FileName ..."
    Invoke-WebRequest -Uri $Uri -OutFile $partial -UseBasicParsing
    if ((Get-Item -LiteralPath $partial).Length -lt 1000000) { throw "The Electron download looks incomplete: $FileName" }
    Move-Item -LiteralPath $partial -Destination $target -Force
  } else { Write-Host "Using cached $FileName" }
  return $target
}

function Download-IfMissing([string]$TargetPath, [string]$Uri) {
  if (Test-Path -LiteralPath $TargetPath -PathType Leaf) { return }
  New-Item -ItemType Directory -Force -Path (Split-Path -Parent $TargetPath) | Out-Null
  $partial = $TargetPath + '.part'
  if (Test-Path -LiteralPath $partial) { Remove-Item -LiteralPath $partial -Force }
  Write-Host "Downloading $(Split-Path -Leaf $TargetPath) ..."
  Invoke-WebRequest -Uri $Uri -OutFile $partial -UseBasicParsing
  Move-Item -LiteralPath $partial -Destination $TargetPath -Force
}

function Install-QemuEngine([string]$Version, [string]$InstallerName, [string]$HashName, [string]$BaseUrl) {
  $vendor = Join-Path $root ('vendor\qemu-' + $Version)
  $installer = Join-Path $vendor $InstallerName
  $hashFile = Join-Path $vendor $HashName
  $destination = Join-Path $engines ('qemu-' + $Version)

  Download-IfMissing $installer ($BaseUrl + '/' + $InstallerName)
  Download-IfMissing $hashFile ($BaseUrl + '/' + $HashName)

  if (-not (Test-Path -LiteralPath $installer -PathType Leaf)) { throw "Bundled QEMU installer is missing: $installer" }
  if (-not (Test-Path -LiteralPath $hashFile -PathType Leaf)) { throw "Bundled QEMU checksum is missing: $hashFile" }
  $expected = ((Get-Content -LiteralPath $hashFile -Raw).Trim() -split '\s+')[0].ToLowerInvariant()
  $actual = (Get-FileHash -LiteralPath $installer -Algorithm SHA512).Hash.ToLowerInvariant()
  if ($actual -ne $expected) { throw "QEMU installer checksum does not match: $InstallerName" }
  $system = Join-Path $destination 'qemu-system-x86_64.exe'
  if (Test-Path -LiteralPath $system -PathType Leaf) { Write-Host "Using cached QEMU $Version"; return $destination }
  New-Item -ItemType Directory -Force -Path $destination | Out-Null
  Write-Host "Extracting QEMU $Version into the private build cache ..."
  $setupArguments = '/S /D=' + $destination
  $process = Start-Process -FilePath $installer -ArgumentList $setupArguments -WindowStyle Hidden -Wait -PassThru
  if ($process.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $system -PathType Leaf) -or -not (Test-Path -LiteralPath (Join-Path $destination 'qemu-img.exe') -PathType Leaf)) {
    throw "QEMU $Version could not be installed in the build cache. Exit code: $($process.ExitCode)"
  }
  return $destination
}

$electron42 = Get-ElectronRuntime 'electron-v42.11.18-win32-x64.zip' 'https://github.com'
$electron22 = Get-ElectronRuntime 'electron-v22.3.27-win32-x64.zip' 'https://github.com'
$qemu11 = Install-QemuEngine '11.1' 'qemu-w64-setup-20260811.exe' 'qemu-w64-setup-20260811.sha512' 'https://weilnetz.de'
$qemu72 = Install-QemuEngine '7.2' 'qemu-w64-setup-20221230.exe' 'qemu-w64-setup-20221230.sha512' 'https://weilnetz.de'

& (Join-Path $root 'build.ps1') -Electron42Archive $electron42 -Electron22Archive $electron22 -Qemu11Directory $qemu11 -Qemu72Directory $qemu72 -OutputDirectory (Join-Path $root 'dist')
if ($LASTEXITCODE -and $LASTEXITCODE -ne 0) { throw 'WinVirt packaging failed.' }
