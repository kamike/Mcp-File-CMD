# Run on a clean Windows release runner under the account doing the installation.
$ErrorActionPreference = 'Stop'
$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
$setup = (Resolve-Path "release/mcp-file-cmd-$version-win-x64.exe").Path
$oldSetup = Join-Path $env:RUNNER_TEMP 'mcp-file-cmd-0.1.0-win-x64.exe'
$installDir = Join-Path $env:RUNNER_TEMP 'Mcp install test'
$app = Join-Path $installDir 'Mcp-File-CMD.exe'
$uninstall = Join-Path $installDir 'Uninstall Mcp-File-CMD.exe'
$marker = Join-Path $installDir 'old-install-test.txt'

function Run-Setup($file, $arguments) {
    $process = Start-Process -FilePath $file -ArgumentList $arguments -Wait -PassThru
    if ($process.ExitCode -ne 0) { throw "$file exited with $($process.ExitCode)" }
}

Invoke-WebRequest 'https://github.com/kamike/Mcp-File-CMD/releases/download/v0.1.0/mcp-file-cmd-0.1.0-win-x64.exe' -OutFile $oldSetup
if ((Get-FileHash $oldSetup).Hash -ne '28c5d09041ecb759abfa6d8f812b75261249b9fbc76f9560b0dafa9279a32f3d') {
    throw 'Unexpected legacy installer'
}
# NSIS requires an unquoted /D path as the final argument.
Run-Setup $oldSetup "/S /D=$installDir"
if ((Get-FileHash $uninstall).Hash -ne 'f906b70e7d6a23f910fafacab0f63b7aeaa2638809d451668e775d6c15f5de11') {
    throw 'Expected the published v0.1.0 uninstaller'
}

# First exercise migration, then exercise the regular upgrade path.
foreach ($attempt in 1..2) {
    Set-Content $marker 'The previous uninstaller must remove this file.'
    Run-Setup $setup '/S'
    $registered = Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' |
        Where-Object { $_.DisplayName -like 'Mcp-File-CMD*' -and $_.DisplayVersion -eq $version }
    if ((Test-Path $marker) -or !(Test-Path $app) -or !$registered) {
        throw "Upgrade $attempt did not replace the previous installation"
    }
}

Run-Setup $uninstall '/S'
# NSIS can hand off to a temporary copy. Verify the actual cleanup after /S returns.
$timer = [Diagnostics.Stopwatch]::StartNew()
while ($true) {
    $appPresent = Test-Path -LiteralPath $app
    $remaining = @(Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*' |
        Where-Object { $_.DisplayName -like 'Mcp-File-CMD*' })
    if (!$appPresent -and !$remaining.Count) {
        Write-Host "Uninstall verified $($timer.ElapsedMilliseconds) ms after /S returned"
        break
    }
    if ($timer.Elapsed.TotalSeconds -ge 60) {
        throw "Uninstall timed out: $app present=$appPresent; remaining keys: $($remaining.PSChildName -join ', ')"
    }
    Start-Sleep -Milliseconds 500
}
