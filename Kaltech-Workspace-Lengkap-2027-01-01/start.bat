@echo off
title Kaltech Workspace
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js tidak ditemukan di PATH.
  echo  Pasang Node.js versi 22.13 atau lebih baru dari https://nodejs.org
  echo.
  pause
  exit /b 1
)

echo.
echo  Menjalankan KALTECH Workspace...
echo  Browser akan terbuka otomatis di http://localhost:3210
echo  Tutup jendela ini untuk menghentikan server.
echo.

start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://localhost:3210"
node server.js
pause
