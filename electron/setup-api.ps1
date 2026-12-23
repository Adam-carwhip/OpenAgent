param(
  [string]$EnvFile = ''
)

$ErrorActionPreference = 'Stop'

if ($EnvFile) {
  $envFile = $EnvFile
  $envDir = Split-Path -Parent $envFile
} else {
  $envDir = Join-Path $env:APPDATA 'OpenAgent'
  $envFile = Join-Path $envDir '.env'
}

if (-not (Test-Path $envDir)) {
  New-Item -ItemType Directory -Path $envDir -Force | Out-Null
}

Write-Host ''
Write-Host '=== OpenAgent NVIDIA NIM Setup ===' -ForegroundColor Green
Write-Host "Saving privately to: $envFile"
Write-Host ''

$secureKey = Read-Host 'Paste your NVIDIA_API_KEY (input is hidden)' -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secureKey)
try {
  $plainKey = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

if (-not $plainKey) {
  Write-Host 'No key entered.' -ForegroundColor Yellow
  exit 1
}

$escaped = $plainKey -replace '"', '\"'
$lines = if (Test-Path $envFile) { [System.Collections.Generic.List[string]](Get-Content $envFile) } else { New-Object System.Collections.Generic.List[string] }
$found = $false
for ($i = 0; $i -lt $lines.Count; $i++) {
  if ($lines[$i] -match '^NVIDIA_API_KEY=') {
    $lines[$i] = "NVIDIA_API_KEY=`"$escaped`""
    $found = $true
    break
  }
}
if (-not $found) {
  $lines.Add("NVIDIA_API_KEY=`"$escaped`"")
}
Set-Content -Path $envFile -Value $lines -Encoding UTF8

Write-Host ''
Write-Host "Saved NVIDIA_API_KEY locally. Testing moonshotai/kimi-k3.1-pro..." -ForegroundColor Cyan

try {
  $body = @{
    model = 'moonshotai/kimi-k3.1-pro'
    messages = @(@{ role = 'user'; content = 'Reply with OK' })
    max_tokens = 16
    seed = 0
    reasoning_effort = 'low'
  } | ConvertTo-Json -Depth 5
  $null = Invoke-RestMethod `
    -Uri 'https://integrate.api.nvidia.com/v1/chat/completions' `
    -Method Post `
    -Headers @{ Authorization = "Bearer $plainKey"; 'Content-Type' = 'application/json' } `
    -Body $body `
    -TimeoutSec 20
  Write-Host 'TEST PASSED: NVIDIA NIM is active and responding! Click "Reload .env" in OpenAgent Settings.' -ForegroundColor Green
} catch {
  Write-Host "TEST FAILED: $($_.Exception.Message)" -ForegroundColor Red
}

if ($EnvFile) {
  Write-Host ''
  Read-Host 'Press Enter to close' | Out-Null
}
