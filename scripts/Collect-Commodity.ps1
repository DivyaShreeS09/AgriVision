[CmdletBinding()]
param(
    [ValidateLength(1, 100)][string] $State = "Tamil Nadu",
    [ValidateLength(1, 100)][string] $District = "Chengalpet",
    [ValidateLength(1, 100)][string] $Commodity = "Tomato",
    # 0 = catch up from the last successful run.
    [ValidateRange(0, 30)][int] $Days = 0
)

$ErrorActionPreference = "Stop"
$root = Split-Path $PSScriptRoot
$logDirectory = Join-Path $root "logs"
New-Item -ItemType Directory -Force -Path $logDirectory | Out-Null

function Test-ScienceService([int]$Port) {
    # Other Python projects also use port 8000, so the service has to say who it is.
    try { return (Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 5).service -eq "AgriVision intelligence" }
    catch { return $false }
}

function Get-CatchUpDays {
    $lastSuccess = Get-ChildItem $logDirectory -Filter "commodity-*.log" |
        Where-Object { Select-String -Path $_.FullName -Pattern "^Exit code: 0$" -Quiet } |
        Sort-Object Name | Select-Object -Last 1
    if (-not $lastSuccess) { return 30 }
    $missed = ((Get-Date).Date - [datetime]($lastSuccess.BaseName -replace "^commodity-", "")).Days
    # Markets often report a day or two late, so recent days are always read again. Saving is idempotent.
    return [Math]::Min(30, $missed + 3)
}

if ($Days -eq 0) { $Days = Get-CatchUpDays }
$log = Join-Path $logDirectory ("commodity-" + (Get-Date -Format "yyyy-MM-dd") + ".log")
$exitCode = 1
$started = $null
Push-Location $root

try {
    Add-Content $log "`nCollection started: $(Get-Date -Format o), last $Days days"
    $node = (Get-Command node.exe -ErrorAction Stop).Source

    $port = 8010, 8000 | Where-Object { Test-ScienceService $_ } | Select-Object -First 1
    if (-not $port) {
        $port = 8010
        $env:AGRIVISION_INTELLIGENCE_PORT = "$port"
        $started = Start-Process $node -ArgumentList "`"$root\backend\scripts\start-intelligence.js`"" -WindowStyle Hidden -PassThru
        for ($i = 0; $i -lt 40 -and -not (Test-ScienceService $port); $i++) { Start-Sleep 1 }
        if (-not (Test-ScienceService $port)) { throw "The science service did not start on port $port." }
    }
    $env:INTELLIGENCE_URL = "http://127.0.0.1:$port"

    # Windows PowerShell turns redirected native errors into exceptions under "Stop".
    $ErrorActionPreference = "Continue"
    & $node ".\backend\scripts\backfillCommodity.js" $State $District $Commodity $Days 2>&1 |
        Out-File -FilePath $log -Append -Encoding UTF8
    $exitCode = $LASTEXITCODE
}
catch {
    Add-Content $log "Collection failed: $($_.Exception.Message)"
}
finally {
    if ($started) { taskkill.exe /PID $started.Id /T /F | Out-Null }
    Add-Content $log "Finished: $(Get-Date -Format o)"
    Add-Content $log "Exit code: $exitCode"
    Pop-Location
}

exit $exitCode
