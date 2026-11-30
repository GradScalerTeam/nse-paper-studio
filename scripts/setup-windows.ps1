# Sets up a Windows 10/11 PC to run and build Zubi Dubi. Safe to run again:
# it skips anything already installed. Run from the project folder in PowerShell:
#   powershell -ExecutionPolicy Bypass -File scripts\setup-windows.ps1
$ErrorActionPreference = "Stop"
Set-Location (Join-Path $PSScriptRoot "..")

function Step($text) { Write-Host "`n==> $text" -ForegroundColor Cyan }
function Have($cmd) { [bool](Get-Command $cmd -ErrorAction SilentlyContinue) }
function Refresh-Path {
  $env:Path = [Environment]::GetEnvironmentVariable("Path", "Machine") + ";" +
              [Environment]::GetEnvironmentVariable("Path", "User")
}

if (-not (Have winget)) {
  Write-Host "winget is missing. Install 'App Installer' from the Microsoft Store, then run this again."
  exit 1
}

Step "Microsoft C++ Build Tools (needed by Rust)"
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$hasCpp = (Test-Path $vswhere) -and
  (& $vswhere -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath)
if ($hasCpp) { Write-Host "Installed." } else {
  winget install --id Microsoft.VisualStudio.2022.BuildTools -e --accept-package-agreements --accept-source-agreements `
    --override "--wait --passive --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"
}

Step "WebView2 runtime"
$wv = "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
if (Test-Path $wv) { Write-Host "Installed." } else {
  winget install --id Microsoft.EdgeWebView2Runtime -e --accept-package-agreements --accept-source-agreements
}

Step "Node.js 20+"
$nodeOk = (Have node) -and ([int]((node -p "process.versions.node.split('.')[0]")) -ge 20)
if ($nodeOk) { Write-Host "Installed: $(node -v)" } else {
  winget install --id OpenJS.NodeJS.LTS -e --accept-package-agreements --accept-source-agreements
  Refresh-Path
}

Step "pnpm"
if (Have pnpm) { Write-Host "Installed: $(pnpm -v)" } else { npm install -g pnpm; Refresh-Path }

Step "Rust"
if (Have cargo) { Write-Host "Installed." } else {
  winget install --id Rustlang.Rustup -e --accept-package-agreements --accept-source-agreements
  Refresh-Path
}
rustup default stable-msvc

Step "Project dependencies"
pnpm install

Step "Antigravity CLI (agy)"
if (Have agy) {
  $list = agy mcp list 2>$null | Out-String
  foreach ($src in @(@("nse-bhavcopy", "https://mcp.nseindia.in/bhavcopy/cm/mcp"),
                     @("nse-cm-market", "https://mcp.nseindia.in/cmmkt/mcp"))) {
    if ($list -match "(?m)^$($src[0])\s") { Write-Host "NSE source $($src[0]) already added." }
    else { agy mcp add $src[0] $src[1] }
  }
} else {
  Write-Host "Not found. Install it from https://antigravity.google and sign in,"
  Write-Host "then run this script again to add the NSE data sources."
}

Step "Done"
Write-Host "Run in the browser:   pnpm dev"
Write-Host "Run as a desktop app: pnpm tauri dev"
Write-Host "Build the installer:  pnpm tauri build"
Write-Host "Open a new terminal first so it picks up the newly installed tools."
