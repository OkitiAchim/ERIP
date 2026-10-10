function Set-EripPgEnvironment {
    param([Parameter(Mandatory)][string]$ProjectRoot)

    $connection = $env:ERIP_MIGRATION_DATABASE_URL
    if (-not $connection) { $connection = $env:DATABASE_URL }
    $sslSetting = $env:DATABASE_SSL
    if (-not $connection) {
        $envPath = Join-Path $ProjectRoot 'backend\.env'
        if (-not (Test-Path -LiteralPath $envPath)) { throw 'No backend/.env file or database URL environment variable was found.' }
        $lines = Get-Content -LiteralPath $envPath
        $entry = $lines | Where-Object { $_ -match '^ERIP_MIGRATION_DATABASE_URL=' } | Select-Object -First 1
        if (-not $entry) { $entry = $lines | Where-Object { $_ -match '^DATABASE_URL=' } | Select-Object -First 1 }
        if (-not $entry) { throw 'No ERIP_MIGRATION_DATABASE_URL or DATABASE_URL is configured.' }
        $connection = $entry.Substring($entry.IndexOf('=') + 1).Trim().Trim('"').Trim("'")
        $sslEntry = $lines | Where-Object { $_ -match '^DATABASE_SSL=' } | Select-Object -First 1
        if ($sslEntry) { $sslSetting = $sslEntry.Substring($sslEntry.IndexOf('=') + 1).Trim() }
    }

    try { $uri = [Uri]$connection } catch { throw 'The configured database URL is invalid.' }
    if ($uri.Scheme -notin @('postgres', 'postgresql')) { throw 'The database URL must use postgres or postgresql.' }
    $userinfo = $uri.UserInfo.Split(':', 2)
    if ($userinfo.Count -ne 2) { throw 'The database URL must include a username and password.' }
    $database = [Uri]::UnescapeDataString($uri.AbsolutePath.TrimStart('/'))
    if (-not $database) { throw 'The database URL must include a database name.' }

    $env:PGHOST = $uri.Host
    $env:PGPORT = if ($uri.Port -gt 0) { [string]$uri.Port } else { '5432' }
    $env:PGUSER = [Uri]::UnescapeDataString($userinfo[0])
    $env:PGPASSWORD = [Uri]::UnescapeDataString($userinfo[1])
    $env:PGDATABASE = $database
    $env:PGSSLMODE = if ($sslSetting -eq 'true') { 'verify-full' } else { 'disable' }
}

function Get-EripPgUtility {
    param([Parameter(Mandatory)][string]$Name)
    $command = Get-Command "$Name.exe" -ErrorAction SilentlyContinue
    if ($command) { return $command.Source }
    $defaultPath = Join-Path ${env:ProgramFiles} "PostgreSQL\18\bin\$Name.exe"
    if (Test-Path -LiteralPath $defaultPath) { return $defaultPath }
    throw "$Name.exe was not found. Install PostgreSQL command-line tools or add them to PATH."
}

function Clear-EripPgEnvironment {
    foreach ($name in @('PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE', 'PGSSLMODE')) {
        Remove-Item "Env:$name" -ErrorAction SilentlyContinue
    }
}
