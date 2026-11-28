@echo off
title SE Caption Generator - Installer
echo ========================================================
echo         SE Caption Generator - Installer
echo ========================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"

pause
