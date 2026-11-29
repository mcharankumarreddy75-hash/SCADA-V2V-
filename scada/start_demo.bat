@echo off
rem One-click SIMULATOR demo: starts the gateway simulator, the SCADA, and opens the dashboard.
rem For the real hardware use:  scada\start_scada.bat COMx
rem Optional: set SIM_SPEEDUP=2 (or more) before running to play the scenario faster.
setlocal
if "%PORT%"=="" set PORT=1880
echo The dashboard opens in your browser in about 10 seconds: http://localhost:%PORT%/dashboard
start "" /b cmd /c "timeout /t 10 /nobreak >nul & start "" http://localhost:%PORT%/dashboard"
echo Keep this window open while you use the dashboard. Close it (or Ctrl+C) to stop the SCADA.
call "%~dp0start_scada.bat" --sim
