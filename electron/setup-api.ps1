param(
  [string]$EnvFile = ''
)

$ErrorActionPreference = 'Stop'

if (-not $EnvFile) {
  $EnvFile = Join-Path $env:APPDATA 'OpenAgent\.env'
}

$envDir = Split-Path -Parent $EnvFile
if (-not (Test-Path $envDir)) {
  New-Item -ItemType Directory -Path $envDir -Force | Out-Null
}

Write-Host '============================================' -ForegroundColor Cyan
Write-Host '  OpenAgent Multi-Provider API Key Wizard' -ForegroundColor Cyan
Write-Host '============================================' -ForegroundColor Cyan
Write-Host "File: $EnvFile" -ForegroundColor DarkGray
Write-Host ''
Write-Host 'Choose which provider key to save locally:' -ForegroundColor Yellow
Write-Host '  1) NVIDIA NIM     (NVIDIA_API_KEY)'
Write-Host '  2) Google Gemini  (GEMINI_API_KEY) - Free Tier'
Write-Host '  3) Groq           (GROQ_API_KEY)   - Free Tier'
Write-Host '  4) OpenRouter     (OPENROUTER_API_KEY) - Free Models'
Write-Host ''

$choice = Read-Host 'Enter 1-4 [default: 1]'
switch ($choice.Trim()) {
  '2' { $varName = 'GEMINI_API_KEY'; $label = 'Google Gemini' }
  '3' { $varName = 'GROQ_API_KEY'; $label = 'Groq' }
  '4' { $varName = 'OPENROUTER_API_KEY'; $label = 'OpenRouter' }
  default { $varName = 'NVIDIA_API_KEY'; $label = 'NVIDIA NIM' }
}

Write-Host ''
$sec = Read-Host "Paste your $label API key (input hidden)" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
try {
  $plainKey = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr).Trim()
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}

if (-not $plainKey) {
  Write-Host 'No key entered. Nothing changed.' -ForegroundColor Yellow
  exit 0
}

$escaped = $plainKey.Replace('"', '\"')
$lines = New-Object System.Collections.Generic.List[string]
if (Test-Path $EnvFile) {
  foreach ($line in Get-Content $EnvFile) {
    $lines.Add($line)
  }
}

$found = $false
for ($i = 0; $i -lt $lines.Count; $i++) {
  if ($lines[$i] -match "^$varName=") {
    $lines[$i] = "$varName=`"$escaped`""
    $found = $true
    break
  }
}
if (-not $found) {
  $lines.Add("$varName=`"$escaped`"")
}
Set-Content -Path $EnvFile -Value $lines -Encoding UTF8

Write-Host ''
Write-Host "Saved $varName locally on this PC!" -ForegroundColor Green
Write-Host 'Open OpenAgent and click "AI Providers > Reload .env" (or Reload .env in the Providers tab).' -ForegroundColor Cyan

if ($EnvFile) {
  Write-Host ''
  Read-Host 'Press Enter to close' | Out-Null
}
