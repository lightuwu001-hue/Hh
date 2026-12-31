@echo off
setlocal
pushd "%~dp0" || exit /b 1

echo Game Design Tokens Studio
echo   1. Open a browser preview
echo   2. Build the Windows portable EXE
echo   Q. Quit
choice /c 12Q /n /m "Select an option [1/2/Q]: "
if errorlevel 255 goto failed
if errorlevel 3 goto done
if not errorlevel 1 goto done
set "mode=%errorlevel%"

where node.exe >nul 2>&1
if errorlevel 1 goto missing_node
where npm.cmd >nul 2>&1
if errorlevel 1 goto missing_node

if not exist "node_modules\.bin\vite.cmd" goto install
if "%mode%"=="1" goto preview
if not exist "node_modules\.bin\tsc.cmd" goto install
if not exist "node_modules\electron-builder\package.json" goto install
if exist "node_modules\electron\dist\electron.exe" goto build

:install
echo Installing project dependencies...
call npm ci
if errorlevel 1 goto failed
if "%mode%"=="1" goto preview
goto build

:preview
echo Starting the browser preview. Press Ctrl+C to stop it.
call npm --workspace studio run dev -- --open
if errorlevel 1 goto failed
goto done

:build
echo Building the Windows portable EXE...
call npm run build:exe
if errorlevel 1 goto failed
echo.
echo Open "%CD%\release\GameDesignTokensStudio-Portable.exe" to check the new build.
pause
goto done

:missing_node
echo Node.js 20 or newer with npm is required. Install it and run this file again.
pause
popd
exit /b 1

:failed
echo.
echo The command failed. See the output above for details.
pause
popd
exit /b 1

:done
popd
exit /b 0
