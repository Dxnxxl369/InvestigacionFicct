$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$secretPath = Join-Path $projectRoot '.tools\jwt-local-secret'
$backendPath = Join-Path $projectRoot 'backend'

if (-not (Test-Path -LiteralPath $secretPath)) {
    $secretDirectory = Split-Path -Parent $secretPath
    New-Item -ItemType Directory -Path $secretDirectory -Force | Out-Null
    $secretBytes = New-Object byte[] 48
    $generator = [System.Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($secretBytes) } finally { $generator.Dispose() }
    [System.IO.File]::WriteAllText(
        $secretPath,
        [Convert]::ToBase64String($secretBytes),
        (New-Object System.Text.UTF8Encoding($false))
    )
}

$env:JWT_SECRET = [System.IO.File]::ReadAllText($secretPath).Trim()
$env:APP_UPLOAD_DIR = Join-Path $projectRoot 'uploads'
if (-not $env:LOCAL_AI_URL) {
    $env:LOCAL_AI_URL = 'http://127.0.0.1:11434'
}
try {
    Push-Location $backendPath
    try { & mvn.cmd spring-boot:run } finally { Pop-Location }
} finally {
    Remove-Item Env:JWT_SECRET -ErrorAction SilentlyContinue
    Remove-Item Env:APP_UPLOAD_DIR -ErrorAction SilentlyContinue
}
