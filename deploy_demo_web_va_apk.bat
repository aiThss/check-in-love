@echo off
chcp 65001 >nul
setlocal
set CLOUDFLARE_ACCOUNT_ID=8ccdd0f39d9060b1de9fdb6132acbcb7

echo [1/3] Build PWA...
cd /d "%~dp0apps\pwa"
call npm run build
if errorlevel 1 exit /b 1

echo [2/3] Deploy len https://demo.couple.io.vn (check-in-love-demo)...
cd /d "%~dp0"
call npx wrangler pages deploy apps/pwa/dist --project-name check-in-love-demo --branch main --commit-dirty=true
if errorlevel 1 exit /b 1

echo [3/3] Build APK doc lap Check IN Demo (com.example.lovecheck.demo)...
cd /d "%~dp0apps\android-demo"
call .\gradlew.bat assembleRelease
if errorlevel 1 exit /b 1

copy /Y "%~dp0apps\android-demo\app\build\outputs\apk\release\app-release.apk" "%~dp0check-in-love-demo.apk" >nul
echo.
echo === HOAN TAT ===
echo Web Demo : https://demo.couple.io.vn
echo File APK : %~dp0check-in-love-demo.apk
echo Package  : com.example.lovecheck.demo (cai song song voi Check IN Love that)
pause
