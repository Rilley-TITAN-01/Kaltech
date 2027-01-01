@echo off
title Kaltech - Layar Kedua
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Node.js tidak ditemukan di PATH.
  echo.
  pause
  exit /b 1
)

node tools\layar2.js
if errorlevel 1 pause
