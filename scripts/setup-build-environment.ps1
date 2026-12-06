#Requires -RunAsAdministrator

$ErrorActionPreference = "Stop"

$packages = @(
    "Git.Git",
    "OpenJS.NodeJS.LTS",
    "Python.Python.3.12",
    "Microsoft.PowerShell",
    "Microsoft.VisualStudioCode",
    "7zip.7zip"
)

foreach ($package in $packages) {
    Write-Host "Installing $package..." -ForegroundColor Cyan

    winget install `
        --id $package `
        --exact `
        --silent `
        --accept-package-agreements `
        --accept-source-agreements `
        --disable-interactivity

    if ($LASTEXITCODE -ne 0) {
        throw "Installation failed: $package"
    }
}

# Visual Studio Build Tools with C++ support
winget install `
    --id Microsoft.VisualStudio.2022.BuildTools `
    --exact `
    --accept-package-agreements `
    --accept-source-agreements `
    --override "--quiet --wait --norestart --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"

if ($LASTEXITCODE -ne 0) {
    throw "Visual Studio Build Tools installation failed"
}

# Create directories
New-Item -ItemType Directory -Force -Path "C:\Dev"
New-Item -ItemType Directory -Force -Path "C:\Builds"
New-Item -ItemType Directory -Force -Path "C:\TestResults"

Write-Host "Setup complete. Restart Windows." -ForegroundColor Green