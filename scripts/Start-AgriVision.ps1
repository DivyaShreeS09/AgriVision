param(
    [Parameter(Mandatory=$true)]
    [ValidateSet('backend','frontend','intelligence')]
    [string]$Service
)
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot

function Test-PortInUse([int]$Port) {
    $probe = New-Object System.Net.Sockets.TcpClient
    try {
        $pending = $probe.BeginConnect('127.0.0.1',$Port,$null,$null)
        return ($pending.AsyncWaitHandle.WaitOne(750) -and $probe.Connected)
    } finally { $probe.Dispose() }
}
function Test-ScienceService([int]$Port) {
    try { return (Invoke-RestMethod "http://127.0.0.1:$Port/health" -TimeoutSec 3).service -eq 'AgriVision intelligence' }
    catch { return $false }
}

# Port 8000 is often taken by other Python projects. Use 8010 then, and point the backend at the same place.
$science = 8000
if ($env:AGRIVISION_INTELLIGENCE_PORT) { $science = [int]$env:AGRIVISION_INTELLIGENCE_PORT }
elseif (Test-ScienceService 8010) { $science = 8010 }
elseif ((Test-PortInUse 8000) -and -not (Test-ScienceService 8000)) { $science = 8010 }

$port = @{ backend=5000; frontend=3000; intelligence=$science }[$Service]
if (Test-PortInUse $port) {
    throw "Port $port is already in use. Stop the existing AgriVision process before starting a replacement."
}

switch ($Service) {
    'backend' {
        if (-not $env:INTELLIGENCE_URL) { $env:INTELLIGENCE_URL = "http://127.0.0.1:$science" }
        Write-Host "Science service: $env:INTELLIGENCE_URL"
        Push-Location (Join-Path $root 'backend')
        try { npm.cmd start } finally { Pop-Location }
    }
    'frontend' {
        Push-Location (Join-Path $root 'frontend')
        try { npm.cmd run dev -- --hostname 127.0.0.1 } finally { Pop-Location }
    }
    'intelligence' {
        $env:AGRIVISION_INTELLIGENCE_PORT = "$science"
        & node (Join-Path $root 'backend\scripts\start-intelligence.js')
    }
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
