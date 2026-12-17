@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo ============================================================
echo   Check IN Love — Chay thu giao dien Mobile qua Wi-Fi LAN
echo ============================================================
echo.
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /R /C:"IPv4 Address"') do (
  set "LAN_IP=%%a"
  goto :found_ip
)
:found_ip
set "LAN_IP=%LAN_IP: =%"
echo   [1] Mo tren dien thoai (cung mang Wi-Fi):
echo       - App chinh:     http://%LAN_IP%:5173
echo       - Demo 11 Glass: http://%LAN_IP%:5173/preview/ui
echo.
echo   [2] Neu dien thoai khong vao duoc, cho phep cong 5173 qua Windows Firewall.
echo   [3] Nhan Ctrl + C de dung server.
echo ============================================================
echo.
cd /d "%~dp0apps\pwa"
npx vite --host 0.0.0.0 --port 5173
pause
