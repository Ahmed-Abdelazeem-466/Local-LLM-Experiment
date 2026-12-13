@echo off
echo Starting 3-Specialist Offline English AI + Piper Neural Voice on vivo V70 FE...
adb -s 10JG3Q00CL00069 shell "sh /data/local/tmp/v70ai/start.sh"
timeout /t 5 >nul
adb -s 10JG3Q00CL00069 shell "am start -a android.intent.action.VIEW -d http://127.0.0.1:8080"
echo All 3 services running! Open http://127.0.0.1:8080 on your phone.
pause
