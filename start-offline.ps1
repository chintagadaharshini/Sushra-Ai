# Sushra AI 2.1 - local development/demo launcher (Windows PowerShell 5.1+)
# Save in repository root. Run from a fresh PowerShell process.
# No migrations, seeds, resets, downloads, or .env edits are performed.
[CmdletBinding()]
param()
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$voice = Join-Path $root 'voice-agent'
$python = Join-Path $voice '.venv\Scripts\python.exe'
$models = Join-Path $HOME 'Downloads\sushra-tts-models'
$voiceProcess = $null
$webProcess = $null

function Test-TcpPort([int]$Port) {
    $client = New-Object System.Net.Sockets.TcpClient
    try {
        $async = $client.BeginConnect('127.0.0.1', $Port, $null, $null)
        if (-not $async.AsyncWaitHandle.WaitOne(1000)) { return $false }
        $client.EndConnect($async)
        return $true
    } catch { return $false } finally { $client.Dispose() }
}

function Assert-FreePort([int]$Port) {
    $listeners = @(Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue)
    if ($listeners.Count -gt 0 -or (Test-TcpPort $Port)) {
        throw "Port $Port is occupied. Stop only the old Sushra server in its original terminal and retry."
    }
}

function Wait-Service([System.Diagnostics.Process]$Process, [string]$Url, [hashtable]$Headers, [int]$Seconds) {
    $deadline = (Get-Date).AddSeconds($Seconds)
    while ((Get-Date) -lt $deadline) {
        $Process.Refresh()
        if ($Process.HasExited) { throw "Server exited (PID $($Process.Id)). Check its console." }
        try {
            return Invoke-RestMethod -Uri $Url -Headers $Headers -TimeoutSec 3 -ErrorAction Stop
        } catch { Start-Sleep -Milliseconds 800 }
    }
    throw "Service did not respond at $Url. Check its console."
}

try {
    Set-Location -LiteralPath $root
    $node = (Get-Command node.exe -ErrorAction Stop).Source
    $required = @('package.json', '.env', 'node_modules\next\dist\bin\next', 'node_modules\pg', 'node_modules\dotenv', 'voice-agent\.env', 'voice-agent\server.py', 'voice-agent\bot.py', 'voice-agent\stt_provider.py', 'voice-agent\tts_provider.py', 'voice-agent\llm_provider.py', 'voice-agent\.venv\Scripts\python.exe')
    foreach ($file in $required) {
        if (-not (Test-Path -LiteralPath (Join-Path $root $file))) { throw "Missing prerequisite: $file" }
    }
    foreach ($name in @('en_US-lessac-medium','te_IN-maya-medium','hi_IN-pratham-medium')) {
        foreach ($ext in @('.onnx','.onnx.json')) {
            if (-not (Test-Path -LiteralPath (Join-Path $models ($name + $ext)) -PathType Leaf)) { throw "Missing local Piper model: $name$ext" }
        }
    }
    Assert-FreePort 3000
    Assert-FreePort 7860
    if (-not (Test-TcpPort 5432)) { throw 'Local PostgreSQL is not reachable on 5432. Start the existing PostgreSQL service.' }
    if (-not (Test-TcpPort 11434)) { throw 'Ollama is not running on 11434. Open Ollama or run ollama serve in another terminal.' }
    $tags = Invoke-RestMethod 'http://127.0.0.1:11434/api/tags' -TimeoutSec 5
    if ('sushra-local:4b' -notin @($tags.models | ForEach-Object { $_.name })) { throw 'Missing Ollama model sushra-local:4b. Restore the previously downloaded model first.' }
    Write-Host '[OK] Ports, dependencies and local model files checked.' -ForegroundColor Green

    # Read only the matching shared secret. Never display it or put it on a command line.
    $secret = @'
const fs = require('fs');
const dotenv = require('dotenv');
const root = dotenv.parse(fs.readFileSync('.env'));
const voice = dotenv.parse(fs.readFileSync('voice-agent/.env'));
const a = root.VOICE_AGENT_SHARED_SECRET;
const b = voice.VOICE_AGENT_SHARED_SECRET;
if (!a || a !== b || a === 'change-me-long-random-string') {
  console.error('Missing or mismatched shared secrets in root and voice-agent .env files.');
  process.exit(1);
}
process.stdout.write(a);
'@ | & $node -
    if ($LASTEXITCODE -ne 0 -or -not $secret) { throw 'Voice shared secret verification failed.' }
    $env:VOICE_AGENT_SHARED_SECRET = [string]$secret
    Remove-Variable secret

    $secure = Read-Host 'Enter PostgreSQL password for sushra_local' -AsSecureString
    $plain = [System.Net.NetworkCredential]::new('', $secure).Password
    if ([string]::IsNullOrEmpty($plain)) { throw 'Database password cannot be empty.' }
    $encoded = [System.Uri]::EscapeDataString($plain)
    $env:DATABASE_URL = "postgresql://sushra_local:${encoded}@127.0.0.1:5432/sushra_offline?schema=public"
    Remove-Variable plain, encoded, secure

    # Read-only database check: verify identity, migration table, and seeded demo account.
    @'
const {Client} = require('pg');
(async () => {
  const u = new URL(process.env.DATABASE_URL);
  if (u.protocol !== 'postgresql:' || u.hostname !== '127.0.0.1' || u.port !== '5432' || u.pathname !== '/sushra_offline' || u.username !== 'sushra_local') throw Error('wrong target');
  const client = new Client({connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000, statement_timeout: 5000});
  await client.connect();
  try {
    const {rows:[id]} = await client.query('SELECT current_database() AS db, current_user AS usr');
    if (id.db !== 'sushra_offline' || id.usr !== 'sushra_local') throw Error('wrong database identity');
    const {rows:[row]} = await client.query('SELECT count(*)::int AS n FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL');
    if (row.n < 5) throw Error('missing migrations');
    const {rows:[demo]} = await client.query('SELECT EXISTS(SELECT 1 FROM "User" WHERE email=$1) AS ready', ['lakshmi@sushra.in']);
    if (!demo.ready) throw Error('missing demo account');
    console.log('[OK] Local PostgreSQL authentication, migration history and demo account verified.');
  } finally { await client.end(); }
})().catch(() => { console.error('Local database verification failed. Check password, migrations and demo account. No data changed.'); process.exitCode=1; });
'@ | & $node -
    if ($LASTEXITCODE -ne 0) { throw 'Database check failed.' }

    $env:DATA_MODE = 'local'
    $env:VOICE_AGENT_URL = 'http://127.0.0.1:7860'
    $env:LLM_PROVIDER = 'ollama'
    $env:OLLAMA_MODEL = 'sushra-local:4b'
    $env:STT_PROVIDER = 'local'
    $env:WHISPER_MODEL = 'small'
    $env:LOCAL_STT_THREADS = '6'
    $env:TTS_PROVIDER = 'piper'
    $env:PIPER_MODEL_DIR = $models
    $env:PIPER_VOICE_EN = 'en_US-lessac-medium'
    $env:PIPER_VOICE_TE = 'te_IN-maya-medium'
    $env:PIPER_VOICE_HI = 'hi_IN-pratham-medium'
    $env:HF_HUB_OFFLINE = '1'
    $env:HOST = '127.0.0.1'
    $env:PORT = '7860'
    $env:STUDIO_BARGE_IN = '0'
    $env:LOGURU_LEVEL = 'INFO'
    # Set explicitly so dotenv cannot restore a test mode from .env.
    $env:SV_LOOPBACK_TEST = '0'
    Remove-Item Env:SV_LOOPBACK_LOG -ErrorAction SilentlyContinue
    $env:STUDIO_AUDIO_TEST = '0'
    $env:STUDIO_ACTION_TEST = '0'
    $env:NEXT_TELEMETRY_DISABLED = '1'

    Push-Location -LiteralPath $voice
    try {
        & $python -c "import inspect; from stt_provider import LocalSTTService; assert not inspect.isabstract(LocalSTTService), 'LocalSTTService lacks run_stt'; print('[OK] STT class is concrete.')"
        if ($LASTEXITCODE -ne 0) { throw 'STT adapter preflight failed.' }
    } finally { Pop-Location }

    Write-Host 'Starting local voice server in a separate console...'
    $voiceProcess = Start-Process -FilePath $python -ArgumentList 'server.py' -WorkingDirectory $voice -PassThru
    $health = Wait-Service $voiceProcess 'http://127.0.0.1:7860/health' @{'x-sv-secret'=$env:VOICE_AGENT_SHARED_SECRET} 60
    if ($health.ok -ne $true -or $health.keys.local_stt -ne $true -or $health.keys.piper -ne $true -or $health.keys.ollama -ne $true -or $health.keys.PSObject.Properties.Name -contains 'sarvam' -or $health.keys.PSObject.Properties.Name -contains 'groq') {
        throw 'Voice service did not report the required local providers. Frontend not started.'
    }
    Write-Host '[OK] Authenticated voice health: local STT, Piper and Ollama ready.' -ForegroundColor Green

    # Next's CLI accepts an explicit host and port. It inherits DATABASE_URL and shared secret.
    # Remove voice-only PORT to avoid accidental port selection by Next.
    Remove-Item Env:PORT -ErrorAction SilentlyContinue
    Write-Host 'Starting Next.js in a separate console...'
    $webProcess = Start-Process -FilePath $node -ArgumentList @('node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','3000') -WorkingDirectory $root -PassThru
    $deadline = (Get-Date).AddSeconds(90)
    while (-not (Test-TcpPort 3000)) {
        $webProcess.Refresh()
        if ($webProcess.HasExited -or (Get-Date) -ge $deadline) { throw 'Next.js did not start on port 3000. Check its console.' }
        Start-Sleep -Milliseconds 800
    }
    # A protected status endpoint needs a user session. Check the login page instead.
    $response = Invoke-WebRequest 'http://127.0.0.1:3000/login' -UseBasicParsing -TimeoutSec 60
    if ($response.StatusCode -ne 200) { throw 'Login page did not return HTTP 200.' }
    Write-Host '[OK] Next.js login page reachable.' -ForegroundColor Green
    Write-Host "Voice PID: $($voiceProcess.Id); Next.js launcher PID: $($webProcess.Id)"
    Write-Host 'Open http://localhost:3000 in Chrome. Keep both server consoles open.'
    Write-Host 'After login, check /api/voice-agent/status and test live voice with the internet disconnected.'
    Write-Host 'Startup checks passed; full offline functionality still requires acceptance testing.' -ForegroundColor Green
} catch {
    Write-Host "STARTUP STOPPED: $($_.Exception.Message)" -ForegroundColor Red
    if ($voiceProcess -or $webProcess) { Write-Host 'Any servers started by this attempt may still be running. Stop them with Ctrl+C in their own consoles before retrying.' }
    exit 1
} finally {
    # This launcher is intended to run in a separate PowerShell process.
    # Child processes retain their own environment; never store credentials on disk.
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
    Remove-Item Env:VOICE_AGENT_SHARED_SECRET -ErrorAction SilentlyContinue
    Remove-Variable plain, encoded, secure, secret -ErrorAction SilentlyContinue
}
