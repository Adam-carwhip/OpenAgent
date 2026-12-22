@echo off
title OpenAgent - Local API Setup
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-api.ps1"
pause
