# ==============================================================================
# SE Caption Generator - Automated Extension Installer for Adobe After Effects
# ==============================================================================

Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  SE Caption Generator - CEP Extension Installer       " -ForegroundColor Cyan
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host ""

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$ExtensionSource = Join-Path $ScriptDir "extension"

if (-not (Test-Path (Join-Path $ExtensionSource "CSXS\manifest.xml"))) {
    Write-Host "[ERROR] Could not find extension folder at: $ExtensionSource" -ForegroundColor Red
    exit 1
}

# 1. Enable Adobe CEP PlayerDebugMode in Windows Registry for CC 2019 - 2026+
Write-Host "[1/3] Configuring Adobe CEP PlayerDebugMode in Registry..." -ForegroundColor Yellow
$csxsVersions = 9..22
foreach ($v in $csxsVersions) {
    $regPath = "HKCU:\Software\Adobe\CSXS.$v"
    try {
        if (-not (Test-Path $regPath)) {
            New-Item -Path $regPath -Force | Out-Null
        }
        Set-ItemProperty -Path $regPath -Name "PlayerDebugMode" -Value "1" -Type String -Force
        Set-ItemProperty -Path $regPath -Name "LogLevel" -Value "1" -Type String -Force
    } catch {
        Write-Host "      Warning: Could not set CSXS.$v" -ForegroundColor DarkGray
    }
}
Write-Host "      PlayerDebugMode enabled for CSXS 9 through 22." -ForegroundColor Green

# 2. Determine target CEP extensions folder
Write-Host "[2/3] Setting up CEP Extension folder..." -ForegroundColor Yellow

# Write install-config.json inside extension so CEP knows the bundle root directory
$configObj = @{
    rootDir = $ScriptDir
    engineDir = (Join-Path $ScriptDir "engine")
    modelPath = (Join-Path $ScriptDir "ggml-small.bin")
    installedAt = (Get-Date).ToString("yyyy-MM-ddTHH:mm:ssZ")
}
$configJson = $configObj | ConvertTo-Json -Compress
Set-Content -Path (Join-Path $ExtensionSource "install-config.json") -Value $configJson -Force

$cepDir = Join-Path $env:APPDATA "Adobe\CEP\extensions"
if (-not (Test-Path $cepDir)) {
    New-Item -ItemType Directory -Path $cepDir -Force | Out-Null
}

$targetDir = Join-Path $cepDir "com.se.captiongenerator"

# Remove existing link/folder if present
if (Test-Path $targetDir) {
    Write-Host "      Removing previous installation at $targetDir..." -ForegroundColor DarkGray
    Remove-Item -Path $targetDir -Recurse -Force -ErrorAction SilentlyContinue
}

# Create directory junction for instant zero-copy loading
$junctionSuccess = $false
try {
    New-Item -ItemType Junction -Path $targetDir -Target $ExtensionSource -Force | Out-Null
    $junctionSuccess = $true
    Write-Host "      Created directory link: $targetDir -> $ExtensionSource" -ForegroundColor Green
} catch {
    Write-Host "      Junction creation fell back to directory copy..." -ForegroundColor DarkGray
}

if (-not $junctionSuccess) {
    Copy-Item -Path $ExtensionSource -Destination $targetDir -Recurse -Force
    Write-Host "      Copied extension files to: $targetDir" -ForegroundColor Green
}

# 3. Verify Model and Engine Presence
Write-Host "[3/3] Verifying Bundled AI Runtime & Model..." -ForegroundColor Yellow
$modelPath = Join-Path $ScriptDir "ggml-small.bin"
$whisperPath = Join-Path $ScriptDir "engine\whisper-cli.exe"
$ffmpegPath = Join-Path $ScriptDir "engine\ffmpeg.exe"

if (Test-Path $modelPath) {
    $sizeMb = [Math]::Round((Get-Item $modelPath).Length / 1MB)
    Write-Host "      Model: ggml-small.bin verified ($sizeMb MB)" -ForegroundColor Green
} else {
    Write-Host "      [WARNING] ggml-small.bin not found in $ScriptDir" -ForegroundColor Red
}

if (Test-Path $whisperPath) {
    Write-Host "      Runtime: whisper-cli.exe verified" -ForegroundColor Green
} else {
    Write-Host "      [WARNING] whisper-cli.exe not found in $ScriptDir\engine" -ForegroundColor Red
}

if (Test-Path $ffmpegPath) {
    Write-Host "      Runtime: ffmpeg.exe verified" -ForegroundColor Green
} else {
    Write-Host "      [WARNING] ffmpeg.exe not found in $ScriptDir\engine" -ForegroundColor Red
}

Write-Host ""
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host "  Installation Completed Successfully!                  " -ForegroundColor Green
Write-Host "========================================================" -ForegroundColor Cyan
Write-Host ""
Write-Host "Next Steps:" -ForegroundColor White
Write-Host "1. Launch (or restart) Adobe After Effects."
Write-Host "2. In the top menu, go to: Window -> Extensions -> SE Caption Generator"
Write-Host "3. Enter your license key in the License panel."
Write-Host "4. Click 'GENERATE CAPTIONS'!"
Write-Host ""
