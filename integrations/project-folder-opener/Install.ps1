$ErrorActionPreference = 'Stop'
$localDataPath = [Environment]::GetFolderPath('LocalApplicationData')
$installationPath = Join-Path $localDataPath 'MAYA\ProjectFolderOpener'
$executablePath = Join-Path $installationPath 'Maya.ProjectFolderOpener.exe'
$protocolKey = 'Software\Classes\maya-project-folder'
$owner = 'MAYA.ProjectFolderOpener.v1'
$command = '"' + $executablePath + '" "%1"'

# This installer is run only after the user approves registering the handler.
# It changes only this user's dedicated URI association and application files.
$existingKey = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($protocolKey)
if ($existingKey) {
  try {
    if ($existingKey.GetValue('MayaOwner') -ne $owner) { throw 'A different application already owns maya-project-folder. Installation stopped.' }
  } finally { $existingKey.Dispose() }
}
$checksums = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'checksums.json') -Raw | ConvertFrom-Json
foreach ($file in @('Maya.ProjectFolderOpener.exe', 'folders.tsv')) {
  $sourcePath = Join-Path $PSScriptRoot $file
  if ((Get-FileHash -LiteralPath $sourcePath -Algorithm SHA256).Hash -ne $checksums.$file) { throw "Package integrity check failed: $file" }
}
New-Item -ItemType Directory -Path $installationPath -Force | Out-Null
foreach ($file in @('Maya.ProjectFolderOpener.exe', 'folders.tsv', 'Uninstall.ps1', 'checksums.json')) {
  Copy-Item -LiteralPath (Join-Path $PSScriptRoot $file) -Destination (Join-Path $installationPath $file) -Force
}
$key = [Microsoft.Win32.Registry]::CurrentUser.CreateSubKey($protocolKey)
try {
  $key.SetValue('', 'URL:MAYA Project Folder')
  $key.SetValue('URL Protocol', '')
  $key.SetValue('MayaOwner', $owner)
  $commandKey = $key.CreateSubKey('shell\open\command')
  try { $commandKey.SetValue('', $command) } finally { $commandKey.Dispose() }
} finally { $key.Dispose() }
Write-Output ('Installed per-user folder opener: ' + $executablePath)
Write-Output 'Return to MAYA and click Open project folder. Accept the browser application-opening prompt if shown.'
