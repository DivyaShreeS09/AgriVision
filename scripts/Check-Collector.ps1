# Records whether the satellite collector has really run for 72 continuous hours.
# If Docker or the computer stopped part of the collector, it starts those containers again and says so.
# A healthy collector is left alone, and an interruption always restarts the 72-hour clock.
# Register once to run it every hour:  .\scripts\Check-Collector.ps1 -Tag <image tag> -Monitor <16 hex id> -Register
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
    $trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).Date -RepetitionInterval (New-TimeSpan -Hours 1)
    $settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries `
        -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 5)
    Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null
    Write-Output "Registered $taskName. Results are added to $logPath"
}

$checkedAt = (Get-Date).ToUniversalTime().ToString("yyyy-MM-ddTHH:mm:ssZ")
try {
    # The other containers share the frontend's network, so it has to start first.
    $prefix = @(& docker ps -a --filter "name=monitor-$Monitor-mongodb-1" --format "{{.Names}}")[0] -replace "mongodb-1$", ""
    if (-not $prefix) { throw "Collector containers not found. Is Docker running?" }
    $stopped = @("mongodb", "frontend", "intelligence", "mailpit", "backend" | Where-Object {
        (& docker inspect --format "{{.State.Running}}" "$prefix$_-1") -ne "true"
    })
    foreach ($service in $stopped) { & docker start "$prefix$service-1" | Out-Null }
    if ($stopped.Count) {
        Add-Content -Path $logPath -Value "$checkedAt RECOVERED started=$($stopped -join ',')" -Encoding utf8
        Start-Sleep -Seconds 60
    }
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
