"""Copies the Phase 4 driver files from firmware/v2v_obu into firmware/drivertest.

Arduino compiles only the files inside a sketch folder, so the driver test sketch needs its own copies.
The copies are git-ignored; firmware/v2v_obu stays the only source. Run this before every driver-test build:

    python tools/sync_drivertest.py
    arduino-cli compile --fqbn "$(cat tools/fqbn.txt)" firmware/drivertest
"""
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'firmware' / 'v2v_obu'
DST = ROOT / 'firmware' / 'drivertest'
FILES = ['config.h', 'v2v_packet.h', 'v2v_packet.cpp', 'radio.h', 'radio.cpp', 'gps.h', 'gps.cpp',
         'imu.h', 'imu.cpp', 'power.h', 'power.cpp', 'alerts.h', 'alerts.cpp', 'button.h', 'button.cpp']


def main():
    missing = [f for f in FILES if not (SRC / f).exists()]
    if missing:
        sys.exit('missing in firmware/v2v_obu: ' + ', '.join(missing))
    changed = 0
    for f in FILES:
        src, dst = SRC / f, DST / f
        if not dst.exists() or dst.read_bytes() != src.read_bytes():
            shutil.copyfile(src, dst)
            changed += 1
    print(f'drivertest: {len(FILES)} driver files in sync ({changed} copied)')


if __name__ == '__main__':
    main()
