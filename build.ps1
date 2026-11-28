param(
  [Parameter(Mandatory=$true)][string]$Electron42Archive,
  [Parameter(Mandatory=$true)][string]$Electron22Archive,
  [Parameter(Mandatory=$true)][string]$Qemu11Directory,
  [Parameter(Mandatory=$true)][string]$Qemu72Directory,
  [string]$OutputDirectory = '.\dist'
)

$ErrorActionPreference = 'Stop'
$source = Split-Path -Parent $MyInvocation.MyCommand.Path
$output = [System.IO.Path]::GetFullPath($OutputDirectory)
New-Item -ItemType Directory -Force -Path $output | Out-Null

function New-PortableBuild([string]$Label, [string]$ElectronArchive, [string]$QemuDirectory) {
  if (-not (Test-Path -LiteralPath $ElectronArchive -PathType Leaf)) { throw "Electron archive not found: $ElectronArchive" }
  if (-not (Test-Path -LiteralPath $QemuDirectory -PathType Container)) { throw "QEMU folder not found: $QemuDirectory" }
  $temp = Join-Path $output ('winvirt-build-' + [Guid]::NewGuid().ToString('N'))
  $package = Join-Path $temp 'package'
  $app = Join-Path $package 'resources\app'
  $engine = Join-Path $app 'engine'
  New-Item -ItemType Directory -Force -Path $package,$app,$engine | Out-Null
  try {
    Expand-Archive -LiteralPath $ElectronArchive -DestinationPath $package
    if (-not (Test-Path (Join-Path $package 'electron.exe'))) { throw 'Electron ZIP did not contain electron.exe.' }
    Move-Item -LiteralPath (Join-Path $package 'electron.exe') -Destination (Join-Path $package 'WinVirt.exe') -Force
    Get-ChildItem -LiteralPath $source -File | Where-Object { $_.Name -notin @('build.ps1','build-all.ps1','Build-WinVirt.bat') } | Copy-Item -Destination $app
    Get-ChildItem -LiteralPath $QemuDirectory -Force | Where-Object { $_.Name -notmatch '^(unins|uninstall)' } | Copy-Item -Destination $engine -Recurse -Force
    foreach ($required in @('qemu-system-x86_64.exe','qemu-img.exe','COPYING')) {
      if (-not (Test-Path -LiteralPath (Join-Path $engine $required) -PathType Leaf)) { throw "QEMU package is missing $required." }
    }
    $archive = Join-Path $output ($Label + '.zip')
    if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive -Force }
    Compress-Archive -Path (Join-Path $package '*') -DestinationPath $archive -CompressionLevel Optimal
    Write-Output $archive
  } finally {
    if (Test-Path -LiteralPath $temp) { Remove-Item -LiteralPath $temp -Recurse -Force }
  }
}

New-PortableBuild 'WinVirt-Windows10Plus-x64' $Electron42Archive $Qemu11Directory
New-PortableBuild 'WinVirt-Windows7Plus-x64-Legacy' $Electron22Archive $Qemu72Directory
