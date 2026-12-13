param(
    [Parameter(Mandatory=$true)]
    [ValidateSet('backend','frontend','intelligence')]
    [string]$Service
)
$ErrorActionPreference = 'Stop'
$port = @{ backend=5000; frontend=3000; intelligence=8000 }[$Service]
$probe = New-Object System.Net.Sockets.TcpClient
try {
    $pending = $probe.BeginConnect('127.0.0.1',$port,$null,$null)
    if ($pending.AsyncWaitHandle.WaitOne(750) -and $probe.Connected) {
        throw "Port $port is already in use. Stop the existing AgriSphere process before starting a replacement."
    }
} finally { $probe.Dispose() }

switch ($Service) {
    'backend' {
        Push-Location (Join-Path $PSScriptRoot 'backend')
        try { npm.cmd start } finally { Pop-Location }
    }
    'frontend' {
        Push-Location (Join-Path $PSScriptRoot 'frontend')
        try { npm.cmd run dev -- --hostname 127.0.0.1 } finally { Pop-Location }
    }
    'intelligence' {
        & node (Join-Path $PSScriptRoot 'backend\scripts\start-intelligence.js')
    }
}
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
