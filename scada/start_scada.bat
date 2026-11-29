@echo off
rem Start the V2V SCADA (Node-RED). Default data source = the REAL gateway (OBU #2 over USB).
rem   scada\start_scada.bat COM5          real gateway on COM5
rem   scada\start_scada.bat               real gateway on %V2V_PORT% (must be set)
rem   scada\start_scada.bat --sim         PC gateway simulator (started here in its own window)
setlocal
set "HERE=%~dp0"
set "ROOT=%~dp0.."
set V2V_SOURCE=GATEWAY
set "ARG_PORT="
:args
if "%~1"=="" goto argsdone
if /I "%~1"=="--sim" (set V2V_SOURCE=SIM) else (set "ARG_PORT=%~1")
shift
goto args
:argsdone
if not "%ARG_PORT%"=="" set "V2V_PORT=%ARG_PORT%"
if "%PORT%"=="" set PORT=1880

if not exist "%HERE%node-red\node_modules\node-red\red.js" (
    echo Node-RED is not installed. Run:  cd scada\node-red  and  npm install
    exit /b 1
)

if /I "%V2V_SOURCE%"=="SIM" goto sim
if "%V2V_PORT%"=="" (
    echo No gateway serial port given. Usage:  scada\start_scada.bat COMx     ^(or --sim for the simulator^)
    echo Serial ports on this PC:
    "%ROOT%\tools\.venv\Scripts\python.exe" "%ROOT%\tools\serial_log.py" --list
    exit /b 1
)
echo V2V SCADA: source=GATEWAY ^(LIVE hardware^) port=%V2V_PORT%
goto run

:sim
if "%SIM_SPEEDUP%"=="" set SIM_SPEEDUP=1
echo V2V SCADA: source=SIM ^(PC gateway simulator on 127.0.0.1:5020^)
echo Starting the gateway simulator in a new window...
start "V2V gateway simulator" "%ROOT%\tools\.venv\Scripts\python.exe" "%ROOT%\tools\gateway_sim.py" --speedup %SIM_SPEEDUP%

:run
cd /d "%HERE%node-red" || exit /b 1
echo   Dashboard:   http://localhost:%PORT%/dashboard
echo   Status JSON: http://localhost:%PORT%/v2v/status
echo   Editor:      http://localhost:%PORT%/
node node_modules\node-red\red.js --userDir . --settings settings.js
