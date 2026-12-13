@echo off
setlocal
set "ROOT=%~dp0"
powershell -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%ROOT%tools\phone.ps1" -Action Start %*
exit /b %ERRORLEVEL%
