param(
  [Parameter(Mandatory = $true)][string]$FolderList,
  [Parameter(Mandatory = $true)][string]$ApprovedOrders,
  [string]$OutputDirectory = 'tmp/project-folder-opener'
)
$ErrorActionPreference = 'Stop'
$repositoryPath = Split-Path (Split-Path $PSScriptRoot -Parent) -Parent
$outputPath = [IO.Path]::GetFullPath((Join-Path $repositoryPath $OutputDirectory))
$compilerPath = Join-Path ([Environment]::GetFolderPath('Windows')) 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
Push-Location $repositoryPath
try {
  & node (Join-Path $PSScriptRoot 'build.mjs') $FolderList $ApprovedOrders $outputPath
  if ($LASTEXITCODE -ne 0) { throw 'Package preparation failed.' }
  $sourcePath = Join-Path $PSScriptRoot 'FolderOpener.cs'
  $generatedPath = Join-Path $outputPath 'NativeMessages.generated.cs'
  $executablePath = Join-Path $outputPath 'Maya.ProjectFolderOpener.exe'
  & $compilerPath /nologo /target:winexe /optimize+ /codepage:65001 ('/out:' + $executablePath) /reference:System.Windows.Forms.dll $sourcePath $generatedPath
  if ($LASTEXITCODE -ne 0) { throw 'Native build failed.' }
  $testExecutable = Join-Path $outputPath 'FolderOpener.Tests.exe'
  & $compilerPath /nologo /target:exe /main:FolderOpenerTests /codepage:65001 ('/out:' + $testExecutable) /reference:System.Windows.Forms.dll $sourcePath (Join-Path $PSScriptRoot 'FolderOpener.Tests.cs') $generatedPath
  if ($LASTEXITCODE -ne 0) { throw 'Native test build failed.' }
  & $testExecutable $outputPath $outputPath
  if ($LASTEXITCODE -ne 0) { throw 'Native verification failed.' }
  $checksums = [ordered]@{}
  foreach ($file in @('Maya.ProjectFolderOpener.exe', 'folders.tsv')) {
    $checksums[$file] = (Get-FileHash -LiteralPath (Join-Path $outputPath $file) -Algorithm SHA256).Hash
  }
  $checksums | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $outputPath 'checksums.json') -Encoding utf8
  Write-Output ('Ready for per-user installation: ' + (Join-Path $outputPath 'Install.ps1'))
} finally { Pop-Location }
