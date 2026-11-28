# ==============================================================================
# SE Caption Generator - Production Release Packager
# Builds a standalone ZIP installer bundle ready for distribution.
# ==============================================================================

param(
    [string]$OutZip = ""
)

# Use the folder this script lives in (no hard-coded drive letters)
$RootDir = $PSScriptRoot
if (-not $OutZip) {
    $Version = "1.2.0"
    try {
        [xml]$mf = Get-Content (Join-Path $RootDir "extension\CSXS\manifest.xml")
        $Version = $mf.ExtensionManifest.ExtensionBundleVersion
    } catch {}
    $OutZip = Join-Path $RootDir ("output\SE_Caption_Generator_v" + $Version + "_Windows.zip")
}
$StageDir = Join-Path $RootDir "temp\package_stage"

Write-Host "Creating production ZIP package..." -ForegroundColor Cyan

if (Test-Path $StageDir) {
    Remove-Item $StageDir -Recurse -Force
}
New-Item -ItemType Directory -Path $StageDir -Force | Out-Null

# 1. Copy root files
Copy-Item (Join-Path $RootDir "ggml-small.bin") -Destination $StageDir -Force
Copy-Item (Join-Path $RootDir "README.txt") -Destination $StageDir -Force
if (Test-Path (Join-Path $RootDir "CHANGELOG.txt")) { Copy-Item (Join-Path $RootDir "CHANGELOG.txt") -Destination $StageDir -Force }
if (Test-Path (Join-Path $RootDir "THIRD-PARTY-NOTICES.txt")) { Copy-Item (Join-Path $RootDir "THIRD-PARTY-NOTICES.txt") -Destination $StageDir -Force }
Copy-Item (Join-Path $RootDir "install.bat") -Destination $StageDir -Force
Copy-Item (Join-Path $RootDir "install.ps1") -Destination $StageDir -Force

# Optional Silero VAD model (enables "Skip silence")
Get-ChildItem -Path $RootDir -Filter "ggml-silero*.bin" -ErrorAction SilentlyContinue | ForEach-Object { Copy-Item $_.FullName -Destination $StageDir -Force }

# 2. Copy directories - engine: only what whisper-cli and ffmpeg need at runtime
#    (the whisper.cpp build also contains ~35 demo/test programs we don't ship)
$EngineSrc = Join-Path $RootDir "engine"
$EngineDst = Join-Path $StageDir "engine"
New-Item -ItemType Directory -Path $EngineDst -Force | Out-Null
$EngineKeep = @("whisper-cli.exe", "ffmpeg.exe", "whisper.dll", "ggml.dll", "ggml-base.dll")
foreach ($f in $EngineKeep) {
    $src = Join-Path $EngineSrc $f
    if (Test-Path $src) { Copy-Item $src -Destination $EngineDst -Force } else { Write-Host "  [WARNING] engine\$f is missing" -ForegroundColor Red }
}
# CPU backends are picked at runtime for the user's processor - ship all of them
Get-ChildItem -Path $EngineSrc -Filter "ggml-cpu-*.dll" | ForEach-Object { Copy-Item $_.FullName -Destination $EngineDst -Force }
# GPU backends if present (ggml-vulkan.dll / ggml-cuda.dll builds)
Get-ChildItem -Path $EngineSrc -Filter "ggml-*.dll" | Where-Object { $_.Name -notlike "ggml-cpu-*" -and $EngineKeep -notcontains $_.Name } | ForEach-Object { Copy-Item $_.FullName -Destination $EngineDst -Force }

Copy-Item (Join-Path $RootDir "extension") -Destination $StageDir -Recurse -Force
Copy-Item (Join-Path $RootDir "scripts") -Destination $StageDir -Recurse -Force

# 2b. Strip files that must not ship in the Windows package
$devConfig = Join-Path $StageDir "extension\install-config.json"
if (Test-Path $devConfig) { Remove-Item $devConfig -Force }   # contains this PC's paths; install.ps1 recreates it

# 3. Create empty temp and output folders
New-Item -ItemType Directory -Path (Join-Path $StageDir "temp") -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $StageDir "output") -Force | Out-Null

# 4. Create ZIP
if (Test-Path $OutZip) {
    Remove-Item $OutZip -Force
}
Write-Host "Compressing bundle to $OutZip (this may take a few seconds)..." -ForegroundColor Yellow

Compress-Archive -Path "$StageDir\*" -DestinationPath $OutZip -CompressionLevel Optimal

# Cleanup staging
Remove-Item $StageDir -Recurse -Force

$zipSizeMb = [Math]::Round((Get-Item $OutZip).Length / 1MB, 2)
Write-Host "Package created successfully: $OutZip ($zipSizeMb MB)" -ForegroundColor Green
