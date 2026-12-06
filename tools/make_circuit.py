"""Draws the OBU circuit diagram (docs/circuit/v2v_obu_circuit.svg).

Pin numbers are read from firmware/v2v_obu/config.h, so the diagram always matches the firmware.
Fixed hardware pins (SPI1, USART1, SWD, USB) are the STM32F103 peripheral pins the firmware uses.
Wiring follows docs/V2V_BUILD_GUIDE.md §S6 (power chain §S6.1, divider §S6.6, wiring table §S6.8).

Usage:  python tools/make_circuit.py          (writes the SVG)
        python tools/make_circuit.py --check  (exit 1 if the SVG is out of date)
"""
import re
import sys
from pathlib import Path
from xml.sax.saxutils import escape

ROOT = Path(__file__).resolve().parent.parent
CONFIG = ROOT / 'firmware' / 'v2v_obu' / 'config.h'
OUT = ROOT / 'docs' / 'circuit' / 'v2v_obu_circuit.svg'

# fixed STM32F103 peripheral pins used by the firmware (not configurable in config.h)
FIXED = {'SPI_SCK': 'PA5', 'SPI_MISO': 'PA6', 'SPI_MOSI': 'PA7', 'DBG_TX': 'PA9', 'DBG_RX': 'PA10',
         'SWDIO': 'PA13', 'SWCLK': 'PA14'}

C = {  # wire colours by net class (also the legend)
    'v5': '#c62828', 'v33': '#e65100', 'vbat': '#795548', 'gnd': '#263238',
    'spi': '#1565c0', 'uart': '#2e7d32', 'i2c': '#6a1b9a', 'gpio': '#00838f', 'usb': '#546e7a',
}
FONT = "font-family=\"'Segoe UI', Inter, Arial, sans-serif\""
MONO = "font-family=\"Consolas, 'Cascadia Mono', monospace\""


def read_pins():
    pins = dict(FIXED)
    for m in re.finditer(r'^#define\s+PIN_(\w+)\s+(P[A-C]\d+)', CONFIG.read_text(encoding='utf8'), re.M):
        pins[m.group(1)] = m.group(2)
    need = ['RF_NSS', 'RF_DIO1', 'RF_NRST', 'RF_BUSY', 'RF_TXEN', 'RF_RXEN', 'GPS_RX', 'GPS_TX', 'I2C_SCL',
            'I2C_SDA', 'IMU_INT', 'BUZZER', 'LED_RED', 'LED_YEL', 'LED_GRN', 'BUTTON', 'VBAT']
    missing = [k for k in need if k not in pins]
    if missing:
        sys.exit('config.h is missing PIN_' + ', PIN_'.join(missing))
    return pins


class Svg:
    def __init__(self, w, h):
        self.w, self.h, self.out = w, h, []

    def add(self, s):
        self.out.append(s)

    def text(self, x, y, s, size=13, anchor='start', weight='normal', color='#1f2933', mono=False, italic=False):
        self.add(f'<text x="{x}" y="{y}" font-size="{size}" text-anchor="{anchor}" font-weight="{weight}" '
                 f'fill="{color}" {MONO if mono else FONT}{" font-style=\"italic\"" if italic else ""}>'
                 f'{escape(s)}</text>')

    def wire(self, pts, color, width=2, arrow=None):
        d = 'M' + ' L'.join(f'{x},{y}' for x, y in pts)
        mk = f' marker-end="url(#arr-{arrow})"' if arrow else ''
        self.add(f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}" '
                 f'stroke-linejoin="round" stroke-linecap="round"{mk}/>')

    def dot(self, x, y, color='#1f2933', r=3.5):
        self.add(f'<circle cx="{x}" cy="{y}" r="{r}" fill="{color}"/>')

    def box(self, x, y, w, h, fill='#ffffff', stroke='#37474f', rx=6, width=1.6, dash=None):
        da = f' stroke-dasharray="{dash}"' if dash else ''
        self.add(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" fill="{fill}" stroke="{stroke}" '
                 f'stroke-width="{width}"{da}/>')

    # ---- schematic symbols
    def gnd(self, x, y):
        """Ground symbol hanging below (x, y)."""
        k = C['gnd']
        self.wire([(x, y), (x, y + 10)], k)
        for i, hw in enumerate((10, 6.5, 3)):
            yy = y + 10 + i * 4
            self.wire([(x - hw, yy), (x + hw, yy)], k)

    def flag(self, x, y, label, color, d='up'):
        """Power-rail flag: a short stub ending in a bar and the rail name."""
        if d == 'up':
            self.wire([(x, y), (x, y - 14)], color)
            self.wire([(x - 9, y - 14), (x + 9, y - 14)], color, 3)
            self.text(x, y - 20, label, 12, 'middle', 'bold', color)
        elif d == 'left':
            self.wire([(x, y), (x - 14, y)], color)
            self.wire([(x - 14, y - 9), (x - 14, y + 9)], color, 3)
            self.text(x - 20, y + 4, label, 12, 'end', 'bold', color)
        else:
            self.wire([(x, y), (x + 14, y)], color)
            self.wire([(x + 14, y - 9), (x + 14, y + 9)], color, 3)
            self.text(x + 20, y + 4, label, 12, 'start', 'bold', color)

    def res_h(self, x0, x1, y, label, color):
        """Horizontal resistor between x0 and x1 (IEC rectangle)."""
        self.add(f'<rect x="{x0}" y="{y - 7}" width="{x1 - x0}" height="14" fill="#fff" stroke="{color}" '
                 f'stroke-width="2"/>')
        self.text((x0 + x1) / 2, y - 12, label, 11, 'middle', color='#37474f')

    def res_v(self, x, y0, y1, label, color):
        self.add(f'<rect x="{x - 7}" y="{y0}" width="14" height="{y1 - y0}" fill="#fff" stroke="{color}" '
                 f'stroke-width="2"/>')
        self.text(x + 14, (y0 + y1) / 2 + 4, label, 11, color='#37474f')

    def cap_v(self, x, y, label):
        """Capacitor with plates at y and y + 7, leads above and below."""
        k = C['gnd']
        self.wire([(x - 11, y), (x + 11, y)], k, 2.4)
        self.wire([(x - 11, y + 7), (x + 11, y + 7)], k, 2.4)
        self.text(x + 15, y + 8, label, 11, color='#37474f')

    def led(self, x, y, fill):
        """LED pointing right, anode at x, cathode at x + 30."""
        self.add(f'<path d="M{x + 6},{y - 9} L{x + 22},{y} L{x + 6},{y + 9} Z" fill="{fill}" stroke="#263238" '
                 f'stroke-width="1.5"/>')
        self.wire([(x + 22, y - 9), (x + 22, y + 9)], '#263238', 2)
        self.wire([(x, y), (x + 6, y)], C['gpio'])
        self.wire([(x + 22, y), (x + 30, y)], C['gnd'])
        for dx in (8, 15):  # light arrows
            self.wire([(x + dx + 4, y - 11), (x + dx + 10, y - 18)], '#78909c', 1.2)

    def antenna(self, x, y):
        k = '#37474f'
        self.wire([(x, y), (x, y - 34)], k)
        self.wire([(x - 12, y - 46), (x, y - 34), (x + 12, y - 46)], k)
        self.wire([(x, y - 34), (x, y - 48)], k)

    def render(self):
        defs = '<defs>' + ''.join(
            f'<marker id="arr-{n}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" '
            f'orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="{C[n]}"/></marker>'
            for n in ('uart', 'spi', 'gpio')) + '</defs>'
        return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" '
                f'viewBox="0 0 {self.w} {self.h}" role="img" aria-labelledby="t d">\n'
                '<title id="t">V2V on-board unit circuit diagram</title>\n'
                '<desc id="d">Wiring of one OBU: STM32F103C8T6 Blue Pill, E28-2G4M20SX radio, Neo-6M GPS, '
                'MPU-6050, alerts, battery power chain, debug and programming connections.</desc>\n'
                + defs + '\n' + '\n'.join(self.out) + '\n</svg>\n')


def draw(P):
    s = Svg(1760, 1220)
    s.add('<rect width="100%" height="100%" fill="#ffffff"/>')
    # light grid, like engineering paper
    s.add('<defs><pattern id="g" width="20" height="20" patternUnits="userSpaceOnUse">'
          '<path d="M20,0 L0,0 0,20" fill="none" stroke="#eef1f4" stroke-width="1"/></pattern></defs>')
    s.add('<rect width="100%" height="100%" fill="url(#g)"/>')
    s.text(30, 44, 'V2V on-board unit: circuit diagram', 26, weight='bold', color='#102a43')
    s.text(30, 70, 'Both OBUs are wired the same. OBU #2 also runs the SCADA gateway over USB. '
                   'Pin numbers come from firmware/v2v_obu/config.h.', 14, color='#486581')

    # ------------------------------------------------------------------ MCU
    X0, X1, Y0, Y1 = 720, 1040, 110, 1050
    s.box(X0, Y0, X1 - X0, Y1 - Y0, '#f5f9ff', '#1f3a5f', 10, 2.2)
    s.text(880, 142, 'STM32F103C8T6 Blue Pill', 17, 'middle', 'bold', '#102a43')
    s.text(880, 162, '3.3 V logic, 72 MHz', 12, 'middle', color='#486581')

    def pin_l(name, func, y, color):
        s.wire([(X0 - 30, y), (X0, y)], color)
        s.dot(X0 - 30, y, color)
        s.text(X0 + 10, y + 4, name, 13, weight='bold', mono=True)
        s.text(X0 + 62, y + 4, func, 12, color='#486581')

    def pin_r(name, func, y, color):
        s.wire([(X1, y), (X1 + 30, y)], color)
        s.dot(X1 + 30, y, color)
        s.text(X1 - 10, y + 4, name, 13, 'end', 'bold', mono=True)
        s.text(X1 - 62, y + 4, func, 12, 'end', color='#486581')

    # ------------------------------------------------------------------ radio (left, top)
    radio = [('SCK', P['SPI_SCK'], 'SPI1 SCK', 'spi'), ('MISO', P['SPI_MISO'], 'SPI1 MISO', 'spi'),
             ('MOSI', P['SPI_MOSI'], 'SPI1 MOSI', 'spi'), ('NSS', P['RF_NSS'], 'chip select', 'spi'),
             ('BUSY', P['RF_BUSY'], 'busy (in)', 'gpio'), ('DIO1', P['RF_DIO1'], 'IRQ (in)', 'gpio'),
             ('NRESET', P['RF_NRST'], 'reset (out)', 'gpio'), ('TXEN', P['RF_TXEN'], 'TX enable', 'gpio'),
             ('RXEN', P['RF_RXEN'], 'RX enable', 'gpio')]
    EX0, EX1 = 400, 600
    s.box(EX0, 170, EX1 - EX0, 350, '#ffffff', '#37474f')
    s.text(470, 196, 'E28-2G4M20SX', 15, 'middle', 'bold')
    s.text(470, 214, 'SX1281 + PA, 2.4 GHz', 11, 'middle', color='#486581')
    for i, (sig, pin, func, cls) in enumerate(radio):
        y = 200 + i * 36
        pin_l(pin, func, y, C[cls])
        s.wire([(EX1, y), (X0 - 30, y)], C[cls], arrow='gpio' if sig in ('BUSY', 'DIO1') else None)
        if sig in ('BUSY', 'DIO1'):  # inputs to the MCU: draw the arrow towards the MCU
            pass
        s.text(EX1 - 10, y + 4, sig, 13, 'end', 'bold', mono=True)
    # supply pins on the left of the module, decoupling right at VCC
    s.text(EX0 + 10, 264, 'VCC', 13, weight='bold', mono=True)
    s.text(EX0 + 10, 474, 'GND', 13, weight='bold', mono=True)
    s.wire([(EX0, 260), (200, 260)], C['v33'])
    s.flag(200, 260, '+3V3', C['v33'], 'left')
    for cx, lab in ((330, '470 µF'), (258, '100 nF')):
        s.dot(cx, 260, C['v33'])
        s.wire([(cx, 260), (cx, 300)], C['v33'])
        s.cap_v(cx, 300, lab)
        s.wire([(cx, 307), (cx, 322)], C['gnd'])
        s.gnd(cx, 322)
    s.wire([(EX0, 470), (372, 470)], C['gnd'])
    s.gnd(372, 470)
    s.antenna(500, 170)
    s.text(516, 132, 'ANT: 2.4 GHz antenna.', 12, weight='bold')
    s.text(516, 148, 'Fit it before power-on.', 12, color='#486581')
    s.box(28, 372, 330, 138, '#fff8e1', '#f9a825', 6, 1.4)
    for i, line in enumerate(['Radio module: wire by signal name.',
                              '⚠ Pin order: VERIFY on the Ebyte datasheet',
                              '   or silkscreen (docs/verified.md #1).',
                              '⚠ TXEN / RXEN: VERIFY the pins exist (#2).',
                              'Both capacitors right at the VCC pin.',
                              'Resets during TX: give the E28 its own',
                              'AMS1117-3.3 from the 5 V rail.']):
        s.text(40, 394 + i * 17, line, 12, weight='bold' if i == 0 else 'normal', color='#5d4037')

    # ------------------------------------------------------------------ power chain (left, bottom)
    RY = 625
    s.text(30, 568, 'Power chain', 15, weight='bold', color='#102a43')
    s.wire([(22, RY), (68, RY)], C['v5'], arrow='gpio')
    s.text(22, RY - 24, 'USB-C', 12, weight='bold', color=C['v5'])
    s.text(22, RY - 10, '5 V in', 12, weight='bold', color=C['v5'])
    s.text(22, RY + 20, 'charge', 11, color='#486581')
    s.text(22, RY + 34, 'only', 11, color='#486581')
    s.box(70, 590, 130, 80)
    s.text(135, 620, 'TP4056', 14, 'middle', 'bold')
    s.text(135, 637, 'charger 1 A', 11, 'middle', color='#486581')
    s.text(135, 652, 'B+   B−', 10, 'middle', color='#486581', mono=True)
    s.text(196, RY - 6, 'OUT+', 9, 'end', color='#486581', mono=True)
    # battery below the charger
    s.wire([(110, 670), (110, 790), (126, 790)], C['vbat'])
    s.wire([(126, 774), (126, 806)], '#263238', 3)
    s.wire([(138, 781), (138, 799)], '#263238', 3)
    s.wire([(138, 790), (170, 790), (170, 670)], C['gnd'])
    s.text(118, 770, '+', 13, 'middle', 'bold')
    s.text(30, 834, '18650 Li-ion', 12, weight='bold')
    s.text(30, 850, '3.7 V, 2000 mAh', 11, color='#486581')
    s.text(30, 866, 'in holder', 11, color='#486581')
    # OUT− to ground
    s.wire([(200, 655), (214, 655)], C['gnd'])
    s.gnd(214, 655)
    s.text(196, 652, 'OUT−', 9, 'end', color='#486581', mono=True)
    # switch
    s.wire([(200, RY), (228, RY)], C['vbat'])
    s.dot(230, RY, '#263238', 3)
    s.dot(262, RY, '#263238', 3)
    s.wire([(231, RY), (258, RY - 15)], '#263238', 2)
    s.text(246, RY - 22, 'SW1', 11, 'middle', 'bold')
    s.wire([(262, RY), (300, RY)], C['vbat'])
    s.dot(282, RY, C['vbat'])
    # boost and 5 V regulator
    s.box(300, 590, 110, 80)
    s.text(355, 616, 'MT3608', 14, 'middle', 'bold')
    s.text(355, 633, 'boost 7.0 V', 11, 'middle', color='#486581')
    s.text(355, 648, 'set with no load', 10, 'middle', color='#486581')
    s.wire([(355, 670), (355, 678)], C['gnd'])
    s.gnd(355, 678)
    s.wire([(410, RY), (450, RY)], C['vbat'])
    s.text(430, RY - 8, '7.0 V', 11, 'middle', 'bold', C['vbat'])
    s.box(450, 590, 110, 80)
    s.text(505, 616, 'AMS1117-5.0', 13, 'middle', 'bold')
    s.text(505, 633, 'regulator', 11, 'middle', color='#486581')
    s.text(505, 648, 'needs ≥ 6.5 V in', 10, 'middle', color='#486581')
    s.wire([(505, 670), (505, 678)], C['gnd'])
    s.gnd(505, 678)
    s.wire([(560, RY), (X0 - 30, RY)], C['v5'])
    s.text(592, RY - 8, '5.0 V', 11, 'middle', 'bold', C['v5'])
    s.dot(640, RY, C['v5'])
    s.wire([(640, RY), (640, 584)], C['v5'])
    s.flag(640, 584, '+5V', C['v5'], 'up')
    pin_l('5V', 'supply in', RY, C['v5'])
    # 3.3 V output of the Blue Pill regulator
    pin_l('3V3', 'regulator out', 720, C['v33'])
    s.wire([(X0 - 30, 720), (660, 720)], C['v33'])
    s.flag(660, 720, '+3V3', C['v33'], 'left')
    s.text(600, 744, 'feeds E28, MPU-6050', 11, 'end', color='#486581')
    pin_l('GND', 'ground', 790, C['gnd'])
    s.wire([(X0 - 30, 790), (664, 790)], C['gnd'])
    s.gnd(664, 790)
    # battery divider into the ADC
    vb = P['VBAT']
    s.wire([(282, RY), (282, 720)], C['vbat'])
    s.res_v(282, 720, 790, 'R1 100 kΩ', C['vbat'])
    s.wire([(282, 790), (282, 880)], C['vbat'])
    s.dot(282, 880, C['gpio'])
    s.wire([(282, 880), (X0 - 30, 880)], C['gpio'])
    s.text(470, 872, 'VBAT ÷ 2 into the ADC', 11, 'middle', color='#486581')
    s.res_v(282, 900, 970, 'R2 100 kΩ', C['vbat'])
    s.wire([(282, 880), (282, 900)], C['gpio'])
    s.wire([(282, 970), (282, 984)], C['gnd'])
    s.gnd(282, 984)
    pin_l(vb, 'ADC battery', 880, C['gpio'])
    s.box(28, 920, 220, 100, '#fff8e1', '#f9a825', 6, 1.4)
    for i, line in enumerate(['Set the MT3608 to 7.0 V', 'before connecting the load.',
                              'Do not charge while the',
                              'OBU is running.', '⚠ TP4056 OUT± pads: VERIFY (#5)']):
        s.text(40, 940 + i * 17, line, 12, color='#5d4037')

    # ------------------------------------------------------------------ right side modules
    RX0, RX1 = 1200, 1420

    def mod(y0, h, title, sub):
        s.box(RX0, y0, RX1 - RX0, h)
        s.text(1310, y0 + 20, title, 15, 'middle', 'bold')
        s.text(1310, y0 + 37, sub, 11, 'middle', color='#486581')

    def mpin_l(name, y):
        s.text(RX0 + 10, y + 4, name, 13, weight='bold', mono=True)

    def mpin_r(name, y):
        s.text(RX1 - 10, y + 4, name, 13, 'end', 'bold', mono=True)

    def note(x, y, lines, warn_first=False):
        for i, line in enumerate(lines):
            s.text(x, y + i * 17, line, 12, color='#5d4037' if line.startswith('⚠') else '#486581',
                   weight='bold' if (i == 0 and warn_first) else 'normal')

    # GPS (UART2)
    mod(170, 90, 'Neo-6M GPS', 'UART 9600 baud')
    pin_r(P['GPS_RX'], 'USART2 RX', 200, C['uart'])
    pin_r(P['GPS_TX'], 'USART2 TX', 236, C['uart'])
    s.wire([(RX0, 200), (X1 + 32, 200)], C['uart'], arrow='uart')
    s.wire([(X1 + 30, 236), (RX0 - 2, 236)], C['uart'], arrow='uart')
    mpin_l('TX', 200)
    mpin_l('RX', 236)
    mpin_r('VCC', 200)
    mpin_r('GND', 236)
    s.wire([(RX1, 200), (1452, 200)], C['v5'])
    s.flag(1452, 200, '+5V', C['v5'], 'right')
    s.wire([(RX1, 236), (1442, 236), (1442, 240)], C['gnd'])
    s.gnd(1442, 240)
    note(1510, 196, ['Antenna to the sky, at least', '10 cm from the radio antenna.',
                     '⚠ 5 V on VCC: VERIFY (#8)'])

    # IMU (I2C1)
    mod(296, 130, 'MPU-6050', 'I2C address 0x68')
    for nm, key, func, y in (('SCL', 'I2C_SCL', 'I2C1 SCL', 330), ('SDA', 'I2C_SDA', 'I2C1 SDA', 366),
                             ('INT', 'IMU_INT', 'IMU INT (opt.)', 402)):
        pin_r(P[key], func, y, C['i2c'] if nm != 'INT' else C['gpio'])
        s.wire([(X1 + 30, y), (RX0, y)], C['i2c'] if nm != 'INT' else C['gpio'])
        mpin_l(nm, y)
    mpin_r('VCC', 342)
    mpin_r('GND', 372)
    mpin_r('AD0', 402)
    s.wire([(RX1, 342), (1452, 342)], C['v33'])
    s.flag(1452, 342, '+3V3', C['v33'], 'right')
    s.wire([(RX1, 372), (1446, 372), (1446, 402), (RX1, 402)], C['gnd'])
    s.wire([(1446, 402), (1446, 410)], C['gnd'])
    s.gnd(1446, 410)
    note(1510, 340, ['Mount flat and rigid:', 'X to the front, Y left, Z up.',
                     'Module has I2C pull-ups.', 'AD0 to GND gives 0x68.'])

    # buzzer driver
    yb = 520
    pin_r(P['BUZZER'], 'buzzer', yb, C['gpio'])
    s.wire([(X1 + 30, yb), (1110, yb)], C['gpio'])
    s.res_h(1110, 1170, yb, '1 kΩ', C['gpio'])
    s.wire([(1170, yb), (1225, yb)], C['gpio'])
    s.add(f'<circle cx="1240" cy="{yb}" r="22" fill="#fff" stroke="#263238" stroke-width="1.6"/>')
    s.wire([(1228, yb - 13), (1228, yb + 13)], '#263238', 2.6)
    s.wire([(1228, yb - 6), (1250, yb - 18), (1250, 470)], C['gnd'])
    s.wire([(1228, yb + 6), (1250, yb + 18)], '#263238', 2, arrow='gpio')
    s.wire([(1250, yb + 18), (1250, 556)], C['gnd'])
    s.gnd(1250, 556)
    s.text(1276, yb + 22, 'Q1 BC547', 11, color='#37474f')
    s.wire([(1250, 470), (1300, 470)], C['gnd'])
    s.box(1300, 456, 60, 28, '#fff', '#263238', 4)
    s.text(1330, 474, 'BZ1', 11, 'middle', 'bold')
    s.text(1294, 466, '−', 13, 'end', 'bold')
    s.text(1368, 466, '+', 13, 'start', 'bold')
    s.wire([(1360, 470), (1404, 470)], C['v5'])
    s.flag(1404, 470, '+5V', C['v5'], 'right')
    s.text(1330, 449, 'Active buzzer 5 V', 11, 'middle', color='#486581')

    # LEDs
    for name, key, fill, label, y in (('LED red', 'LED_RED', '#e53935', 'Red: critical warning, SOS', 610),
                                      ('LED yellow', 'LED_YEL', '#fbc02d', 'Yellow: caution', 660),
                                      ('LED green', 'LED_GRN', '#43a047', 'Green: normal, GPS fix', 710)):
        pin_r(P[key], name, y, C['gpio'])
        s.wire([(X1 + 30, y), (1110, y)], C['gpio'])
        s.res_h(1110, 1170, y, '330 Ω', C['gpio'])
        s.wire([(1170, y), (1200, y)], C['gpio'])
        s.led(1200, y, fill)
        s.wire([(1230, y), (1252, y), (1252, y + 2)], C['gnd'])
        s.gnd(1252, y + 2)
        s.text(1290, y + 4, label, 12, color='#37474f')

    # push button
    yb2 = 768
    pin_r(P['BUTTON'], 'SOS button', yb2, C['gpio'])
    s.wire([(X1 + 30, yb2), (1200, yb2)], C['gpio'])
    s.dot(1202, yb2, '#263238', 3)
    s.dot(1236, yb2, '#263238', 3)
    s.wire([(1198, yb2 - 12), (1240, yb2 - 12)], '#263238', 2)
    s.wire([(1219, yb2 - 12), (1219, yb2 - 22)], '#263238', 2)
    s.wire([(1238, yb2), (1252, yb2), (1252, yb2 + 2)], C['gnd'])
    s.gnd(1252, yb2 + 2)
    s.text(1290, yb2 + 4, 'Push button: hold to cancel SOS.', 12, color='#37474f')
    s.text(1290, yb2 + 21, 'Internal pull-up, pressed = LOW.', 11, color='#486581')

    # debug UART1
    mod(830, 92, 'USB-TTL adapter', 'debug log, 115200 baud')
    pin_r(P['DBG_TX'], 'USART1 TX', 862, C['uart'])
    pin_r(P['DBG_RX'], 'USART1 RX', 898, C['uart'])
    s.wire([(X1 + 30, 862), (RX0 - 2, 862)], C['uart'], arrow='uart')
    s.wire([(RX0, 898), (X1 + 32, 898)], C['uart'], arrow='uart')
    mpin_l('RX', 862)
    mpin_l('TX', 898)
    mpin_r('GND', 880)
    s.wire([(RX1, 880), (1442, 880), (1442, 884)], C['gnd'])
    s.gnd(1442, 884)
    note(1510, 860, ['CP2102 / CH340, 3.3 V logic.', 'Optional: gateway debug output.'])

    # SWD programming
    mod(938, 86, 'ST-Link V2', 'SWD programming')
    pin_r(P['SWDIO'], 'SWDIO', 970, C['usb'])
    pin_r(P['SWCLK'], 'SWCLK', 1004, C['usb'])
    s.wire([(X1 + 30, 970), (RX0, 970)], C['usb'])
    s.wire([(X1 + 30, 1004), (RX0, 1004)], C['usb'])
    mpin_l('SWDIO', 970)
    mpin_l('SWCLK', 1004)
    mpin_r('3.3V', 970)
    mpin_r('GND', 1004)
    s.wire([(RX1, 970), (1452, 970)], C['v33'])
    s.flag(1452, 970, '+3V3', C['v33'], 'right')
    s.wire([(RX1, 1004), (1442, 1004), (1442, 1008)], C['gnd'])
    s.gnd(1442, 1008)
    note(1510, 966, ['Use the 4-pin SWD header on the', 'Blue Pill; wire by its labels.'])

    # USB
    s.wire([(880, Y1), (880, 1084)], C['usb'], 3, arrow='gpio')
    s.text(880, 1040, 'micro-USB (PA11 D−, PA12 D+)', 11, 'middle', color='#486581')
    s.text(896, 1080, 'Laptop: USB CDC. OBU #1 test output; OBU #2 Modbus RTU slave ID 1.', 12, 'start',
           'bold', '#37474f')

    # ------------------------------------------------------------------ legend and title block
    LY = 1120
    s.text(30, LY - 6, 'Wire colours', 13, weight='bold', color='#102a43')
    items = [('v5', '5 V rail'), ('v33', '3.3 V rail'), ('vbat', 'battery, 7 V'), ('gnd', 'ground'),
             ('spi', 'SPI'), ('uart', 'UART'), ('i2c', 'I2C'), ('gpio', 'GPIO, ADC'), ('usb', 'USB, SWD')]
    for i, (k, lab) in enumerate(items):
        x = 30 + (i % 5) * 132
        y = LY + 14 + (i // 5) * 24
        s.wire([(x, y), (x + 28, y)], C[k], 3)
        s.text(x + 36, y + 4, lab, 12, color='#37474f')
    s.text(30, LY + 76, 'Blue Pill silkscreen drops the P: PA5 is printed A5. All grounds are common.',
           12, color='#486581')
    s.box(1180, 1104, 552, 96, '#f5f7fa', '#9fb3c8', 6, 1.2)
    s.text(1196, 1128, 'V2V communication with SCADA: OBU #1 and OBU #2', 13, weight='bold', color='#102a43')
    s.text(1196, 1148, 'Source: docs/V2V_BUILD_GUIDE.md §S6 (power §S6.1, wiring §S6.8)', 12, color='#486581')
    s.text(1196, 1166, 'Drawn by tools/make_circuit.py from firmware/v2v_obu/config.h', 12, color='#486581')
    s.text(1196, 1184, '⚠ = check and record in docs/verified.md before wiring', 12, color='#5d4037')
    return s.render()


def main():
    svg = draw(read_pins())
    if '--check' in sys.argv:
        ok = OUT.exists() and OUT.read_text(encoding='utf8') == svg
        print('circuit diagram up to date' if ok else 'circuit diagram out of date: run tools/make_circuit.py')
        sys.exit(0 if ok else 1)
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(svg, encoding='utf8', newline='\n')
    print('wrote', OUT.relative_to(ROOT))


if __name__ == '__main__':
    main()
