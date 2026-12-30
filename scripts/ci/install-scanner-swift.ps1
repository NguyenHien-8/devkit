# Install Swift without exporting the runner's entire environment to GITHUB_ENV.
$ErrorActionPreference = 'Stop'
if ($env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_ACTIONS -ne 'true') {
    throw 'This installer is only for Windows Actions runners.'
}

$version = '6.4.1'
$checksums = @{
    X64   = '9382e14919eeae5e7b5dbfe0575452fe2154178e089a595c8b44d03960d91d59'
    ARM64 = 'faff6a12cdae099d76372ca971b0c83b13280ad704e1022faa599dbe0b146e64'
}
$expected = $checksums[$env:RUNNER_ARCH]
if (-not $expected) { throw "Unsupported Swift architecture $env:RUNNER_ARCH" }
$platform = if ($env:RUNNER_ARCH -eq 'ARM64') { 'windows10-arm64' } else { 'windows10' }
$url = "https://download.swift.org/swift-$version-release/$platform/swift-$version-RELEASE/swift-$version-RELEASE-$platform.exe"
$installer = Join-Path $env:RUNNER_TEMP 'swift-scanner-installer.exe'
try {
    curl.exe --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --retry 3 --output $installer $url
    if ($LASTEXITCODE -ne 0 -or (Get-FileHash -LiteralPath $installer -Algorithm SHA256).Hash -ne $expected) {
        throw 'Swift installer download or checksum verification failed.'
    }
    $process = Start-Process -FilePath $installer -ArgumentList '/quiet' -Wait -PassThru -WindowStyle Hidden
    if ($process.ExitCode -notin 0, 3010) { throw "Swift installation failed with exit code $($process.ExitCode)" }
} finally {
    if (Test-Path -LiteralPath $installer) { Remove-Item -LiteralPath $installer }
}

# Only propagate the SDK and Swift binaries. Preserve TLS settings and other toolchains.
$paths = foreach ($scope in 'Machine', 'User') {
    [Environment]::GetEnvironmentVariable('Path', $scope) -split ';' |
        Where-Object { $_ -match '\\Swift\\' } |
        ForEach-Object { [Environment]::ExpandEnvironmentVariables($_) }
}
$sdk = [Environment]::GetEnvironmentVariable('SDKROOT', 'User') ?? [Environment]::GetEnvironmentVariable('SDKROOT', 'Machine')
if (-not $paths -or -not $sdk -or -not (Test-Path -LiteralPath $sdk)) { throw 'Missing Swift toolchain or SDK.' }
$env:Path = ($paths -join ';') + ';' + $env:Path
$env:SDKROOT = $sdk
$installed = swift --version
if ($LASTEXITCODE -ne 0 -or "$installed" -notlike "*$version*") { throw "Unexpected Swift compiler: $installed" }
Write-Output $installed
Add-Content -LiteralPath $env:GITHUB_PATH -Value $paths
Add-Content -LiteralPath $env:GITHUB_ENV -Value "SDKROOT=$sdk"
