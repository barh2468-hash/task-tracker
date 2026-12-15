param(
  [Parameter(Mandatory)]
  [string] $Config
)

$ErrorActionPreference = 'Stop'
$resolvedConfig = (Resolve-Path -LiteralPath $Config).Path
$node = Get-Command 'node.exe' -CommandType Application | Select-Object -First 1 -ExpandProperty Source
$powershell = (Get-Command 'powershell.exe' -CommandType Application).Source
$runner = Join-Path $PSScriptRoot 'run-sync.ps1'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent().User.Value
$task = 'MAYA active project permit sync'
$arguments = '-NoLogo -NoProfile -NonInteractive -WindowStyle Hidden -File "{0}" -Config "{1}" -Node "{2}"' -f $runner, $resolvedConfig, $node
$commandXml = [Security.SecurityElement]::Escape($powershell)
$argumentsXml = [Security.SecurityElement]::Escape($arguments)
$startAt = (Get-Date).AddMinutes(5).ToString('s')
$xmlPath = Join-Path (Split-Path -Parent $resolvedConfig) 'permit-sync-task.xml'

@"
<?xml version="1.0" encoding="UTF-16"?>
<Task version="1.2" xmlns="http://schemas.microsoft.com/windows/2004/02/mit/task">
  <RegistrationInfo>
    <Description>Synchronize PDF permits for active Maya projects every five minutes.</Description>
  </RegistrationInfo>
  <Triggers>
    <TimeTrigger>
      <Repetition><Interval>PT5M</Interval></Repetition>
      <StartBoundary>$startAt</StartBoundary>
      <Enabled>true</Enabled>
    </TimeTrigger>
  </Triggers>
  <Principals>
    <Principal id="NetworkUser">
      <UserId>$identity</UserId>
      <LogonType>InteractiveToken</LogonType>
      <RunLevel>LeastPrivilege</RunLevel>
    </Principal>
  </Principals>
  <Settings>
    <MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>
    <DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>
    <StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>
    <StartWhenAvailable>true</StartWhenAvailable>
    <RunOnlyIfNetworkAvailable>true</RunOnlyIfNetworkAvailable>
    <ExecutionTimeLimit>PT2H</ExecutionTimeLimit>
  </Settings>
  <Actions Context="NetworkUser">
    <Exec><Command>$commandXml</Command><Arguments>$argumentsXml</Arguments></Exec>
  </Actions>
</Task>
"@ | Set-Content -LiteralPath $xmlPath -Encoding Unicode

& schtasks.exe /Create /TN $task /XML $xmlPath /F
if ($LASTEXITCODE -ne 0) { throw 'Could not register the permit synchronization task' }
& schtasks.exe /Run /TN $task
if ($LASTEXITCODE -ne 0) { throw 'Could not start the permit synchronization task' }
& schtasks.exe /Query /TN $task /FO LIST
exit $LASTEXITCODE
