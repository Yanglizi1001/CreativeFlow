@echo off
setlocal
chcp 65001 >nul
pushd "%~dp0..\.."
set "ELECTRON_RUN_AS_NODE=1"
set "CF=..\..\07_版本安装\creative-flow-desktop\创作流.exe"
"%CF%" scripts\daily-offline\build.cjs
if errorlevel 1 exit /b 1
"%CF%" --test tests/*.test.mjs
if errorlevel 1 exit /b 1
popd
echo PASS
