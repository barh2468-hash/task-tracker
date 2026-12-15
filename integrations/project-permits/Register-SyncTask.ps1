param(
  [Parameter(Mandatory)]
  [string] $Config
)

$ErrorActionPreference = 'Stop'
$resolvedConfig = (Resolve-Path -LiteralPath $Config).Path
$node = (Get-Command 'node.exe' -CommandType Application).Source
$powershell = (Get-Command 'powershell.exe' -CommandType Application).Source
$runner = Join-Path $PSScriptRoot 'run-sync.ps1'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$action = New-ScheduledTaskAction -Execute $powershell -Argument (
  '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "{0}" -Config "{1}" -Node "{2}"' -f $runner, $resolvedConfig, $node
)
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(5) -RepetitionInterval (New-TimeSpan -Minutes 5)
$principal = New-ScheduledTaskPrincipal -UserId $identity -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 2)
$task = 'MAYA active project permit sync'
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Principal $principal -Settings $settings -Force | Out-Null
Start-ScheduledTask -TaskName $task
Get-ScheduledTask -TaskName $task | Select-Object TaskName, State
