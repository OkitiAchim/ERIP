param(
    [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'PgConnection.ps1')

$backupRoot = Join-Path $ProjectRoot 'backups'
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$dbBackup = Join-Path $backupRoot "erip-$stamp.dump"
$assetsBackup = Join-Path $backupRoot "erip-assets-$stamp.zip"
$manifestPath = Join-Path $backupRoot "erip-$stamp-manifest.json"
$stageRoot = Join-Path $env:TEMP "erip-backup-$stamp-$PID"

New-Item -ItemType Directory -Path $backupRoot -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stageRoot 'data\processed\akure-south\analysis') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $stageRoot 'data\boundaries') -Force | Out-Null

try {
    Set-EripPgEnvironment -ProjectRoot $ProjectRoot
    $pgDump = Get-EripPgUtility -Name 'pg_dump'
    $pgRestore = Get-EripPgUtility -Name 'pg_restore'
    & $pgDump '--format=custom' '--no-owner' '--no-acl' '--file' $dbBackup
    if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit code $LASTEXITCODE." }
    if (-not (Test-Path -LiteralPath $dbBackup) -or (Get-Item -LiteralPath $dbBackup).Length -eq 0) {
        throw 'pg_dump did not create a non-empty backup file.'
    }
    & $pgRestore '--list' $dbBackup | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "pg_restore could not read the archive (exit code $LASTEXITCODE)." }

    $dataRoot = Join-Path $ProjectRoot 'data'
    $analysisSource = Join-Path $dataRoot 'processed\akure-south\analysis'
    $boundarySource = Join-Path $dataRoot 'boundaries'
    if (-not (Test-Path -LiteralPath $analysisSource) -or -not (Test-Path -LiteralPath $boundarySource)) {
        throw 'Required processed assets or boundary files are missing.'
    }
    Copy-Item -Path (Join-Path $analysisSource '*') -Destination (Join-Path $stageRoot 'data\processed\akure-south\analysis') -Recurse -Force
    Copy-Item -Path (Join-Path $boundarySource '*') -Destination (Join-Path $stageRoot 'data\boundaries') -Recurse -Force
    $sourceRegister = Join-Path $dataRoot 'source_register.json'
    if (Test-Path -LiteralPath $sourceRegister) { Copy-Item -LiteralPath $sourceRegister -Destination (Join-Path $stageRoot 'data\source_register.json') }
    Compress-Archive -Path (Join-Path $stageRoot 'data') -DestinationPath $assetsBackup -CompressionLevel Optimal -Force

    $manifest = [ordered]@{
        created_utc = [DateTime]::UtcNow.ToString('o')
        database = $env:PGDATABASE
        database_archive = (Split-Path -Leaf $dbBackup)
        database_archive_bytes = (Get-Item -LiteralPath $dbBackup).Length
        runtime_assets_archive = (Split-Path -Leaf $assetsBackup)
        runtime_assets_archive_bytes = (Get-Item -LiteralPath $assetsBackup).Length
        runtime_asset_scope = @('data/processed/akure-south/analysis', 'data/boundaries', 'data/source_register.json')
        raw_source_data_included = $false
        note = 'Raw downloaded inputs must be archived separately for full pipeline reproducibility.'
    }
    $manifest | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $manifestPath -Encoding utf8
    Write-Output "Database backup: $dbBackup"
    Write-Output "Runtime asset archive: $assetsBackup"
    Write-Output "Manifest: $manifestPath"
}
finally {
    Clear-EripPgEnvironment
    $resolvedStage = [System.IO.Path]::GetFullPath($stageRoot)
    $resolvedTemp = [System.IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
    if ($resolvedStage.StartsWith($resolvedTemp, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $resolvedStage)) {
        Remove-Item -LiteralPath $resolvedStage -Recurse -Force
    }
}
