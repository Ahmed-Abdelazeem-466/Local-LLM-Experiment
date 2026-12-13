$ErrorActionPreference = 'Stop'

$Root = Split-Path -Parent $PSScriptRoot
$SourceDir = Join-Path $Root 'multimodel'
$OutputJar = Join-Path $SourceDir 'tts_server.jar'
$SdkRoot = 'C:\Users\HP\AppData\Local\Android\Sdk'
$AndroidJar = Join-Path $SdkRoot 'platforms\android-35\android.jar'
$D8 = Join-Path $SdkRoot 'build-tools\35.0.0\d8.bat'

$JavacCommand = Get-Command javac -ErrorAction SilentlyContinue
$JarCommand = Get-Command jar -ErrorAction SilentlyContinue
if ($null -eq $JavacCommand) {
    throw 'javac was not found on PATH; install/use JDK 17 without a global install.'
}
if ($null -eq $JarCommand) {
    throw 'jar was not found on PATH; use the JDK 17 installation that supplies javac.'
}
if (-not [System.IO.File]::Exists($AndroidJar)) {
    throw "Android API jar not found: $AndroidJar"
}
if (-not [System.IO.File]::Exists($D8)) {
    throw "D8 not found: $D8"
}

$Sources = @(Get-ChildItem -LiteralPath $SourceDir -Filter '*.java' -File | Sort-Object FullName)
if ($Sources.Count -eq 0) {
    throw "No Java sources found in $SourceDir"
}

$BuildRoot = Join-Path $env:TEMP ('tts-server-build-' + [guid]::NewGuid().ToString('N'))
$ClassesDir = Join-Path $BuildRoot 'classes'
$DexDir = Join-Path $BuildRoot 'dex'
New-Item -ItemType Directory -Path $ClassesDir, $DexDir -Force | Out-Null

try {
    Write-Host "Compiling $($Sources.Count) Java sources with --release 11..."
    & $JavacCommand.Source --release 11 -cp $AndroidJar -d $ClassesDir ($Sources | ForEach-Object FullName)
    if ($LASTEXITCODE -ne 0) {
        throw "javac failed with exit code $LASTEXITCODE"
    }

    Write-Host 'Converting class files to dex with Android build-tools 35.0.0...'
    $ClassesJar = Join-Path $BuildRoot 'classes.jar'
    & $JarCommand.Source --create --file $ClassesJar -C $ClassesDir .
    if ($LASTEXITCODE -ne 0) { throw 'class jar packaging failed' }
    & $D8 --min-api 28 --lib $AndroidJar --output $DexDir $ClassesJar
    if ($LASTEXITCODE -ne 0) {
        throw "d8 failed with exit code $LASTEXITCODE"
    }

    $DexFile = Join-Path $DexDir 'classes.dex'
    if (-not (Test-Path -LiteralPath $DexFile)) {
        throw "d8 did not produce $DexFile"
    }
    Write-Host "Packaging $OutputJar..."
    $CandidateJar = Join-Path $BuildRoot 'tts_server.jar'
    & $JarCommand.Source --create --file $CandidateJar -C $DexDir classes.dex
    if ($LASTEXITCODE -ne 0) {
        throw "jar failed with exit code $LASTEXITCODE"
    }
    Move-Item -LiteralPath $CandidateJar -Destination $OutputJar -Force

    $size = (Get-Item -LiteralPath $OutputJar).Length
    Write-Host "Built $OutputJar ($size bytes; contains classes.dex)."
} finally {
    if (Test-Path -LiteralPath $BuildRoot) {
        Remove-Item -LiteralPath $BuildRoot -Recurse -Force -ErrorAction SilentlyContinue
    }
}
