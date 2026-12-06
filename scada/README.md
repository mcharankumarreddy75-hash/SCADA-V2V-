# V2V SCADA (Node-RED)

Monitoring and visualisation for the **V2V Communication System for Indian Roads**: live overview,
map, vehicle data, V2V link quality, safety alarms with SQLite history, commands to vehicles, and an
About & Features page with the honest status of each feature. It polls the real OBU #2 gateway over
Modbus RTU every 250 ms. The data source is the real gateway. A **browser simulation** (Live Twin page, or the SIM
badge in the header) can replace it for a demo without hardware; see "Browser simulation" below.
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

## Browser simulation
Live Twin page, **Simulation window** (or **Data source: Simulation**). It runs in the browser (`simEngine` in
`ui/shared.js`), so it needs no gateway and no COM port. The choice is kept **per window** (`sessionStorage`
`v2v-sim`, `v2v-sim-scn`): every page of the simulation window shows the simulated vehicles and the header shows
**SIM · browser** (click it to go back to live data), while any other window keeps showing live gateway data.
- **Separate windows:** the Live Twin buttons **Live window** and **Simulation window** open
  `/dashboard/twin?sim=0` and `/dashboard/twin?sim=1` in their own windows, so live data and the simulation can run
  side by side (for example live on the projector, simulation on the laptop). All tabs work in both windows.
- **On the road:** the simulated vehicles drive a closed 6.0 km loop of real roads near the placeholder
  coordinates (Main Road, Hyderabad-Janagam Highway, Kachiguda Station Road, Barkatpura Road, Basant Talkies Road,
  Sultan Bazar Road, Hyderabad), chosen with no U-turn, so no vehicle spins on the spot. The route geometry comes from the OSRM demo router on
  OpenStreetMap data (© OpenStreetMap contributors, ODbL) and is stored in `shared.js` (`ROUTE`), so no internet is
  needed at run time. Heading follows the road over +-18 m, so vehicles turn smoothly through junctions. The host
  test checks that every position is within 1.5 m of the route and that no vehicle turns faster than 75 deg/s.
  On every page, a vehicle slower than 5 km/h keeps its last good GPS heading (live and simulated), so a car waiting
  at a signal does not spin on the map.
  Replace the route together with the placeholder coordinates when the college location is known.
- Vehicles: a convoy of four OBU vehicles, one per gateway slot (`GW_NUM_SLOTS` = 4: the gateway's own vehicle plus
  three neighbours), so it never shows more than a real gateway can report. Vehicle 4 follows Vehicle 1 (gateway) at
  about 38 m and slows and stops with it; Vehicle 1 follows Vehicle 2, whose speed the scenario scripts; Vehicle 3
  cruises at least 40 m ahead of Vehicle 2. Every vehicle with one ahead gets the same forward collision rules.
- Real time is different: only OBUs that report now are shown (the gateway's own vehicle plus neighbours heard in
  the last 2 s). With the gateway offline, or no OBU heard, no vehicle is shown anywhere.
- Scenarios: normal driving, closing in (caution, then critical), hard braking ahead, road hazard, crash and SOS.
  Each runs in a 40 s loop. Collision warnings use `TTC_CAUTION_S` / `TTC_CRITICAL_S` from `config.h`.
  The motion is physical: smooth speed curves per vehicle, the gap is their exact integral. Warnings, hard braking
  and alarms follow the firmware and flow rules (FCW with `HEADWAY_MIN_S`, `MIN_SPEED_FCW`, `WARN_HOLD_MS`; hard
  braking at `HARD_BRAKE_MS2` for `HARD_BRAKE_TIME_MS`; alarm types and titles as the Alarm logic). Only Vehicle 1
  (behind) gets the forward collision warning. Host test: `node tests/host/test_sim_engine.js`.
- Live and simulated data are never mixed: while the simulation is on, frames from the gateway are ignored.
- Safe by design: commands (System Controls, Ping, Hazard alert) and alarm acknowledgement are disabled, and nothing
  is written to the historian.

## Live Twin (two windows: operator and owner)
`/dashboard/twin` is a digital-twin view of the V2V link, for live data and for the simulation.
- **Operator window** (http://localhost:1880/v2v/api/operator on the SCADA PC): both vehicles in full.
- **Owner window** (start page, owner login): "My vehicle" in full; other vehicles appear as anonymous "Nearby vehicle"
  (position, speed, warnings only). The owner's alerts are filtered to their own vehicle.
- **Live window / Simulation window** open the view in its own browser window (see Browser simulation), for a
  second screen. One browser profile holds one login, so run the operator and the owner windows in two browsers,
  or use a private window for one of them.

Layout (modelled on a smart-traffic digital-twin console; dark "control room night" look while the page is open):
- Title bar: location (midpoint of the vehicles), Live / Simulation switch, scenario, source badge, Live window,
  Simulation window.
- Scene, **3D Twin** (default): a tilted 3D view on the **real map**. Roads, water, parks and 3D buildings (heights
  from OpenStreetMap) come from OpenFreeMap vector tiles (© OpenStreetMap contributors, OpenMapTiles), drawn with
  MapLibre GL (npm `maplibre-gl`, served locally at `/vendor/maplibre/`). Each vehicle is an extruded 3D car at its
  real GPS position and heading, so live OBUs and the simulated convoy drive on the real roads. Each car shows a
  predicted-path arrow (2.5 s of travel; green safe, amber caution or braking, red critical or SOS), a speed
  label, and the V2V link with a gap pill (distance, plus time to collision while a warning is active); hazards and an
  SOS ring are marked. The camera follows behind the reference vehicle (direction of travel up), fits the vehicles
  within 110 m and keeps clear of the overlay panels; motion is smoothed between the 4 Hz updates.
  The map needs internet. Without it (or without WebGL, or without the `maplibre-gl` package) the 3D Twin falls back
  automatically to a locally drawn city scene with the road straightened along the direction of travel; the footnote
  says so and why. **Satellite**: tilted satellite view following the vehicles (car markers on the real road, V2V
  link, distance, hazards, SOS); without internet it switches to the 3D Twin automatically.
  Overlays: V2V communication module (OBU, SX1281 radio, gateway, SCADA, animated BSM/ACK/Modbus flow, status and
  latency); vehicle table (speed, heading, state); collision risk control (time to collision, state, gap, gap and
  delivery-ratio chart, closing speed, active alerts); digital-twin status bar (ID, V2V status, latency, signal).
- Sensor network overlay: GPS, IMU, V2V radio and battery status with coverage, plus a plan of the vehicles with
  one status dot per sensor.
- V2V data analytics: message rate (sent and received per second), speed by vehicle (now and 2-minute average),
  link quality index 0-100 (60 % delivery ratio, 25 % signal, 15 % message age), anomaly detection (active alarms).
## Pages and endpoints (port 1880 by default; set `PORT` to change)
| URL | Content |
|---|---|
| http://localhost:1880/dashboard/overview | **Overview:** KPI cards (vehicles, V2V link, active alerts), live map with V2V link and distance, vehicle details, recent events, road safety status (SAFE / WARNING / CRITICAL / UNKNOWN), communication statistics, system status, quick actions |
| http://localhost:1880/dashboard/twin | **Live Twin:** digital twin of the V2V link (road view, link module, collision risk, sensors, analytics, link quality index, alerts); Live gateway / Simulation switch. Owners see it as **My Drive** |
| http://localhost:1880/dashboard/map | Live Map: satellite / street / dark layers, rotating car markers, dashed V2V link with distance, hazards, SOS, legend, fit/follow, selected-vehicle panel |
| http://localhost:1880/dashboard/vehicles | Vehicles: one panel per vehicle (GPS, IMU, battery, radio) with live speed and acceleration charts |
| http://localhost:1880/dashboard/driver | Driver View: 3D in-car display on the **real map** (OpenStreetMap roads and 3D buildings, MapLibre). The camera follows behind your vehicle along its GPS heading; every nearby vehicle is drawn at its real GPS position with a distance label, warning glow and motion arrow; danger and warning zones and the path strip around your car. One-word warning, speed, distance, time to collision. Drag turns the view, scroll zooms, a click selects a car. Without internet or WebGL it falls back to the drawn 3D road (the help note says why). |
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
