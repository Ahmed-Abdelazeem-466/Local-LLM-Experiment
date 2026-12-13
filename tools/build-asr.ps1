param([switch]$FetchOnly,[string]$Sdk,[string]$Node='D:\Program Files\nodejs\node.exe')
$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$src=Join-Path $root 'whisper.cpp'
$revision='c331e9ca30b539cb5104150cabd654b6d6cd011c'
if($FetchOnly) {
  if(!(Test-Path "$src\.git")) { git init $src; if($LASTEXITCODE){throw 'init failed'}; git -C $src remote add origin https://github.com/ggml-org/whisper.cpp.git }
  git -C $src fetch --depth 1 origin $revision
  if($LASTEXITCODE){throw 'Pinned source fetch failed'}
  git -C $src checkout --detach $revision
  if($LASTEXITCODE){throw 'Pinned source checkout failed'}
  New-Item -ItemType Directory -Path "$root\asr","$root\review" -Force|Out-Null
  if(!(Test-Path $Node)){$Node=(Get-Command node -ErrorAction Stop).Source}
  & $Node "$PSScriptRoot\fetch-asr.mjs"
  if($LASTEXITCODE){throw 'ASR asset verification failed'}
  $revision|Set-Content "$root\review\whisper-source-commit.txt" -Encoding ASCII
  Write-Output 'Pinned source and verified ASR asset fetched; no build or deployment performed.'
  exit 0
}
if(!$Sdk){foreach($candidate in @($env:ANDROID_SDK_ROOT,$env:ANDROID_HOME,"$env:LOCALAPPDATA\Android\Sdk","C:\Users\HP\AppData\Local\Android\Sdk")){if($candidate -and (Test-Path "$candidate\ndk\27.0.12077973")){$Sdk=$candidate;break}}}
if(!$Sdk){throw 'Provide -Sdk with the existing Android SDK path; no automatic installation occurs.'}
if(!(Test-Path "$src\CMakeLists.txt")){throw 'First run with -FetchOnly'}
$actual=git -C $src rev-parse HEAD
if($LASTEXITCODE -or $actual -ne $revision){throw 'Unexpected source revision; refusing build'}
$cmake=Join-Path $Sdk 'cmake\3.22.1\bin\cmake.exe'
$ninja=Join-Path $Sdk 'cmake\3.22.1\bin\ninja.exe'
$ndk=Join-Path $Sdk 'ndk\27.0.12077973'
$build=Join-Path $src 'build-android'
& $cmake -S $src -B $build -G Ninja "-DCMAKE_MAKE_PROGRAM=$ninja" "-DCMAKE_TOOLCHAIN_FILE=$ndk\build\cmake\android.toolchain.cmake" -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-28 -DANDROID_STL=c++_static -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_OPENMP=OFF -DGGML_CPU_KLEIDIAI=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_SERVER=ON -DWHISPER_CURL=OFF '-DCMAKE_C_FLAGS=-march=armv8.2-a+dotprod+fp16' '-DCMAKE_CXX_FLAGS=-march=armv8.2-a+dotprod+fp16'
if($LASTEXITCODE){throw 'ASR configure failed'}
& $cmake --build $build --target whisper-server whisper-cli -j 4
if($LASTEXITCODE){throw 'ASR build failed'}
$strip=Join-Path $ndk 'toolchains\llvm\prebuilt\windows-x86_64\bin\llvm-strip.exe'
Copy-Item "$build\bin\whisper-server" "$build\bin\whisper-server-stripped" -Force
& $strip "$build\bin\whisper-server-stripped"
if($LASTEXITCODE){throw 'ASR strip failed'}
Write-Output 'Pinned ASR build ready. No phone deployment performed.'
