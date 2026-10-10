param(
    [Parameter(Mandatory)][string]$DatabaseArchive,
    [Parameter(Mandatory)][string]$TargetDatabase,
    [string]$RuntimeAssetsArchive,
    [switch]$RestoreRuntimeAssets,
    [switch]$ProceedWithRestore,
    [string]$ProjectRoot = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path
)

$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot 'PgConnection.ps1')

if (-not $ProceedWithRestore) { throw 'Restore not started. Re-run with -ProceedWithRestore after reviewing the runbook.' }
if ($TargetDatabase -in @('postgres', 'template0', 'template1')) { throw 'Refusing to restore over a PostgreSQL system database.' }
$archivePath = (Resolve-Path -LiteralPath $DatabaseArchive).Path
if (-not $RuntimeAssetsArchive -and $RestoreRuntimeAssets) { throw 'Provide -RuntimeAssetsArchive when requesting an asset restore.' }
if ($RuntimeAssetsArchive -and -not $RestoreRuntimeAssets) { throw 'Pass -RestoreRuntimeAssets to restore files; database restore alone will leave current files untouched.' }

$typedDatabase = Read-Host "This replaces objects in '$TargetDatabase'. Type the database name to continue"
if ($typedDatabase -cne $TargetDatabase) { throw 'Restore cancelled: confirmation did not match the target database.' }
if ($RestoreRuntimeAssets) {
    $typedAssets = Read-Host "This overwrites generated analysis assets and boundaries. Type RESTORE ASSETS to continue"
    if ($typedAssets -cne 'RESTORE ASSETS') { throw 'Asset restore cancelled.' }
}

$stagingRoot = Join-Path $env:TEMP "erip-restore-$([Guid]::NewGuid().ToString('N'))"
try {
    Set-EripPgEnvironment -ProjectRoot $ProjectRoot
    $pgRestore = Get-EripPgUtility -Name 'pg_restore'
    $env:PGDATABASE = $TargetDatabase
    & $pgRestore '--clean' '--if-exists' '--no-owner' '--no-acl' '--exit-on-error' "--dbname=$TargetDatabase" $archivePath
    if ($LASTEXITCODE -ne 0) { throw "pg_restore failed with exit code $LASTEXITCODE." }

    if ($RestoreRuntimeAssets) {
        $assetArchivePath = (Resolve-Path -LiteralPath $RuntimeAssetsArchive).Path
        Expand-Archive -LiteralPath $assetArchivePath -DestinationPath $stagingRoot -Force
        $stagedData = Join-Path $stagingRoot 'data'
        $stagedAnalysis = Join-Path $stagedData 'processed\akure-south\analysis'
        $stagedBoundaries = Join-Path $stagedData 'boundaries'
        if (-not (Test-Path -LiteralPath (Join-Path $stagedAnalysis 'layer_catalog.json')) -or -not (Test-Path -LiteralPath $stagedBoundaries)) {
            throw 'Asset archive does not contain the expected ERIP analysis catalog and boundaries.'
        }
        $destinationData = Join-Path $ProjectRoot 'data'
        New-Item -ItemType Directory -Path (Join-Path $destinationData 'processed\akure-south') -Force | Out-Null
        New-Item -ItemType Directory -Path $destinationData -Force | Out-Null
        Copy-Item -LiteralPath $stagedAnalysis -Destination (Join-Path $destinationData 'processed\akure-south\analysis') -Recurse -Force
        Copy-Item -LiteralPath $stagedBoundaries -Destination (Join-Path $destinationData 'boundaries') -Recurse -Force
        $register = Join-Path $stagedData 'source_register.json'
        if (Test-Path -LiteralPath $register) { Copy-Item -LiteralPath $register -Destination (Join-Path $destinationData 'source_register.json') -Force }
    }
    Write-Output "Restore completed for database '$TargetDatabase'."
}
finally {
    Clear-EripPgEnvironment
    $resolvedStage = [System.IO.Path]::GetFullPath($stagingRoot)
    $resolvedTemp = [System.IO.Path]::GetFullPath($env:TEMP).TrimEnd('\') + '\'
    if ($resolvedStage.StartsWith($resolvedTemp, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $resolvedStage)) {
        Remove-Item -LiteralPath $resolvedStage -Recurse -Force
    }
}
