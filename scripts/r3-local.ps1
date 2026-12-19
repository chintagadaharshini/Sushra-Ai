# Dot-source from repo root. The password is read privately and never printed.
param([string]$PhoneOrigin = "http://127.0.0.1:3177", [string]$DbUser = "postgres")
$ErrorActionPreference = "Stop"
if (!(Test-Path ".\prisma\schema.prisma")) { throw "Start from the Sushra-Ai repository root." }
$binding = docker port sushra-regression-db 5432/tcp
if ($LASTEXITCODE -ne 0 -or !($binding -match '^(127\.0\.0\.1|0\.0\.0\.0):55432$')) { throw "Check sushra-regression-db port 55432." }
$secret = Read-Host "Local regression database password (never use Neon credentials)" -AsSecureString
$localPassword = [System.Net.NetworkCredential]::new("",$secret).Password
$env:DATABASE_URL = "postgresql://$([uri]::EscapeDataString($DbUser)):$([uri]::EscapeDataString($localPassword))@127.0.0.1:55432/sushra_regression"
Remove-Variable localPassword,secret
$env:TEST_DATABASE_URL = $env:DATABASE_URL
$env:DATA_MODE = "local"
$env:APP_BASE_URL = $PhoneOrigin.TrimEnd("/")
$env:BASE_URL = $env:APP_BASE_URL
$env:SHARE_DEMO_MINUTE = "true"
$folder = Join-Path $HOME ".sushra"
New-Item -ItemType Directory -Force -Path $folder | Out-Null
$keyFile = Join-Path $folder "regression.key"
if (!(Test-Path $keyFile)) {
  $newKey = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64'))"
  if ($LASTEXITCODE -ne 0 -or !$newKey) { throw "Key generation failed." }
  [IO.File]::WriteAllText($keyFile,$newKey)
  Remove-Variable newKey
}
$env:DATA_ENCRYPTION_KEY = [IO.File]::ReadAllText($keyFile).Trim()
$env:SESSION_SECRET = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
if ($LASTEXITCODE -ne 0 -or !$env:SESSION_SECRET) { throw "Session secret generation failed." }
Write-Host "Session configured for local regression only. Keep the regression key backed up privately."
