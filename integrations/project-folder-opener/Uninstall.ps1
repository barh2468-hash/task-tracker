$ErrorActionPreference = 'Stop'
$installationPath = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'MAYA\ProjectFolderOpener'
$executablePath = Join-Path $installationPath 'Maya.ProjectFolderOpener.exe'
$protocolKey = 'Software\Classes\maya-project-folder'
$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($protocolKey)
if ($key) {
  try {
    if ($key.GetValue('MayaOwner') -ne 'MAYA.ProjectFolderOpener.v1') { throw 'The URI association belongs to another application. Uninstall stopped.' }
    $commandKey = $key.OpenSubKey('shell\open\command')
    try {
      if ($commandKey.GetValue('') -ne ('"' + $executablePath + '" "%1"')) { throw 'The URI association changed. Uninstall stopped.' }
    } finally { if ($commandKey) { $commandKey.Dispose() } }
  } finally { $key.Dispose() }
  [Microsoft.Win32.Registry]::CurrentUser.DeleteSubKeyTree($protocolKey)
}
# Remove only the exact known files; never recursively delete a computed folder.
foreach ($file in @('Maya.ProjectFolderOpener.exe', 'folders.tsv', 'checksums.json', 'Uninstall.ps1')) {
  $filePath = Join-Path $installationPath $file
  if (Test-Path -LiteralPath $filePath) { Remove-Item -LiteralPath $filePath -Force }
}
if ((Test-Path -LiteralPath $installationPath) -and @(Get-ChildItem -LiteralPath $installationPath -Force).Count -eq 0) {
  Remove-Item -LiteralPath $installationPath
}
Write-Output 'MAYA Folder Opener removed for this Windows user.'
