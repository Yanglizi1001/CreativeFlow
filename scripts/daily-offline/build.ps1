param([string]$esbuild)
$ErrorActionPreference='Stop'
Push-Location (Join-Path $PSScriptRoot '../..')
try {
  node scripts/daily-offline/build.cjs $esbuild
  if ($LASTEXITCODE) { throw 'Offline build failed' }
} finally { Pop-Location }
