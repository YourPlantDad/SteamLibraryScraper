@echo off
setlocal
cd /d "%~dp0"

:: The Node.js version offered for download when none (or a too old one) is installed.
:: The minimum the tool accepts is checked further down and must match "engines" in app\package.json.
set "NODE_DOWNLOAD_VERSION=24.22.3"

echo ==========================================
echo      Steam Library Scraper Installer
echo ==========================================
echo.

if not exist "app\package.json" goto :missing_app

:: 1. Node.js
where node >nul 2>&1
if errorlevel 1 goto :node_missing

node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=18)?0:1)"
if errorlevel 1 goto :node_too_old
echo [OK] Node.js is installed.

:: 2. The tool and its browser
echo.
echo [STEP 1/3] Installing the tool...
pushd app
call npm ci --omit=dev --no-audit --no-fund
if errorlevel 1 goto :npm_failed

echo.
echo [STEP 2/3] Installing the browser (Chromium)...
call npx playwright install chromium
if errorlevel 1 goto :browser_failed
popd

:: 3. The launcher. It is created here, not shipped, so that a fresh download shows one thing to click.
echo.
echo [STEP 3/3] Creating 'run_scraper.bat'...
> run_scraper.bat echo @echo off
>> run_scraper.bat echo cd /d "%%~dp0app"
>> run_scraper.bat echo node src/main.ts
>> run_scraper.bat echo pause

echo.
echo ==========================================
echo        INSTALLATION COMPLETE!
echo ==========================================
echo.
echo Double-click 'run_scraper.bat' to start the tool.
echo It asks for your Steam ID the first time.
echo.
pause
exit /b 0

:missing_app
echo [ERROR] Could not find the 'app' folder next to this file.
echo Please make sure you downloaded and unzipped all files.
pause
exit /b 1

:node_missing
echo [!] Node.js is not installed. The tool needs it to run.
goto :node_download

:node_too_old
echo [!] Your Node.js is too old. The tool needs version 22.18 or newer.
echo Press a key to download and install a current version, or close this window to cancel.
pause >nul
goto :node_download

:node_download
echo.
echo Downloading the Node.js installer...
powershell -NoProfile -Command "try { Invoke-WebRequest -UseBasicParsing -Uri 'https://nodejs.org/dist/v%NODE_DOWNLOAD_VERSION%/node-v%NODE_DOWNLOAD_VERSION%-x64.msi' -OutFile 'node_installer.msi' } catch { exit 1 }"
if not exist node_installer.msi goto :node_download_failed
echo Launching the Node.js installer. Please follow its steps.
start /wait node_installer.msi
del node_installer.msi
echo.
echo [IMPORTANT] Close this window and double-click 'setup.bat' again.
echo If it still reports a problem with Node.js, restart your computer first.
pause
exit /b 1

:node_download_failed
echo [ERROR] Could not download Node.js. Please install the LTS version from https://nodejs.org/
echo and then double-click 'setup.bat' again.
pause
exit /b 1

:npm_failed
popd
echo.
echo [ERROR] Could not install the tool. Check your internet connection and try again.
pause
exit /b 1

:browser_failed
popd
echo.
echo [ERROR] Could not install the browser. Check your internet connection and try again.
pause
exit /b 1
