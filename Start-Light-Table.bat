@echo off
setlocal EnableExtensions
cd /d "%~dp0"
title Light Table

where node >nul 2>&1
if errorlevel 1 goto no_node

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 18 ? 0 : 1)"
if errorlevel 1 goto old_node

where npm >nul 2>&1
if errorlevel 1 goto no_npm

if not exist "node_modules\express\package.json" goto install
if not exist "node_modules\ffmpeg-static\package.json" goto install
goto build_check

:install
echo.
echo Installing Light Table. The first time can take a few minutes...
call npm install
if errorlevel 1 goto install_failed

:build_check
if exist "dist\index.html" goto serve
echo.
echo Building the studio...
call npm run build
if errorlevel 1 goto build_failed

:serve
echo.
echo Light Table is starting.
echo.
echo On this PC, open:   http://127.0.0.1:8787
echo.
echo On an iPad on the same Wi-Fi, open one of these:
for /f "usebackq tokens=2 delims=:" %%I in (`ipconfig ^| findstr /c:"IPv4"`) do (
  for /f "tokens=* delims= " %%J in ("%%I") do echo   http://%%J:8787
)
echo.
echo Leave this window open while you draw. Close it when you are finished.
echo.
start "Open Light Table" /min cmd /c "timeout /t 2 /nobreak >nul && start http://127.0.0.1:8787"
set PORT=8787
call npm start
echo.
echo Light Table stopped.
pause
exit /b 0

:no_node
echo Node.js is not installed.
echo Install the LTS version from https://nodejs.org
echo Then double-click Start-Light-Table.bat again.
pause
exit /b 1

:old_node
echo Light Table needs Node.js 18 or newer.
echo Install the LTS version from https://nodejs.org
echo Then double-click Start-Light-Table.bat again.
pause
exit /b 1

:no_npm
echo npm was not found. Reinstall Node.js from https://nodejs.org and include npm.
pause
exit /b 1

:install_failed
echo.
echo npm install failed. Check the internet connection, then double-click this file again.
pause
exit /b 1

:build_failed
echo.
echo The build failed. The messages above say why.
pause
exit /b 1
