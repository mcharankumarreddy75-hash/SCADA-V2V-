# Hardware setup: from parts on the table to the live SCADA dashboard

This guide takes the two on-board units (OBUs) from loose parts to live data on the SCADA dashboard.
Work through it in order, because each step depends on the one before it.

All pins, voltages and settings below are copied from `docs/V2V_BUILD_GUIDE.md` (§S6, §S7, §S11) and
`firmware/v2v_obu/config.h`. If anything here disagrees with those files, **those files win**.
Items marked **⚠ VERIFY** are datasheet facts that have not been confirmed yet. Check them on your actual
parts, write the answer in `docs/verified.md`, and never guess them.

```
 OBU #1 (vehicle)                    OBU #2 (vehicle + gateway)                 Laptop
 ┌──────────────────┐   2.4 GHz LoRa   ┌──────────────────┐   USB cable     ┌─────────────────────────┐
 │ Blue Pill + E28  │ ◄──────────────► │ Blue Pill + E28  │ ──────────────► │ Node-RED SCADA          │
 │ GPS, IMU, LEDs   │   BSM 5 per s    │ GPS, IMU, LEDs   │  Modbus RTU     │ http://localhost:1880   │
 └──────────────────┘                  └──────────────────┘  slave ID 1     └─────────────────────────┘
```

OBU #2 is the only board connected to the laptop. OBU #1 reaches the dashboard over the radio, through OBU #2.

---

## 0. Checklist

**Per OBU (build two):**

| Part | Use |
|---|---|
| STM32F103C8T6 Blue Pill | Microcontroller |
| E28-2G4M20SX (SX1281) + 2.4 GHz antenna | V2V radio |
| Neo-6M GPS + its antenna | Position, speed, heading |
| MPU-6050 | Braking, crash and rollover detection |
| 18650 cell + holder, TP4056 charger | Battery |
| Slide switch, MT3608 boost, AMS1117-5.0 | Power chain |
| Buzzer, BC547, 1 kΩ | Audible warning |
| Red, yellow, green LED + 3 × 330 Ω | Visual warning |
| Push button | SOS / acknowledge |
| 2 × 100 kΩ | Battery voltage divider |
| 470 µF + 100 nF capacitors | Decoupling at the radio's VCC pin |

**Shared:**

| Part | Use |
|---|---|
| ST-Link V2 (clone is fine) | Flashing both boards over SWD |
| Micro-USB **data** cable | OBU #2 to laptop (some cables carry only power) |
| Multimeter | Voltage checks in step 2 |
| USB-TTL adapter (optional) | Debug output on PA9/PA10 |

---

## 1. Check these before you solder (⚠ VERIFY)

Look at your actual modules. Then fill in the answers in `docs/verified.md`.

| # | Check | Why it matters |
|---|---|---|
| 1 | E28-2G4M20SX pin order (datasheet or silkscreen) | Wire the radio **by signal name**, never by pin position. |
| 2 | The E28 has TXEN and RXEN pins | The firmware switches them on PB12 and PB13. |
| 3 | E28 maximum chip power before its amplifier, and peak TX current | `RF_CHIP_POWER_DBM` stays at 0 until this is known. |
| 4 | Antenna connector type, and whether antennas came with the modules | **Never power the radio without its antenna.** |
| 5 | Your TP4056 has OUT+ / OUT− pads (protected version) | If it doesn't, take the load from B+ / B−. The firmware switches the radio off at 3.2 V. |
| 6 | Blue Pill **flash size** | The firmware is about 85–87 KB, so a 64 KB chip cannot run it. Check with STM32CubeProgrammer once it is installed (step 5): connect over SWD and read "Flash size". |
| 8 | The Neo-6M module accepts 5 V on VCC | The wiring below feeds it from the 5 V rail. |

Item 6 is the most important. If either board shows only 64 KB of flash, stop and report it before going on.

---

## 2. Power chain (build it first, measure every stage)

```
USB-C 5 V ─► TP4056 ─(B+/B−)─► 18650
                │ OUT+/OUT−  (or B+/B− if the module has no protection)
           [slide switch]
                ▼
        MT3608 boost ── 7.0 V
                ▼
        AMS1117-5.0 ── 5.0 V ─┬─► Blue Pill "5V" pin
                              ├─► Neo-6M VCC
                              └─► Buzzer +
        Blue Pill 3.3 V pin ──┬─► MPU-6050 VCC
                              └─► E28 VCC  (+470 µF + 100 nF right at the pin)
All grounds common.
```

Build it one stage at a time, and measure before adding the next:

| Step | Do | Must read |
|---|---|---|
| 1 | Battery holder + → TP4056 B+, − → B−. **Check polarity.** Charge the cell fully. | — |
| 2 | MT3608 with **nothing on its output**. Turn the trimmer. | **7.0 ± 0.1 V** (and still 7.0 V when the battery is anywhere from 3.3 to 4.2 V) |
| 3 | MT3608 out → AMS1117 IN | AMS1117 out **5.0 ± 0.1 V** |
| 4 | 5 V → Blue Pill **5V** pin | Blue Pill **3.3** pin **3.3 ± 0.1 V** |

**Do not charge the battery while the OBU is running.**

---

## 3. Wiring: every pin, every jumper wire

Both OBUs are wired **exactly the same**. Build OBU #1 completely, test it (step 5), then copy it for OBU #2.

> **Golden rule:** every board has its pin names printed next to the pins (the silkscreen). Always connect
> **by the printed name**, never by counting pin positions. The pictures below show the usual layout, but
> clones differ. The E28 radio especially: its pin order is ⚠ VERIFY item 1.

### 3.1 What you need for the wiring

| Item | Qty per OBU | Used for |
|---|---|---|
| Breadboard, full size (830 holes) | 1 | Blue Pill, LEDs, button, resistors, buzzer driver |
| Jumper wires **male–male** (M-M) | about 30 | Breadboard to breadboard |
| Jumper wires **female–male** (F-M) | about 15 | Module header pins to the breadboard |
| Jumper wires **female–female** (F-F) | 4 | ST-Link to the Blue Pill SWD header |
| Solid hookup wire (22–24 AWG) + soldering iron | — | Power chain and the E28 radio (soldered, see 3.6) |
| Perfboard / adapter PCB for the E28 | 1 | The E28 is a surface-mount module without header pins |

**Colour code** (makes checking much easier):

| Colour | Meaning |
|---|---|
| 🔴 Red | +5 V |
| 🟠 Orange | +3.3 V |
| ⚫ Black | GND |
| 🟡 Yellow | Signals into the Blue Pill (GPS TX, IMU INT, BUSY, DIO1, MISO, button, battery sense) |
| 🔵 Blue | Signals out of the Blue Pill (GPS RX, SCK, MOSI, NSS, NRESET, TXEN, RXEN, LEDs, buzzer) |
| 🟢 Green | I2C (SCL, SDA) |
| ⚪ White | Battery + (before the boost converter) |

### 3.2 Blue Pill pin map (which pins you will use)

The Blue Pill has two rows of 20 pins along its long sides, the micro-USB socket at one short end and a
4-pin **SWD header** at the other short end. Both rows below are listed **from the USB end to the SWD end**.
Pins marked ● are used in this project; the label after them says what connects there.

```
               ┌─────────────────────────────────────────────┐
               │ ROW 1  (has the 5V pin)  ○ ○ ○ ○ ○ … ○ ○ ○ │ ┌─────┐
 micro-USB ═══ │                Blue Pill                    │ │ 3V3 │
 (OBU #2 → PC) │                                             │ │ IO  │  ← SWD header
               │ ROW 2  (has the VB pin)  ○ ○ ○ ○ ○ … ○ ○ ○ │ │ CLK │    (ST-Link)
               └─────────────────────────────────────────────┘ │ GND │
                 pin 1 (USB end)  ───────────►  pin 20         └─────┘

ROW 1, from the USB end:                      ROW 2, from the USB end:
 1  B12 ● E28 TXEN                             1  VB   (not used)
 2  B13 ● E28 RXEN                             2  C13  (on-board LED, no wire)
 3  B14 ● Red LED                              3  C14  free
 4  B15 ● Yellow LED                           4  C15  free
 5  A8  ● Green LED                            5  A0   ● Battery divider middle
 6  A9  ○ Debug TX (optional USB-TTL RX)       6  A1   ● E28 NRESET
 7  A10 ○ Debug RX (optional USB-TTL TX)       7  A2   ● GPS RX
 8  A11   USB D− (no wire)                     8  A3   ● GPS TX
 9  A12   USB D+ (no wire)                     9  A4   ● E28 NSS
10  A15   free                                10  A5   ● E28 SCK
11  B3    free                                11  A6   ● E28 MISO
12  B4    free                                12  A7   ● E28 MOSI
13  B5  ● MPU-6050 INT                        13  B0   ● E28 BUSY
14  B6  ● MPU-6050 SCL                        14  B1   ● E28 DIO1
15  B7  ● MPU-6050 SDA                        15  B10  free
16  B8  ● Buzzer driver (via 1 kΩ)            16  B11  free
17  B9  ● Push button                         17  R    (reset, not used)
18  5V  ● +5 V rail (power IN)                18  3V3  ● +3.3 V rail (power OUT)
19  G   ● GND rail                            19  G    ● GND rail
20  3V3   (second 3.3 V pin, not needed)      20  G    (second GND, not needed)
```

If your board's printed labels are in a different place, **trust the labels**: the signal names (B12, A5,
5V…) are what matter, not the position numbers.

Do **not** connect anything to A11/A12 (they are the USB lines) or to the two yellow BOOT jumpers: leave
both BOOT jumpers in the **0** position.

### 3.3 Breadboard layout

```
   ┌──────────────────────────────── breadboard ───────────────────────────────┐
   │ (+) rail TOP:  +5 V   (red)     ← from AMS1117-5.0 OUT                     │
   │ (−) rail TOP:  GND    (black)                                              │
   │                                                                            │
   │        ┌──────────── Blue Pill (straddles the centre gap) ───────────┐     │
   │  USB ═ │ row 1 pins in one half of the breadboard                    │     │
   │        │ row 2 pins in the other half                                │     │
   │        └─────────────────────────────────────────────────────────────┘     │
   │                                                                            │
   │   [LEDs + 330 Ω]   [button]   [BC547 + 1 kΩ]   [2 × 100 kΩ divider]        │
   │                                                                            │
   │ (+) rail BOTTOM: +3.3 V (orange) ← from Blue Pill 3V3 (row 2, pin 18)      │
   │ (−) rail BOTTOM: GND    (black)                                            │
   └────────────────────────────────────────────────────────────────────────────┘
   Join the two GND rails with one black wire at each end of the breadboard.
```

> ⚠ Many breadboards have their power rails **split in the middle**. Check with the multimeter (continuity
> mode) that each rail is one piece from end to end, or bridge the gap with a short wire.

**Never** connect the +5 V rail and the +3.3 V rail together.

### 3.4 Complete wire list (one OBU)

Tick each wire when it is in. "Rail" means the breadboard power rail from 3.3.

#### A. Power rails

| # | From | To | Jumper | Colour |
|---|---|---|---|---|
| A1 | AMS1117-5.0 module **OUT** (VOUT) | +5 V rail | F-M | 🔴 |
| A2 | AMS1117-5.0 module **GND** | GND rail | F-M | ⚫ |
| A3 | +5 V rail | Blue Pill **5V** (row 1, pin 18) | M-M | 🔴 |
| A4 | GND rail | Blue Pill **G** (row 1, pin 19) | M-M | ⚫ |
| A5 | Blue Pill **3V3** (row 2, pin 18) | +3.3 V rail | M-M | 🟠 |
| A6 | GND rail | Blue Pill **G** (row 2, pin 19) | M-M | ⚫ |
| A7 | GND rail (top) | GND rail (bottom), both ends | M-M | ⚫ |

#### B. GPS (Neo-6M module, pins labelled VCC, RX, TX, GND)

| # | GPS pin | To | Jumper | Colour |
|---|---|---|---|---|
| B1 | **VCC** | +5 V rail (⚠ VERIFY item 8: module accepts 5 V) | F-M | 🔴 |
| B2 | **GND** | GND rail | F-M | ⚫ |
| B3 | **TX** | Blue Pill **A3** | F-M | 🟡 |
| B4 | **RX** | Blue Pill **A2** | F-M | 🔵 |

TX goes to the RX side and RX to the TX side: GPS **TX → A3** (USART2 RX), GPS **RX → A2** (USART2 TX).
Swapping these two is the most common GPS mistake. Screw the GPS antenna onto its small connector.

#### C. Motion sensor (MPU-6050 / GY-521, pins labelled VCC, GND, SCL, SDA, XDA, XCL, AD0, INT)

| # | MPU pin | To | Jumper | Colour |
|---|---|---|---|---|
| C1 | **VCC** | +3.3 V rail | F-M | 🟠 |
| C2 | **GND** | GND rail | F-M | ⚫ |
| C3 | **SCL** | Blue Pill **B6** | F-M | 🟢 |
| C4 | **SDA** | Blue Pill **B7** | F-M | 🟢 |
| C5 | **AD0** | GND rail (sets I2C address 0x68) | F-M | ⚫ |
| C6 | **INT** | Blue Pill **B5** | F-M | 🟡 |
| — | XDA, XCL | **leave unconnected** | — | — |

#### D. LEDs (3 per OBU)

An LED has a **long leg = + (anode)** and a **short leg = − (cathode)**; the cathode side of the rim is also
flat. Each LED gets its own 330 Ω resistor.

```
 Blue Pill pin ──wire──► 330 Ω ──► LED long leg (+)   LED short leg (−) ──► GND rail
```

| # | From Blue Pill | Through | LED | Short leg to | Colour |
|---|---|---|---|---|---|
| D1 | **B14** | 330 Ω | 🔴 Red LED (critical / SOS) | GND rail | 🔵 wire |
| D2 | **B15** | 330 Ω | 🟡 Yellow LED (caution) | GND rail | 🔵 wire |
| D3 | **A8** | 330 Ω | 🟢 Green LED (normal / GPS) | GND rail | 🔵 wire |

On the breadboard: wire from the Blue Pill pin to an empty column, resistor from that column to a second
column, LED long leg in the second column, LED short leg straight into the GND rail.

#### E. Buzzer with BC547 transistor

The buzzer is a **5 V active buzzer**: its **+** leg is the longer one, or marked "+" on the top.
The BC547 is the small black transistor with one flat side. Hold it with the **flat side facing you and the
legs pointing down**: the legs are then **C (collector), B (base), E (emitter)** from left to right.
Check it with the BC547 datasheet, or the hFE/diode test of the multimeter, before soldering.

```
          +5 V rail ──► Buzzer (+)
                        Buzzer (−) ──► BC547 C (collector)
 Blue Pill B8 ──► 1 kΩ ──► BC547 B (base)
                           BC547 E (emitter) ──► GND rail
```

| # | From | To | Jumper | Colour |
|---|---|---|---|---|
| E1 | +5 V rail | Buzzer **+** | M-M | 🔴 |
| E2 | Buzzer **−** | BC547 **C** (same breadboard column) | M-M | ⚫ |
| E3 | Blue Pill **B8** | one end of the 1 kΩ resistor | M-M | 🔵 |
| E4 | other end of the 1 kΩ | BC547 **B** (same column) | — (resistor leg) | — |
| E5 | BC547 **E** | GND rail | M-M | ⚫ |

#### F. Push button (4-leg tactile button)

The four legs are joined in two pairs. Put the button **across the centre gap** of the breadboard; then
the two legs on one side are one contact and the two on the other side are the other contact.

| # | From | To | Jumper | Colour |
|---|---|---|---|---|
| F1 | Blue Pill **B9** | button contact 1 | M-M | 🟡 |
| F2 | button contact 2 | GND rail | M-M | ⚫ |

No resistor is needed: the firmware turns on the Blue Pill's internal pull-up. Pressed = LOW.

#### G. Battery voltage sense (two 100 kΩ resistors)

```
 Battery + (TP4056 B+) ──► 100 kΩ ──┬──► Blue Pill A0
                                    └──► 100 kΩ ──► GND rail
```

| # | From | To | Jumper | Colour |
|---|---|---|---|---|
| G1 | TP4056 **B+** | first 100 kΩ (top end) | F-M or soldered | ⚪ |
| G2 | junction of the two 100 kΩ | Blue Pill **A0** | M-M | 🟡 |
| G3 | second 100 kΩ (bottom end) | GND rail | M-M | ⚫ |

This halves the battery voltage (4.2 V → 2.1 V) so the 3.3 V input is safe. Take it from **B+**, the
battery side of the TP4056, not from OUT+. The firmware uses a ratio of 2.0 (`VBAT_DIVIDER`).

#### H. Radio (E28-2G4M20SX), wired by signal name

The E28 has 3.3 V logic and is **surface-mount**: solder it to a perfboard or adapter board and solder short
wires (keep each under about 10 cm) from its pads to header pins. Then use F-M jumpers from those header pins
to the breadboard. Find each signal name on the Ebyte datasheet or the module's silkscreen (⚠ VERIFY item 1).

| # | E28 signal | To | Jumper | Colour |
|---|---|---|---|---|
| H1 | **VCC** | +3.3 V rail, plus **470 µF + 100 nF** from VCC to GND **right at the module pad** | soldered + F-M | 🟠 |
| H2 | **GND** | GND rail (connect every GND pad of the module) | soldered + F-M | ⚫ |
| H3 | **SCK** | Blue Pill **A5** | F-M | 🔵 |
| H4 | **MISO** | Blue Pill **A6** | F-M | 🟡 |
| H5 | **MOSI** | Blue Pill **A7** | F-M | 🔵 |
| H6 | **NSS** | Blue Pill **A4** | F-M | 🔵 |
| H7 | **BUSY** | Blue Pill **B0** | F-M | 🟡 |
| H8 | **DIO1** | Blue Pill **B1** | F-M | 🟡 |
| H9 | **NRESET** | Blue Pill **A1** | F-M | 🔵 |
| H10 | **TXEN** | Blue Pill **B12** (⚠ VERIFY item 2) | F-M | 🔵 |
| H11 | **RXEN** | Blue Pill **B13** (⚠ VERIFY item 2) | F-M | 🔵 |
| H12 | Antenna connector | 2.4 GHz antenna (⚠ VERIFY item 4) | — | — |

The 470 µF capacitor is polarised: its **stripe marks the − leg**, which goes to GND. The 100 nF has no
polarity. **Screw on the antenna before you power the board**: transmitting without one can damage the module.

#### I. Programmer (ST-Link V2) — only while flashing

The Blue Pill's 4-pin SWD header (at the end opposite the USB) is labelled **3V3, IO (or DIO), CLK (or DCLK),
GND**. The ST-Link has a 10-pin header with its pin names printed on the case. Use 4 F-F jumpers:

| # | ST-Link pin | Blue Pill SWD pin | Jumper | Colour |
|---|---|---|---|---|
| I1 | **SWDIO** | **IO** / DIO | F-F | 🔵 |
| I2 | **SWCLK** | **CLK** / DCLK | F-F | 🟡 |
| I3 | **GND** | **GND** | F-F | ⚫ |
| I4 | **3.3V** | **3V3** | F-F | 🟠 |

Flash with the **battery switched off**: the ST-Link then powers the board through 3.3 V. If the battery
is on, leave I4 out (connect only SWDIO, SWCLK and GND) so two supplies do not fight.

#### J. Optional debug adapter (USB-TTL, CP2102 or CH340)

| # | USB-TTL pin | Blue Pill | Jumper |
|---|---|---|---|
| J1 | **RXD** | **A9** (TX) | F-M |
| J2 | **TXD** | **A10** (RX) | F-M |
| J3 | **GND** | GND rail | F-M |

Leave the adapter's VCC pin unconnected. Set the adapter to **3.3 V** if it has a jumper for it. 115200 baud.

### 3.5 Power chain wiring (soldered)

These wires carry the battery current: **solder them** (or use screw terminals) instead of jumpers. A loose
jumper here resets the board.

| # | From | To |
|---|---|---|
| P1 | Battery holder **+** (red lead) | TP4056 **B+** |
| P2 | Battery holder **−** (black lead) | TP4056 **B−** |
| P3 | TP4056 **OUT+** (⚠ VERIFY item 5; if there is no OUT+, use B+) | Slide switch, middle leg |
| P4 | Slide switch, one outer leg | MT3608 **VIN+** |
| P5 | TP4056 **OUT−** (or B− if there is no OUT−) | MT3608 **VIN−** |
| P6 | MT3608 **VOUT+** | AMS1117-5.0 module **IN** |
| P7 | MT3608 **VOUT−** | AMS1117-5.0 module **GND** |
| — | AMS1117-5.0 **OUT** and **GND** | breadboard rails: wires A1 and A2 |

**Check before each connection** (step 2 of this guide): MT3608 out **7.0 ± 0.1 V** with nothing connected,
AMS1117 out **5.0 ± 0.1 V**, Blue Pill 3V3 pin **3.3 ± 0.1 V**. Do not connect P6 until the MT3608 reads 7.0 V.

### 3.6 Count check

Per OBU, when everything is in:

| Group | Wires |
|---|---|
| A. Power rails | 7 |
| B. GPS | 4 |
| C. MPU-6050 | 6 |
| D. LEDs | 3 (+ 3 resistors) |
| E. Buzzer | 4 (+ 1 resistor) |
| F. Button | 2 |
| G. Battery sense | 3 (+ 2 resistors) |
| H. Radio | 11 (+ 2 capacitors, antenna) |
| P. Power chain | 7 soldered |
| I. ST-Link | 4 (only while flashing) |

**Before switching on for the first time**, check with the multimeter in continuity mode (battery out):
- +5 V rail to GND: **no beep** (no short).
- +3.3 V rail to GND: **no beep**.
- +5 V rail to +3.3 V rail: **no beep**.
- Each signal wire from its module pin to its Blue Pill pin: **beep**.

### 3.7 Mounting in the vehicle (§S6.9)

- IMU **flat and rigid**, with its X arrow pointing to the front of the vehicle, Y to the left, Z up. If you
  have to mount it differently, `IMU_AXIS_MAP` in `config.h` must be changed to match. Ask before changing it.
- GPS antenna facing the sky, at least 10 cm from the radio antenna.
- If a board resets every time the radio transmits, the Blue Pill's 3.3 V regulator is at its limit.
  Power the E28 from a separate AMS1117-3.3 instead (§S6.10).
- The circuit diagram `docs/circuit/v2v_obu_circuit.svg` shows the same connections as a schematic.


---

## 4. Software on the laptop

Already installed on this PC: Arduino CLI with the STM32 core 3.1.0, RadioLib 8.0.0 and TinyGPSPlus 1.0.3,
the Python venv in `tools/.venv`, Node.js and the Node-RED packages in `scada/node-red`.

Still needed:

1. **STM32CubeProgrammer**, from st.com (free ST account needed). The board's upload method is SWD
   through the ST-Link, and `arduino-cli upload` uses this program for it. It was not found on this PC on
   2026-12-08. After installing it, open a new terminal so it is on PATH.
2. Plug in the ST-Link. Windows should show it in Device Manager (under "Universal Serial Bus devices"). If it
   doesn't, install the ST-Link driver from st.com.

### Flashing with an FTDI adapter instead of the ST-Link

The FTDI driver is already installed (FT232, shows as a COM port, `COM6` on 2026-12-09). `stm32loader`
(in `tools/.venv`, pinned in `tools/requirements.txt`) programs the Blue Pill through the STM32 serial
bootloader, so STM32CubeProgrammer and the ST-Link are not needed.

Wiring (3.3 V logic; set the adapter to 3.3 V):

| FTDI | Blue Pill |
|---|---|
| TXD | **A10** (USART1 RX) |
| RXD | **A9** (USART1 TX) |
| GND | GND |
| VCC | leave out if the board has its own power; else 3V3 |

Flash steps, for each board:

1. Move the **BOOT0** jumper to **1** (BOOT1 stays 0). Press **RESET**.
2. `tools/.venv/Scripts/python.exe tools/flash.py --id 1 --uart COM6` (add `--sim` / `--gateway` as needed).
3. Move BOOT0 back to **0**. Press **RESET**. The firmware runs.

PA9/PA10 are the same pins as the optional debug adapter (section J), so do not leave a debug adapter and the flasher
connected at once.

Check the tools from the project root (Git Bash):

```bash
arduino-cli version
tools/.venv/Scripts/python.exe --version
node --version
```

---

## 5. Bring-up tests (one part at a time)

Before the real firmware, prove each part with the small sketches in `firmware/bringup/`. Details and pass
criteria are in `firmware/bringup/README.md`.

Connect the ST-Link to the board (SWDIO, SWCLK, GND, 3.3 V), then for each test:

```bash
arduino-cli compile --fqbn "$(cat tools/fqbn.txt)" firmware/bringup/<test>
arduino-cli upload  --fqbn "$(cat tools/fqbn.txt)" firmware/bringup/<test>
tools/.venv/Scripts/python.exe tools/serial_log.py <PORT> 30      # board USB plugged into the laptop
```

| Test | Proves | Pass |
|---|---|---|
| `t1_blink` | SWD upload works | PC13 LED blinks at 1 Hz |
| `t2_io` | LEDs, buzzer, button | `PASS: button press detected` |
| `t3_imu` | MPU-6050 (board flat and still) | WHO_AM_I = 0x68, az about +9.8 m/s² |
| `t4_radio` | Radio link between both OBUs (1–2 m apart) | Node 1 prints `PASS: round trip ok` |
| `t5_gps` | GPS fix (**outdoors**) | `PASS: fix after N s` |
| `t6_usb` | USB COM port | `PASS: USB CDC alive n` |
| `t7_battery` | Battery reading | Within ± 0.05 V of the multimeter |

`t4_radio` needs NODE 2 on OBU #2. See "T4 for NODE 2" in `firmware/bringup/README.md`.

To find the COM port of a board, plug in its USB cable and run:

```bash
tools/.venv/Scripts/python.exe tools/serial_log.py --list
```

Save each test's output, and paste it back to Claude Code if anything says `FAIL:`.

---

## 6. Flash the real firmware

Run from the project root, with the ST-Link on the board you are flashing:

| Board | Command |
|---|---|
| **OBU #1** (vehicle) | `tools/.venv/Scripts/python.exe tools/flash.py --id 1` |
| **OBU #2** (vehicle + SCADA gateway) | `tools/.venv/Scripts/python.exe tools/flash.py --id 2 --gateway` |

Only OBU #2 gets `--gateway`. It makes the board's USB port a Modbus RTU slave (ID 1, 115200 baud, 8N1),
and that is what the dashboard reads.

For an indoor demo without a GPS fix, add `--sim` to both commands (simulated GPS). The dashboard then shows an
orange **SIM** badge. The simulated position is a placeholder (`SIM_LAT0_PLACEHOLDER_E7` /
`SIM_LON0_PLACEHOLDER_E7` in `config.h`) until the college location is set.

After flashing, both boards should show the green LED once they have GPS, and the two should hear each other
(the radio settings are fixed in `config.h`: 2445.0 MHz, SF7, 812.5 kHz, CR 4/5).

---

## 7. Connect OBU #2 to the laptop and check the link

1. Disconnect the ST-Link. Plug OBU #2's micro-USB into the laptop (use a data cable).
2. Find its COM port:
   ```bash
   tools/.venv/Scripts/python.exe tools/serial_log.py --list
   ```
3. Check that the gateway answers Modbus (replace COM5 with your port):
   ```bash
   tools/.venv/Scripts/python.exe tools/modbus_probe.py --serial COM5 --count 10
   ```
   You should see register values for the gateway's own vehicle and for OBU #1 once it is in range.

Only one program can use the COM port at a time. Close the probe, any serial monitor, and any Node-RED that is
already running (Ctrl+C in its window) before the next step.

---

## 8. Start the dashboard on live hardware

From the project root, in PowerShell or Command Prompt:

```bat
scada\start_scada.bat COM5
```

Git Bash: `scada/start_scada.sh COM5`.

It prints these addresses:

| Address | For |
|---|---|
| http://localhost:1880/ | Start page: owner login and registration, Family SOS inbox |
| http://localhost:1880/v2v/api/operator | Operator console: full view of every vehicle (only on this PC) |
| http://localhost:1880/dashboard | Dashboard (after login) |
| http://localhost:1880/admin | Node-RED editor |

The header shows a green **LIVE** badge with the port when data is arriving from the gateway. It polls
registers 0–109 every 250 ms.

**Register the vehicle owners** (start page → Register): one account per vehicle. Choose **OBU unit 1** for the
vehicle carrying OBU #1, and **OBU unit 2** for the vehicle carrying OBU #2. Then, in **Settings**, add the
emergency contacts, names and relations, and the medical details. On a crash or rollover, those contacts get an
in-app SOS message (no SMS is sent).

---

## 9. When something doesn't work

| Symptom | Check |
|---|---|
| Upload fails | ST-Link wires (SWDIO PA13, SWCLK PA14, GND, 3.3 V); STM32CubeProgrammer installed; board powered |
| Firmware too big / board does nothing after upload | Flash size, ⚠ VERIFY item 6 |
| No COM port for OBU #2 | Use a data cable; look in Device Manager under "Ports (COM & LPT)"; `t6_usb` must pass. Item 6 in `docs/verified.md` also lists the Blue Pill USB resistor (R10) as something to check on clone boards. |
| "Refused to connect" in the browser | The SCADA is not running: start `scada\start_scada.bat COMx` |
| Dashboard shows the gateway offline | Wrong COM port, the port is busy (probe or serial monitor still open), or OBU #2 was flashed without `--gateway` |
| Only OBU #2 appears | OBU #1 is off, out of range, or has no antenna; `t4_radio` must pass first |
| Board resets when transmitting | Power the E28 from a separate AMS1117-3.3 (§S6.10) |
| No GPS position | Go outdoors with the antenna facing the sky; a cold start can take up to 5 minutes |
| Orange **SIM** badge on real hardware | The gateway was flashed with `--sim`; flash it again without it |

When you need help, paste the exact command and its full output back to Claude Code.
