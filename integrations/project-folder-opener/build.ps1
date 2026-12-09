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
  $payloadFiles = @('Maya.ProjectFolderOpener.exe','folders.tsv','Uninstall.ps1','checksums.json')
  $hashCases = foreach ($file in $payloadFiles) {
    $hash = (Get-FileHash -LiteralPath (Join-Path $outputPath $file) -Algorithm SHA256).Hash
    'case "' + $file + '": return "' + $hash + '";'
  }
  $hashSource = 'namespace Maya.ProjectFolders { internal static class SetupPayloadHashes { internal static string Get(string name) { switch(name) { ' + ($hashCases -join ' ') + ' } return ""; } } }'
  $hashPath = Join-Path $outputPath 'SetupPayloadHashes.generated.cs'
  [IO.File]::WriteAllText($hashPath, $hashSource, (New-Object System.Text.UTF8Encoding($false)))
  $resourceArgs = @($payloadFiles | ForEach-Object { '/resource:' + (Join-Path $outputPath $_) + ',MayaPayload.' + $_ })
  $setupSource = Join-Path $PSScriptRoot 'Setup.cs'
  $setupInfo = Join-Path $PSScriptRoot 'Setup.AssemblyInfo.cs'
  $setupExecutable = Join-Path $outputPath 'MAYA-Folder-Opener-Setup.exe'
  & $compilerPath /nologo /target:winexe /main:Maya.ProjectFolders.SetupProgram /optimize+ /codepage:65001 ('/out:' + $setupExecutable) /reference:System.Windows.Forms.dll ('/win32manifest:' + (Join-Path $PSScriptRoot 'Setup.manifest')) $sourcePath $generatedPath $setupSource $setupInfo $hashPath @resourceArgs
  if ($LASTEXITCODE -ne 0) { throw 'Single-file installer build failed.' }
  $setupTestExecutable = Join-Path $outputPath 'Setup.Tests.exe'
  & $compilerPath /nologo /target:exe /main:SetupTests /codepage:65001 ('/out:' + $setupTestExecutable) /reference:System.Windows.Forms.dll $sourcePath $generatedPath $setupSource $hashPath (Join-Path $PSScriptRoot 'Setup.Tests.cs') @resourceArgs
  if ($LASTEXITCODE -ne 0) { throw 'Installer test build failed.' }
  $setupTestPath = Join-Path $outputPath ('setup-test-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Path $setupTestPath | Out-Null
  & $setupTestExecutable $setupTestPath
  if ($LASTEXITCODE -ne 0) { throw 'Installer verification failed.' }
  Write-Output ('Single-file installer ready: ' + $setupExecutable)
} finally { Pop-Location }
