# Records whether the satellite collector has really run for 72 continuous hours.
# It only reads the running containers. It never starts, stops or edits them.
# Register once to run it every six hours:  .\scripts\Check-Collector.ps1 -Tag <image tag> -Monitor <16 hex id> -Register
[CmdletBinding()]
param(
    [Parameter(Mandatory)][ValidatePattern("^[a-z0-9][a-z0-9_.-]{0,100}$")][string] $Tag,
    [Parameter(Mandatory)][ValidatePattern("^[a-f0-9]{16}$")][string] $Monitor,
    [switch] $Register
)

$ErrorActionPreference = "Stop"
$taskName = "AgriVision-CollectorCheck"
$root = Split-Path $PSScriptRoot
$logDirectory = Join-Path $root "logs"
$logPath = Join-Path $logDirectory "collector-acceptance.log"
New-Item -ItemType Directory -Force -Path $logDirectory | Out-Null

if ($Register) {
    $arguments = "-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass " +
        "-File `"$PSCommandPath`" -Tag $Tag -Monitor $Monitor"
    $action = New-ScheduledTaskAction -Execute "powershell.exe" -Argument $arguments -WorkingDirectory $root
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Hours 6)
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries `
        -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
    Write-Output "Registered $taskName. Results are added to $logPath"
}

$checkedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
try {
    $output = & node (Join-Path $root "backend\scripts\verify-compose.js") $Tag monitor-status $Monitor
    if ($LASTEXITCODE -ne 0) { throw "Status command ended with code $LASTEXITCODE. Is Docker running?" }
    $status = ($output -join "`n") | ConvertFrom-Json
    $result = if ($status.sustainedEvidence) { "PASSED" } else { "NOT YET" }
    $line = "$checkedAt $result continuousSince=$($status.continuousSince) hours=$($status.continuousHours)" +
        " dailyScans=$(@($status.continuousDailyScans).Count) observations=$($status.observations) failures=$($status.failures)"
}
catch { $line = "$checkedAt UNAVAILABLE $($_.Exception.Message)" }

Add-Content -Path $logPath -Value $line -Encoding utf8
Write-Output $line
