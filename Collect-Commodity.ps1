[CmdletBinding()]
param(
    [ValidateLength(1, 100)][string] $State = "Tamil Nadu",
    [ValidateLength(1, 100)][string] $District = "Chengalpet",
    [ValidateLength(1, 100)][string] $Commodity = "Tomato",
    [ValidateRange(1, 30)][int] $Days = 3
)

$ErrorActionPreference = "Stop"

$root = $PSScriptRoot
$logDirectory = Join-Path $root "logs"

New-Item -ItemType Directory `
    -Force -Path $logDirectory | Out-Null

$log = Join-Path $logDirectory (
    "commodity-" + (Get-Date -Format "yyyy-MM-dd") + ".log"
)

$exitCode = 1

Push-Location $root

try {
    Add-Content $log "`nCollection started: $(Get-Date -Format o)"

    $health = Invoke-RestMethod `
        -Uri "http://127.0.0.1:8000/health" `
        -TimeoutSec 10

    $node = (Get-Command node.exe -ErrorAction Stop).Source

    & $node ".\backend\scripts\backfillCommodity.js" `
        $State $District $Commodity $Days `
        2>&1 | Out-File -FilePath $log -Append -Encoding UTF8

    $exitCode = $LASTEXITCODE
}
catch {
    Add-Content $log "Collection failed: $($_.Exception.Message)"
    $exitCode = 1
}
finally {
    Add-Content $log "Finished: $(Get-Date -Format o)"
    Add-Content $log "Exit code: $exitCode"

    Pop-Location
}

exit $exitCode
