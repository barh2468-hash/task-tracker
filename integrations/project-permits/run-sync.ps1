param(
  [Parameter(Mandatory)]
  [string] $Config,

  [Parameter(Mandatory)]
  [string] $Node
)

$ErrorActionPreference = 'Stop'
$resolvedConfig = (Resolve-Path -LiteralPath $Config).Path
$logFile = Join-Path (Split-Path -Parent $resolvedConfig) 'permits-sync.log'
$lockPath = Join-Path (Split-Path -Parent $resolvedConfig) 'permits-sync.lock'
try {
  $lock = [System.IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None')
} catch [System.IO.IOException] {
  # The previous sync is still running.
  exit 0
}

try {
  if ((Test-Path -LiteralPath $logFile) -and (Get-Item -LiteralPath $logFile).Length -gt 2097152) {
    Move-Item -LiteralPath $logFile -Destination "$logFile.previous" -Force
  }
  "[{0:O}] Starting permit synchronization" -f [DateTimeOffset]::Now | Add-Content -LiteralPath $logFile -Encoding utf8
  $ErrorActionPreference = 'Continue'
  & $Node (Join-Path $PSScriptRoot 'sync.mjs') $resolvedConfig 2>&1 |
    ForEach-Object { $_.ToString() | Add-Content -LiteralPath $logFile -Encoding utf8 }
  $statusCode = $LASTEXITCODE
  $ErrorActionPreference = 'Stop'
  "[{0:O}] Permit synchronization exited with {1}" -f [DateTimeOffset]::Now, $statusCode | Add-Content -LiteralPath $logFile -Encoding utf8
} finally {
  $lock.Dispose()
}
exit $statusCode
