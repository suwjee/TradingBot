@echo off
setlocal EnableExtensions DisableDelayedExpansion
set "START_SCRIPT=%~dp0start.ps1"
if not exist "%START_SCRIPT%" (
  echo [ERROR] Missing scripts\start.ps1
  if not defined TRADINGBOT_LAUNCH_NO_PAUSE pause
  exit /b 2
)

rem Parse the entire block before launch so an update can replace this file.
set "ERRORLEVEL="
set "LAUNCH_RC="
set "TRADINGBOT_LAUNCH_STATUS_FILE=%TEMP%\TradingBot-launch-%RANDOM%-%RANDOM%-%RANDOM%.flag"
(
  "%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%START_SCRIPT%" %*
  call set "LAUNCH_RC=%%errorlevel%%"
  setlocal EnableDelayedExpansion
  if not "!LAUNCH_RC!"=="0" (
    echo [ERROR] TradingBot launcher exited with code !LAUNCH_RC!.
    if not exist "!TRADINGBOT_LAUNCH_STATUS_FILE!" if not defined TRADINGBOT_LAUNCH_NO_PAUSE pause
  )
  if exist "!TRADINGBOT_LAUNCH_STATUS_FILE!" del /q "!TRADINGBOT_LAUNCH_STATUS_FILE!" >nul 2>&1
  exit /b !LAUNCH_RC!
)
