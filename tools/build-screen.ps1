[CmdletBinding()]param([string]$Sdk="$env:LOCALAPPDATA\Android\Sdk")
$ErrorActionPreference='Stop';$root=Split-Path $PSScriptRoot -Parent;$src=Join-Path $root 'screen-companion';$b=Join-Path $src '.build';$sdkJar=Join-Path $Sdk 'platforms\android-35\android.jar';$tools=Join-Path $Sdk 'build-tools\35.0.0';$output=Join-Path $src 'LocalScreenTutor.apk'
function Check($stage){if($LASTEXITCODE -ne 0){throw "$stage failed ($LASTEXITCODE)"}}
New-Item -ItemType Directory -Path "$b\classes","$b\dex","$src\.local-signing" -Force | Out-Null
& javac --release 11 -cp $sdkJar -d "$b\classes" "$src\Main.java" "$src\Capture.java";Check 'javac'
& jar cf "$b\classes.jar" -C "$b\classes" .;Check 'class archive'
& "$tools\d8.bat" --min-api 31 --lib $sdkJar --output "$b\dex" "$b\classes.jar";Check 'D8'
& "$tools\aapt2.exe" link -I $sdkJar --manifest "$src\AndroidManifest.xml" -o "$b\raw.apk";Check 'Android resources'
& jar uf "$b\raw.apk" -C "$b\dex" classes.dex;Check 'dex packaging'
& "$tools\zipalign.exe" -f 4 "$b\raw.apk" "$b\aligned.apk";Check 'alignment'
$keystore="$src\.local-signing\screen-debug.p12";if(!(Test-Path $keystore)){& keytool -genkeypair -alias local-screen-debug -keyalg RSA -keysize 2048 -validity 3650 -storetype PKCS12 -keystore $keystore -storepass android -keypass android -dname 'CN=Local Screen Tutor Debug';Check 'local debug signing key'}
& "$tools\apksigner.bat" sign --ks $keystore --ks-pass pass:android --key-pass pass:android --out $output "$b\aligned.apk";Check 'APK signing'; & "$tools\apksigner.bat" verify --verbose $output;Check 'signature verification';Get-FileHash $output
