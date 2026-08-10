@echo off
title Nexora CRM Backend
cd /d "%~dp0backend"
echo Starting Nexora CRM backend on http://localhost:5000
echo Keep this window open while using the CRM.
echo.
npm.cmd start
echo.
echo Backend stopped. Review the error above.
pause
