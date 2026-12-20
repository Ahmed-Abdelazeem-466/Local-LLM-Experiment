[CmdletBinding()]
param(
    [string]$Sdk = "$env:LOCALAPPDATA\Android\Sdk",
    [string]$BuildToolsVersion = "35.0.0",
    [string]$Platform = "android-35"
)
$ErrorActionPreference = 'Stop'

function Check([string]$stage) {
    if ($LASTEXITCODE -ne 0) { throw "$stage failed (exit code $LASTEXITCODE)" }
}

$root = Split-Path $PSScriptRoot -Parent
$appDir = Join-Path $root 'android-app'
$build = Join-Path $appDir '.build'
$genDir = Join-Path $build 'gen'
$classesDir = Join-Path $build 'classes'
$dexDir = Join-Path $build 'dex'
$assetsDir = Join-Path $build 'assets'
$webuiDst = Join-Path $assetsDir 'webui'
$resCompiled = Join-Path $build 'res.zip'
$signingDir = Join-Path $appDir '.local-signing'
$outputApk = Join-Path $appDir 'PocketAI.apk'

$sdkJar = Join-Path $Sdk "platforms\$Platform\android.jar"
$tools = Join-Path $Sdk "build-tools\$BuildToolsVersion"
$aapt2 = Join-Path $tools 'aapt2.exe'
$d8 = Join-Path $tools 'd8.bat'
$zipalign = Join-Path $tools 'zipalign.exe'
$apksigner = Join-Path $tools 'apksigner.bat'

$llamaBin = Join-Path $root 'runtime\llama-router'
$whisperBin = Join-Path $root 'whisper.cpp\build-android\bin\whisper-server-stripped'
$sherpaLib = Join-Path $root 'multimodel\jniLibs\arm64-v8a\libsherpa-onnx-jni.so'

foreach ($req in @($sdkJar, $aapt2, $d8, $zipalign, $apksigner, $llamaBin, $whisperBin, $sherpaLib)) {
    if (!(Test-Path -LiteralPath $req)) { throw "Required artifact missing: $req" }
}

if (Test-Path -LiteralPath $build) { Remove-Item -LiteralPath $build -Recurse -Force }
New-Item -ItemType Directory -Path $genDir, $classesDir, $dexDir, $webuiDst, $signingDir -Force | Out-Null

# 1. Stage WebUI assets (only clean production files)
$webFiles = @('index.html', 'theme.css', 'app.js', 'core.js', 'screen-tools.js', 'web-lookup.js', 'glass-art.webp')
foreach ($wf in $webFiles) {
    $srcPath = Join-Path $root "webui\$wf"
    if (!(Test-Path -LiteralPath $srcPath)) { throw "Missing webui file: $srcPath" }
    Copy-Item -LiteralPath $srcPath -Destination (Join-Path $webuiDst $wf) -Force
}

# 2. Compile & link Android resources + manifest + assets -> raw.apk + R.java
Write-Host "1/6 Compiling Android resources with aapt2..."
& $aapt2 compile --dir (Join-Path $appDir 'res') -o $resCompiled
Check 'aapt2 compile'

$rawApk = Join-Path $build 'raw.apk'
Write-Host "2/6 Linking resources, manifest, and WebUI assets..."
& $aapt2 link `
    -I $sdkJar `
    --manifest (Join-Path $appDir 'AndroidManifest.xml') `
    -A $assetsDir `
    --java $genDir `
    -o $rawApk `
    $resCompiled
Check 'aapt2 link'

# 3. Compile Java sources (Pocket AI + generated R.java + sherpa-onnx JNI wrappers)
$appJava = @(Get-ChildItem -LiteralPath (Join-Path $appDir 'src') -Recurse -Filter '*.java' | ForEach-Object { $_.FullName })
$genJava = @(Get-ChildItem -LiteralPath $genDir -Recurse -Filter '*.java' | ForEach-Object { $_.FullName })
$sherpaJava = @(Get-ChildItem -LiteralPath (Join-Path $root 'multimodel') -Filter '*.java' -File |
    Where-Object { $_.Name -ne 'TtsServer.java' } | ForEach-Object { $_.FullName })
$allJava = $appJava + $genJava + $sherpaJava

Write-Host "3/6 Compiling $($allJava.Count) Java sources (--release 11)..."
& javac --release 11 -encoding UTF-8 -cp $sdkJar -d $classesDir $allJava
Check 'javac'

$classesJar = Join-Path $build 'classes.jar'
& jar cf $classesJar -C $classesDir .
Check 'jar classes'

# 4. Dex with d8
Write-Host "4/6 Converting bytecode to DEX (min-api 31)..."
& $d8 --min-api 31 --lib $sdkJar --output $dexDir $classesJar
Check 'd8'

# 5. Package classes.dex + ARM64 native binaries/libs into APK
Write-Host "5/6 Packaging classes.dex and arm64-v8a native engines..."
$python = "C:\Users\HP\AppData\Local\Programs\Python\Python313\python.exe"
if (!(Test-Path -LiteralPath $python)) { $python = (Get-Command python -ErrorAction Stop).Source }
$packScript = @"
import zipfile, sys
raw_apk, dex_path, llama_bin, whisper_bin, sherpa_lib = sys.argv[1:6]
with zipfile.ZipFile(raw_apk, 'a') as z:
    z.write(dex_path, 'classes.dex', compress_type=zipfile.ZIP_DEFLATED)
    # Keep .so uncompressed for fast mmap/extraction and clean page alignment
    z.write(llama_bin, 'lib/arm64-v8a/libllama_router.so', compress_type=zipfile.ZIP_STORED)
    z.write(whisper_bin, 'lib/arm64-v8a/libwhisper_server.so', compress_type=zipfile.ZIP_STORED)
    z.write(sherpa_lib, 'lib/arm64-v8a/libsherpa-onnx-jni.so', compress_type=zipfile.ZIP_STORED)
"@
$packScript | & $python - $rawApk (Join-Path $dexDir 'classes.dex') $llamaBin $whisperBin $sherpaLib
Check 'APK native packaging'

# 6. Align and sign
Write-Host "6/6 Zipaligning and signing PocketAI.apk..."
$alignedApk = Join-Path $build 'aligned.apk'
& $zipalign -p -f 4 $rawApk $alignedApk
Check 'zipalign'

$keystore = Join-Path $signingDir 'pocketai-debug.p12'
if (!(Test-Path -LiteralPath $keystore)) {
    & keytool -genkeypair -alias pocketai-debug -keyalg RSA -keysize 2048 -validity 3650 `
        -storetype PKCS12 -keystore $keystore -storepass android -keypass android `
        -dname 'CN=Pocket AI Local Build, O=Ahmed Local LLM'
    Check 'keytool'
}

& $apksigner sign --ks $keystore --ks-pass pass:android --key-pass pass:android --out $outputApk $alignedApk
Check 'apksigner sign'

& $apksigner verify --verbose $outputApk
Check 'apksigner verify'

$fi = Get-Item -LiteralPath $outputApk
$hash = (Get-FileHash -LiteralPath $outputApk -Algorithm SHA256).Hash
Write-Host "`nBUILT: $outputApk ($([math]::Round($fi.Length / 1MB, 2)) MB) | SHA256: $hash"
