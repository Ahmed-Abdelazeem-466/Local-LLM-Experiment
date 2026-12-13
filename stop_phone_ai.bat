@echo off
echo Stopping all Offline AI & Neural TTS services on vivo V70 FE...
adb -s 10JG3Q00CL00069 shell "pkill -x llama-server 2>/dev/null; pkill -f '[T]tsServer' 2>/dev/null; echo All stopped."
pause
