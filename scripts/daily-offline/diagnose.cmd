@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="
set "CREATIVEFLOW_TEST_PROFILE="
set "ELECTRON_ENABLE_LOGGING=1"
set "ELECTRON_LOG_FILE=%CD%\electron-start.log"
start "" /wait /min "%CD%\创作流.exe" --daily-self-test
set "RC=%errorlevel%"
echo %DATE% %TIME% ExitCode=%RC%>>startup-result.txt
if "%RC%"=="0" (echo PASS) else (echo Startup test failed. See startup-result.txt and smoke.txt if present.)
pause
