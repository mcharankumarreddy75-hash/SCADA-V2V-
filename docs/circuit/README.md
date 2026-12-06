# OBU circuit diagram

![V2V on-board unit circuit diagram](v2v_obu_circuit.svg)

- `v2v_obu_circuit.svg`: the diagram (scales without blur; open it in a browser to zoom).
- `v2v_obu_circuit.png`: the same picture for Word or PowerPoint.

Both OBUs are wired the same way. OBU #2 also acts as the SCADA gateway: its micro-USB port goes to the laptop
(USB CDC, Modbus RTU slave ID 1).

## Where it comes from

- Wiring: `docs/V2V_BUILD_GUIDE.md` §S6. Power chain §S6.1, battery divider §S6.6, wiring table §S6.8.
- Pin numbers: read from `firmware/v2v_obu/config.h` by `tools/make_circuit.py`. The diagram therefore always
  matches the firmware. Fixed STM32 peripheral pins are SPI1 (PA5/PA6/PA7), USART1 (PA9/PA10), SWD (PA13/PA14)
  and USB (PA11/PA12).

After a pin change in `config.h`, redraw the diagram:

```
python tools/make_circuit.py           # writes the SVG
python tools/make_circuit.py --check   # exit 1 if the SVG is out of date
```

To refresh the PNG, open the SVG in a browser at 1760 × 1220 and take a screenshot. Or ask Claude Code.

## Before you wire (⚠ items)

Record each answer in `docs/verified.md`. Never guess them.

| # | Check | Why it matters |
|---|---|---|
| 1 | E28-2G4M20SX pin order (datasheet or silkscreen) | The diagram names signals, not pin positions. Wire by name. |
| 2 | TXEN / RXEN pins exist on the module | The firmware drives PB12 / PB13 as the RF switch. |
| 5 | TP4056 has OUT+ / OUT− pads (protection) | Without them, take the load from B+ / B−; the firmware cuts TX at 3.2 V. |
| 8 | Neo-6M module accepts 5 V on VCC | The diagram feeds it from the 5 V rail. |

## Bring-up order (from §S6 and Phase 1)

1. Battery and TP4056. Check the polarity, then charge the cell fully.
2. MT3608. With **nothing on its output**, set it to 7.0 ± 0.1 V.
3. AMS1117-5.0. Check 5.0 ± 0.1 V on its output.
4. Blue Pill on 5 V. Check 3.3 ± 0.1 V on its 3.3 pin.
5. Wire the GPS, IMU, buzzer, LEDs, button and battery divider.
6. Wire the E28 last. Put 470 µF + 100 nF at its VCC pin, and **fit the antenna before power-on**.
7. Connect the ST-Link (SWDIO, SWCLK, GND, 3.3 V).

Then run the bring-up sketches `firmware/bringup/t1_blink` … `t7_battery`, and the driver test
(`python tools/sync_drivertest.py` first, then compile `firmware/drivertest`).
