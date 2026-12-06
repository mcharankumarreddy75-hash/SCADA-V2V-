# V2V SCADA (Node-RED)

Monitoring and visualisation for the **V2V Communication System for Indian Roads**: live overview,
map, vehicle data, V2V link quality, safety alarms with SQLite history, commands to vehicles, and an
About & Features page with the honest status of each feature. It polls the real OBU #2 gateway over
Modbus RTU every 250 ms. **Live hardware only:** the SCADA no longer has a simulator mode.
"Refused to connect" in the browser means the SCADA (Node-RED) is not running.

## Files
- `start_scada.bat` / `start_scada.sh`: start Node-RED. Live gateway only: `start_scada.bat COMx`.
- `node-red/settings.js`: userDir, env-driven config, `modbus-serial` exposed to function nodes.
- `node-red/lib/v2v_modbus.js`: shared Modbus client (one connection, bus lock for poll and commands).
- `node-red/lib/v2v_owners.js`: owner accounts, login sessions, login gate (`httpNodeAuth` + dashboard `ioMiddleware`), operator console (localhost only) and the in-app Family SOS messages. Test: `node tests/host/test_owners.js`.
- `node-red/public/`: the start page (`index.html`, `landing.css`, `landing.js`) served at http://localhost:1880/. The Node-RED editor is at `/admin`.
- `node-red/build_flows.js`: generator for `node-red/flows.json`. Edit this, then run `node build_flows.js`.
- `node-red/ui/`: the dashboard front end. `theme.css` = design system (dark/light tokens, cards, badges, tables, map markers); `shared.js` = code shared by every page (data intake, formatting, SVG charts, Leaflet map); `shell.vue` = sidebar + header; one `.vue` per page. Dashboard 2.0 templates do not support Vue mixins, so the generator merges `shared.js` into each page that declares `mixins: [V2V_SHARED]`, and replaces `V2V_CONFIG` with constants read from `firmware/v2v_obu/config.h`.
- `node-red/flows.json`: generated flow (tab "V2V SCADA").
- `historian/schema.sql`: SQLite schema (also created automatically at start). Database: `historian/v2v.db`.

## Owner login and Family SOS
See the main README, section 8.3 "Owner accounts, operator console and Family SOS".

## Start the SCADA on the real gateway
OBU #2 (gateway firmware) connected over USB. Find its COM port, check it, then start:
```
tools\.venv\Scripts\python.exe tools\serial_log.py --list
tools\.venv\Scripts\python.exe tools\modbus_probe.py --serial COM5 --count 10
scada\start_scada.bat COM5
```
Git Bash: `scada/start_scada.sh COM5`. Without a port the launcher stops and lists the serial ports.
Settings: RTU, 115200 8N1, slave ID 1, 500 ms timeout, holding registers 0-109 (poll) and 100-103 (commands).
The header shows a green **LIVE** badge with the port.

## SIM badge
The header shows an orange **SIM** badge only if the gateway board was flashed with firmware `SIM_MODE`
(STATUS bit 3: simulated GPS). Re-flash without `--sim` for live data. `tools/gateway_sim.py` is kept in the
repository for the register-map unit test only; the SCADA cannot connect to it.
## Pages and endpoints (port 1880 by default; set `PORT` to change)
| URL | Content |
|---|---|
| http://localhost:1880/dashboard/overview | **Overview:** KPI cards (vehicles, V2V link, active alerts), live map with V2V link and distance, vehicle details, recent events, road safety status (SAFE / WARNING / CRITICAL / UNKNOWN), communication statistics, system status, quick actions |
| http://localhost:1880/dashboard/map | Live Map: satellite / street / dark layers, rotating car markers, dashed V2V link with distance, hazards, SOS, legend, fit/follow, selected-vehicle panel |
| http://localhost:1880/dashboard/vehicles | Vehicles: one panel per vehicle (GPS, IMU, battery, radio) with live speed and acceleration charts |
| http://localhost:1880/dashboard/driver | Driver View: one-word warning, speed, distance (demo of an in-car display) |
| http://localhost:1880/dashboard/alarms | Alarms & Events: active alarms with acknowledge, severity filter, event log |
| http://localhost:1880/dashboard/communication | Communication: TX/RX, PDR, loss, latency, RSSI, SNR, CRC errors, live charts, ping, radio settings |
| http://localhost:1880/dashboard/history | History & Reports: SQLite reports for 1 h / 6 h / 24 h / 7 days / all, trends, alarm records, CSV export |
| http://localhost:1880/dashboard/controls | System Controls: target, hazard alert, clear SOS (with confirmation), buzzer test, ping, speed advisory, command log + ACK count |
| http://localhost:1880/dashboard/settings | Settings: theme, compact sidebar, pop-ups, default map layer, driver vehicle; connection details; safety thresholds from config.h |
| http://localhost:1880/dashboard/about | About: objectives, actual hardware, workflow, honest feature status |
| http://localhost:1880/worldmap | Stand-alone map |
| http://localhost:1880/v2v/status | JSON: source, gateway status, latest decoded frame, active alarms |
| http://localhost:1880/v2v/command?code=4&param=0&target=1 | Send a command (code 1-5, param 0-65535, target 0-65535; target 0 = all) |
| http://localhost:1880/v2v/export.csv?table=telemetry | CSV download (also `table=alarms`) |
| http://localhost:1880/ | Node-RED editor |

Commands are written with FC16 to address 100 (4 registers: code, param, target, trigger=1).

## Modbus library note
The spec (S12.1) asks for `node-red-contrib-modbus`. It could not be installed (its dependency is
only available as a third-party tarball, which npm blocked). The poller and command writer use the
`modbus-serial` npm library in function nodes instead, through `lib/v2v_modbus.js`. Same behaviour:
FC3 address 0 quantity 110 every 250 ms, FC16 to address 100 quantity 4, TCP 127.0.0.1:5020 for SIM,
serial 115200 8N1 for GATEWAY, 500 ms timeout.

## Alarms and historian
- Alarm rules: spec S12.6. Rising edge creates a row in `alarms` and a notification; falling edge sets
  `cleared_ts`. CRITICAL alarms stay in the active list until acknowledged. Acknowledge sets `acked` and `ack_ts`.
- Telemetry: one row per vehicle per second in `telemetry`.
- Gateway offline: raised when Modbus has failed for more than 2 s (vehicle_id 0).

## Rebuilding the flow
```
node scada/node-red/build_flows.js
```
Then restart Node-RED. Do not hand-edit `flows.json`; the generator overwrites it.
