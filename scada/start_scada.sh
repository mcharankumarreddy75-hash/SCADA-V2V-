#!/usr/bin/env bash
# Start the V2V SCADA (Node-RED). Default data source = the REAL gateway (OBU #2 over USB).
#   scada/start_scada.sh COM5        real gateway on COM5
#   scada/start_scada.sh             real gateway on $V2V_PORT (must be set)
#   scada/start_scada.sh --sim       PC gateway simulator (started in the background)
here="$(cd "$(dirname "$0")" && pwd)"
root="$here/.."
py="$root/tools/.venv/Scripts/python.exe"; [ -x "$py" ] || py="$root/tools/.venv/bin/python"
export V2V_SOURCE=GATEWAY
for a in "$@"; do
  case "$a" in
    --sim) export V2V_SOURCE=SIM ;;
    *) export V2V_PORT="$a" ;;
  esac
done
port="${PORT:-1880}"

if [ "$V2V_SOURCE" = "SIM" ]; then
  echo "V2V SCADA: source=SIM (PC gateway simulator on 127.0.0.1:5020)"
  "$py" "$root/tools/gateway_sim.py" --speedup "${SIM_SPEEDUP:-1}" &
  sim_pid=$!
  trap 'kill $sim_pid 2>/dev/null' EXIT
else
  if [ -z "$V2V_PORT" ]; then
    echo "No gateway serial port given. Usage: scada/start_scada.sh COMx   (or --sim for the simulator)"
    echo "Serial ports on this PC:"
    "$py" "$root/tools/serial_log.py" --list
    exit 1
  fi
  echo "V2V SCADA: source=GATEWAY (LIVE hardware) port=$V2V_PORT"
fi
cd "$here/node-red" || exit 1
echo "  Dashboard:   http://localhost:$port/dashboard"
echo "  Status JSON: http://localhost:$port/v2v/status"
echo "  Editor:      http://localhost:$port/"
node node_modules/node-red/red.js --userDir . --settings settings.js
