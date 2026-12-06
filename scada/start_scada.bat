@echo off
rem Start the V2V SCADA (Node-RED) on LIVE hardware: the OBU #2 gateway over USB (Modbus RTU).
rem   scada\start_scada.bat COM5          gateway on COM5
rem   scada\start_scada.bat               gateway on %V2V_PORT% (must be set)
setlocal
set "HERE=%~dp0"
set "ROOT=%~dp0.."
if not "%~1"=="" set "V2V_PORT=%~1"
if "%PORT%"=="" set PORT=1880

if not exist "%HERE%node-red\node_modules\node-red\red.js" (
    echo Node-RED is not installed. Run:  cd scada\node-red  and  npm install
    exit /b 1
)

if "%V2V_PORT%"=="" (
    echo No gateway serial port given. Usage:  scada\start_scada.bat COMx
    echo Serial ports on this PC:
    "%ROOT%\tools\.venv\Scripts\python.exe" "%ROOT%\tools\serial_log.py" --list
    exit /b 1
)
echo V2V SCADA: LIVE hardware, gateway port=%V2V_PORT%

cd /d "%HERE%node-red" || exit /b 1
echo   Start page:  http://localhost:%PORT%/        (owner login / register, Family SOS inbox, operator console)
echo   Dashboard:   http://localhost:%PORT%/dashboard  (after login)
echo   Editor:      http://localhost:%PORT%/admin
node node_modules\node-red\red.js --userDir . --settings settings.js
