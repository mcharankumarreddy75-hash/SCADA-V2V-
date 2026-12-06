#!/usr/bin/env bash
# Start the V2V SCADA (Node-RED) on LIVE hardware: the OBU #2 gateway over USB (Modbus RTU).
#   scada/start_scada.sh COM5        gateway on COM5
#   scada/start_scada.sh             gateway on $V2V_PORT (must be set)
here="$(cd "$(dirname "$0")" && pwd)"
root="$here/.."
py="$root/tools/.venv/Scripts/python.exe"; [ -x "$py" ] || py="$root/tools/.venv/bin/python"
[ -n "$1" ] && export V2V_PORT="$1"
port="${PORT:-1880}"

if [ -z "$V2V_PORT" ]; then
  echo "No gateway serial port given. Usage: scada/start_scada.sh COMx"
  echo "Serial ports on this PC:"
  "$py" "$root/tools/serial_log.py" --list
  exit 1
fi
echo "V2V SCADA: LIVE hardware, gateway port=$V2V_PORT"
cd "$here/node-red" || exit 1
echo "  Start page:  http://localhost:$port/        (owner login / register, Family SOS inbox, operator console)"
echo "  Dashboard:   http://localhost:$port/dashboard  (after login)"
echo "  Editor:      http://localhost:$port/admin"
node node_modules/node-red/red.js --userDir . --settings settings.js
