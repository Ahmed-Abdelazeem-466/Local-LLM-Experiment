param([string]$Sdk='C:\Users\HP\AppData\Local\Android\Sdk')
$ErrorActionPreference='Stop';$root=Split-Path $PSScriptRoot -Parent;$ndk="$Sdk\ndk\27.0.12077973";$cmake="$Sdk\cmake\3.22.1\bin\cmake.exe";$ninja="$Sdk\cmake\3.22.1\bin\ninja.exe"
# Separate build directory. The existing phone binary and CPU build are never replaced.
& $cmake -S "$root\llama.cpp" -B "$root\llama.cpp\build-android-vulkan" -G Ninja "-DCMAKE_MAKE_PROGRAM=$ninja" "-DCMAKE_TOOLCHAIN_FILE=$ndk\build\cmake\android.toolchain.cmake" -DANDROID_ABI=arm64-v8a -DANDROID_PLATFORM=android-28 -DANDROID_STL=c++_static -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_VULKAN=ON -DGGML_OPENMP=OFF -DGGML_CPU_KLEIDIAI=OFF -DLLAMA_BUILD_TESTS=OFF -DLLAMA_CURL=OFF "-DVulkan_GLSLC_EXECUTABLE=$ndk\shader-tools\windows-x86_64\glslc.exe" "-DVulkan_INCLUDE_DIR=$ndk\toolchains\llvm\prebuilt\windows-x86_64\sysroot\usr\include" "-DVulkan_LIBRARY=$ndk\toolchains\llvm\prebuilt\windows-x86_64\sysroot\usr\lib\aarch64-linux-android\28\libvulkan.so"
if($LASTEXITCODE){throw 'Vulkan configure failed. Keep CPU baseline; no driver/toolchain installation attempted.'}
& $cmake --build "$root\llama.cpp\build-android-vulkan" --target llama-server -j 4
if($LASTEXITCODE){throw 'Vulkan build failed; working CPU baseline unchanged'}
Write-Output 'Candidate built but NOT deployed. For encoder-only comparison use -ngl 0 --mmproj-offload; CPU comparator uses --no-mmproj-offload. Keep all other parameters fixed and measure distinct fresh images.'
