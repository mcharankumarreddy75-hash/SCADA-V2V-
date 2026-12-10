"""Compile (and optionally upload) the OBU firmware for one vehicle ID and options.

Usage (from the repo root):
    tools/.venv/Scripts/python.exe tools/flash.py --id 1
    tools/.venv/Scripts/python.exe tools/flash.py --id 2 --sim
    tools/.venv/Scripts/python.exe tools/flash.py --id 1 --sim --compile-only
    tools/.venv/Scripts/python.exe tools/flash.py --id 2 --gateway --port COM7

Options:
    --id N          vehicle ID 1..254 (-DMY_VEHICLE_ID=N)
    --sim           simulation mode (-DSIM_MODE=1)
    --gateway       gateway build (-DIS_GATEWAY=1); needs gateway.cpp
    --gw-uart       with --gateway: Modbus on USART1 (PA9/PA10, USB-TTL adapter) instead of the
                    Blue Pill USB (-DGW_UART=1, built with USB off). The USART1 debug log is then off.
    --log           LOG_MODE=1: 20 Hz CSV log (a_long, a_total, az_hp, roll, pitch, speed, level, TTC) for threshold tuning
    --compile-only  build only, do not upload
    --port PORT     upload port (not needed for SWD upload; passed through if given)
    --uart PORT     upload through an FTDI/USB-TTL adapter on PORT (e.g. COM6) with the STM32 serial
                    bootloader (stm32loader) instead of SWD. Needs BOOT0 = 1 and a reset first (docs/HARDWARE_SETUP.md).

Build output goes to build/obu<N>/. The options are passed with
--build-property build.extra_flags=..., which is empty in the STM32duino 3.1.0 GenF1
platform (USB CDC comes from build.st_extra_flags, which is not touched).
"""
import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FW_DIR = "firmware/v2v_obu"
FQBN_FILE = ROOT / "tools" / "fqbn.txt"
ARDUINO_CLI_FALLBACKS = [
    "C:/Program Files/Arduino CLI/arduino-cli.exe",
    "C:/Program Files/Arduino IDE/resources/app/lib/backend/resources/arduino-cli.exe",
]


def find_arduino_cli():
    found = shutil.which("arduino-cli")
    if found:
        return found
    for path in ARDUINO_CLI_FALLBACKS:
        if os.path.exists(path):
            return path
    sys.exit("arduino-cli not found on PATH or at " + ", ".join(ARDUINO_CLI_FALLBACKS))


def build_extra_flags(args):
    flags = [f"-DMY_VEHICLE_ID={args.id}"]
    if args.sim:
        flags.append("-DSIM_MODE=1")
    if args.gateway:
        flags.append("-DIS_GATEWAY=1")
    if args.gw_uart:
        flags.append("-DGW_UART=1")
    if args.log:
        flags.append("-DLOG_MODE=1")
    return " ".join(flags)


def run(cmd):
    print("+ " + " ".join(f'"{c}"' if " " in c else c for c in cmd), flush=True)
    return subprocess.call(cmd, cwd=ROOT)


def main():
    p = argparse.ArgumentParser(description="Compile and upload the V2V OBU firmware.")
    p.add_argument("--id", type=int, required=True, help="vehicle ID, 1..254")
    p.add_argument("--sim", action="store_true", help="simulation mode (SIM_MODE=1)")
    p.add_argument("--gateway", action="store_true", help="gateway build (IS_GATEWAY=1)")
    p.add_argument("--gw-uart", action="store_true", help="with --gateway: Modbus on USART1 (USB-TTL) instead of USB")
    p.add_argument("--log", action="store_true", help="LOG_MODE=1: 20 Hz CSV data log for threshold tuning (S13.3)")
    p.add_argument("--compile-only", action="store_true", help="compile, do not upload")
    p.add_argument("--port", help="upload port (optional)")
    p.add_argument("--uart", metavar="PORT", help="upload via FTDI/USB-TTL serial bootloader on PORT (BOOT0=1)")
    args = p.parse_args()

    if not 1 <= args.id <= 254:
        p.error("--id must be 1..254")

    if args.gw_uart and not args.gateway:
        p.error("--gw-uart needs --gateway")

    fqbn = FQBN_FILE.read_text().strip()
    if args.gw_uart:
        fqbn = fqbn.replace("usb=CDCgen", "usb=none")   # USB unused: Modbus is on USART1
    cli = find_arduino_cli()
    build_path = f"build/obu{args.id}"
    extra = build_extra_flags(args)

    rc = run([cli, "compile", "--fqbn", fqbn,
              "--build-property", f"build.extra_flags={extra}",
              "--build-path", build_path, "--warnings", "all", FW_DIR])
    if rc != 0:
        return rc
    if args.compile_only:
        return 0

    if args.uart:
        binfile = ROOT / build_path / "v2v_obu.ino.bin"
        return run([sys.executable, "-m", "stm32loader", "-p", args.uart, "-b", "115200",
                    "-e", "-w", "-v", "-a", "0x08000000", str(binfile)])

    upload = [cli, "upload", "--fqbn", fqbn, "--input-dir", build_path]
    if args.port:
        upload += ["--port", args.port]
    return run(upload)


if __name__ == "__main__":
    sys.exit(main())
