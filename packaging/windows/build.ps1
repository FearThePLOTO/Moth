# Build the versioned Windows zip and branded Inno Setup wizard.
#
# Usage: mise run package:windows
# Requires: dist\MothIDE from `mise run package`, Inno Setup 6 (ISCC.exe).

$ErrorActionPreference = "Stop"
$repo = (Resolve-Path (Join-Path $PSScriptRoot "..\..")).Path
Set-Location $repo

$version = (Select-String -Path "pyproject.toml" -Pattern '^version = "([^"]+)"' |
    Select-Object -First 1).Matches[0].Groups[1].Value
if (-not $version) { throw "Could not read version from pyproject.toml" }

$app = Join-Path $repo "dist\MothIDE"
if (-not (Test-Path (Join-Path $app "MothIDE.exe"))) {
    throw "Missing dist\MothIDE\MothIDE.exe. Run 'mise run package' first."
}

# wizard-banner.bmp is committed portrait art (source:
# docs/assets/moth-banner-vertical.gif). Refresh only the square icon from the
# source artwork so it stays clean at 55x55.
Add-Type -AssemblyName System.Drawing
$iconSource = [System.Drawing.Image]::FromFile((Join-Path $repo "docs\assets\moth-icon.png"))
try {
    $small = New-Object System.Drawing.Bitmap(55, 55, [System.Drawing.Imaging.PixelFormat]::Format24bppRgb)
    try {
        $graphics = [System.Drawing.Graphics]::FromImage($small)
        try {
            $graphics.Clear([System.Drawing.Color]::FromArgb(16, 29, 24))
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
            $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::Half
            $graphics.DrawImage($iconSource, 2, 2, 51, 51)
        } finally { $graphics.Dispose() }
        $small.Save((Join-Path $PSScriptRoot "wizard-small.bmp"), [System.Drawing.Imaging.ImageFormat]::Bmp)
    } finally { $small.Dispose() }
} finally { $iconSource.Dispose() }

$webviewSetup = Join-Path $PSScriptRoot "MicrosoftEdgeWebview2Setup.exe"
if (-not (Test-Path $webviewSetup)) {
    Write-Host "Downloading Microsoft Edge WebView2 Evergreen Bootstrapper..."
    Invoke-WebRequest -Uri "https://go.microsoft.com/fwlink/p/?LinkId=2124703" -OutFile $webviewSetup -UseBasicParsing
}
# mise and other shells may prepend PowerShell 7 modules to PSModulePath even
# when this task runs under Windows PowerShell 5.1. Load its matching module.
Import-Module (Join-Path $PSHOME "Modules\Microsoft.PowerShell.Security\Microsoft.PowerShell.Security.psd1") -ErrorAction Stop
$signature = Get-AuthenticodeSignature $webviewSetup
if ($signature.Status -ne "Valid" -or $signature.SignerCertificate.Subject -notmatch "Microsoft Corporation") {
    Remove-Item $webviewSetup -Force -ErrorAction SilentlyContinue
    throw "WebView2 bootstrapper signature check failed: $($signature.Status)"
}

$zip = Join-Path $repo "dist\Moth-v$version-windows.zip"
Remove-Item $zip -Force -ErrorAction SilentlyContinue
Compress-Archive -Path $app -DestinationPath $zip -Force

$iscc = Get-Command "ISCC.exe" -ErrorAction SilentlyContinue
if ($iscc) {
    $isccPath = $iscc.Source
} else {
    $isccPath = @(
        (Join-Path $env:LOCALAPPDATA "Programs\Inno Setup 6\ISCC.exe"),
        (Join-Path ${env:ProgramFiles(x86)} "Inno Setup 6\ISCC.exe"),
        (Join-Path $env:ProgramFiles "Inno Setup 6\ISCC.exe")
    ) | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
}
if (-not $isccPath) { throw "Inno Setup 6 (ISCC.exe) not found. Install it from https://jrsoftware.org/isdl.php." }

& $isccPath "/DMyAppVersion=$version" (Join-Path $PSScriptRoot "moth.iss")
if ($LASTEXITCODE -ne 0) { throw "ISCC failed with exit code $LASTEXITCODE" }

$setup = Join-Path $repo "dist\Moth-v$version-windows-setup.exe"
if (-not (Test-Path $setup)) { throw "Setup output missing: $setup" }
Write-Host "Built dist\Moth-v$version-windows.zip"
Write-Host "Built dist\Moth-v$version-windows-setup.exe"
