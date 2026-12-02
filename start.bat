@echo off
rem Secret Drawer Forge - starts the local server (unless it's already running) and opens it in your browser.
cd /d "%~dp0"
netstat -ano | findstr /r /c:":5216 .*LISTENING" >nul
if errorlevel 1 (
  start "Secret Drawer Forge server" /min "C:\Program Files\nodejs\node.exe" serve.cjs 5216
  timeout /t 1 /nobreak >nul
)
set BRAVE=C:\Program Files\BraveSoftware\Brave-Browser\Application\brave.exe
if exist "%BRAVE%" (start "" "%BRAVE%" http://localhost:5216/) else (start "" http://localhost:5216/)
