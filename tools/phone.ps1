[CmdletBinding()]
param([ValidateSet('Deploy','Start','Stop','Status')][string]$Action='Status',[string]$AdbPath='C:\Users\HP\platform-tools\adb.exe',[int]$AdbPort=5038,[string]$Serial,[int]$DeadlineSeconds=120)
$ErrorActionPreference='Stop'
$Root=(Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Remote='/data/local/tmp/v70ai'
function Adb([string[]]$Arguments){
  $args2=@('-P',[string]$AdbPort)+$Arguments
  $quoted=$args2|ForEach-Object{'"'+($_ -replace '"','\"')+'"'}
  $info=New-Object Diagnostics.ProcessStartInfo
  $info.FileName=$AdbPath;$info.Arguments=$quoted -join ' ';$info.UseShellExecute=$false;$info.CreateNoWindow=$true;$info.RedirectStandardOutput=$true;$info.RedirectStandardError=$true
  $p=New-Object Diagnostics.Process;$p.StartInfo=$info
  try{[void]$p.Start();$stdout=$p.StandardOutput.ReadToEndAsync();$stderr=$p.StandardError.ReadToEndAsync();if(!$p.WaitForExit(120000)){$p.Kill();throw 'ADB command timeout'};$text=$stdout.Result;$err=$stderr.Result;if($p.ExitCode -ne 0){throw "ADB failed $($p.ExitCode): $err $text"};return [string]$text}finally{$p.Dispose()}
}
$devices=@((Adb @('devices')) -split '\r?\n'|ForEach-Object{if($_ -match '^(\S+)\s+device\s*$'){$Matches[1]}})
if($Serial){if($devices -notcontains $Serial){throw 'Selected device is not online'}}elseif($devices.Count -eq 1){$Serial=$devices[0]}else{throw "Expected exactly one online phone; found $($devices.Count)"}
function Device([string[]]$Arguments){Adb (@('-s',$Serial)+$Arguments)}
function Sources {
 $items=@(@{Local='start_on_phone.sh';Target='start.sh'},@{Local='webui/index.html';Target='webui/index.html'},@{Local='webui/theme.css';Target='webui/theme.css'},@{Local='webui/glass-art.webp';Target='webui/glass-art.webp'},@{Local='webui/core.js';Target='webui/core.js'},@{Local='webui/app.js';Target='webui/app.js'},@{Local='multimodel/tts_server.jar';Target='tts/tts_server.jar'})
 $items+=@{Local='screen-companion/LocalScreenTutor.apk';Target='webui/LocalScreenTutor.apk'};$items+=@{Local='runtime/llama-router';Target='llama-router'};$items+=@{Local='search-bridge/lookup.jar';Target='lookup.jar'}
 foreach($file in @('text-models.ini','vision-models.ini','webui/screen-tools.js','webui/web-lookup.js')){$items+=@{Local=$file;Target=$file}}
 if(Test-Path "$Root\whisper.cpp\build-android\bin\whisper-server-stripped"){
   if(!(Test-Path "$Root\asr\ggml-tiny.en.bin")){throw 'ASR binary exists but model is missing'}
   $items+=@{Local='whisper.cpp/build-android/bin/whisper-server-stripped';Target='whisper-server'}
   $items+=@{Local='asr/ggml-tiny.en.bin';Target='asr/ggml-tiny.en.bin'}
 }
 return $items
}
function Wait-Health {
 $ports=@(8080,8081,8082,8086)
 if((Device @('shell',"if [ -x $Remote/whisper-server ]; then echo yes; fi")).Trim() -eq 'yes'){$ports+=8083}
 $forwards=@{};$clock=[Diagnostics.Stopwatch]::StartNew()
 try{
  foreach($port in $ports){$n=(Device @('forward','tcp:0',"tcp:$port")).Trim();if($n -notmatch '^\d+$'){throw 'Invalid ADB forward response'};$forwards[$port]=[int]$n}
  do{$missing=@();foreach($port in $ports){try{$r=Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 -Uri "http://127.0.0.1:$($forwards[$port])/health";if([int]$r.StatusCode -ne 200){$missing+=$port}}catch{$missing+=$port}};if(!$missing.Count){Write-Output "All requested services healthy: $($ports -join ', ')";return};Start-Sleep -Milliseconds 400}while($clock.Elapsed.TotalSeconds -lt $DeadlineSeconds)
  throw "Startup health deadline exceeded; unavailable ports: $($missing -join ', ')"
 }finally{foreach($p in $forwards.Values){try{Device @('forward','--remove',"tcp:$p")|Out-Null}catch{Write-Warning 'Forward cleanup failed'}}}
}
Write-Output "Action=$Action adb-port=$AdbPort"
switch($Action){
 'Deploy'{
  $items=Sources;$rows=@();foreach($i in $items){$p=Join-Path $Root $i.Local;if(!(Test-Path -LiteralPath $p)){throw "Missing deployment source: $p"};$i.Hash=(Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant();$rows+="$($i.Target) $($i.Hash)"}
  $bytes=[Text.Encoding]::UTF8.GetBytes(($rows -join "`n"));$id=([BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($bytes))-replace '-','').ToLowerInvariant().Substring(0,16)
  $stage="$Remote/.staging/$id";$backup="$Remote/.backups/$id"
  Device @('shell',"mkdir -p $stage $backup")|Out-Null
  try{
   foreach($i in $items){$target="$stage/$($i.Target)";$parent=$target -replace '/[^/]+$','';Device @('shell',"mkdir -p $parent")|Out-Null;Device @('push',(Join-Path $Root $i.Local),$target)|Out-Null;$hash=(Device @('shell',"sha256sum $target")).Split(' ')[0].Trim();if($hash -ne $i.Hash){throw "Phone SHA256 mismatch: $($i.Target)"}}
   foreach($i in $items){$live="$Remote/$($i.Target)";$saved="$backup/$($i.Target)";$parent=$saved -replace '/[^/]+$','';$liveParent=$live -replace '/[^/]+$','';Device @('shell',"set -e; mkdir -p $parent $liveParent; if [ -f $live ] && [ ! -f $saved ]; then cp -p $live $saved; fi; mv $stage/$($i.Target) $live")|Out-Null}
   Device @('shell',"chmod 755 $Remote/start.sh $Remote/llama-router; if [ -f $Remote/whisper-server ]; then chmod 755 $Remote/whisper-server; fi; echo $id > $Remote/build-id.txt")|Out-Null
   $record=@{BuildId=$id;BackupOnPhone=$backup;Files=$items;DeployedAt=(Get-Date).ToString('o')};$record|ConvertTo-Json -Depth 5|Set-Content "$Root\review\deployment.json" -Encoding UTF8
   Write-Output "Deployed build $id (not started). Rollback files: $backup"
  }finally{Device @('shell',"rm -rf $stage")|Out-Null}
 }
 'Start'{Device @('shell',"sh $Remote/start.sh start");Wait-Health;Device @('shell',"cat $Remote/build-id.txt")}
 'Stop'{Device @('shell',"sh $Remote/start.sh stop")}
 'Status'{Device @('shell',"sh $Remote/start.sh status");Wait-Health}
}
