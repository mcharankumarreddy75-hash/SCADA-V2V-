<template>
  <div class="vx abx">
    <div class="vx-card abx-hero">
      <div>
        <div class="abx-k">Final-year engineering project</div>
        <div class="abx-t">Vehicle-to-Vehicle Communication System <span>for Indian Roads</span></div>
        <p>A low-cost prototype where vehicles exchange their position, speed, direction and safety events <b>directly over radio</b>, with no mobile network or cloud. Each vehicle warns its driver with a buzzer and LEDs; this SCADA station monitors the vehicles, records events and can send commands to them.</p>
        <div class="vx-banner warn" style="margin:12px 0 0"><v-icon icon="mdi-school-outline"></v-icon><div><b>Educational prototype, not a certified safety device.</b> Only features marked Implemented are claimed as working.</div></div>
      </div>
    </div>

    <div class="vx-grid" style="margin-top:16px">
      <div class="vx-card c6"><div class="vx-card-h"><v-icon icon="mdi-road-variant"></v-icon>Why: Indian road conditions</div>
        <div class="vx-card-b"><ul class="abx-ul">
          <li>High accident rates, often rear-end crashes from late reaction to braking.</li>
          <li>Blind curves, fog and night driving hide the vehicle ahead.</li>
          <li>Accidents reported late; mobile network dead zones on highways.</li>
          <li>Commercial connected-vehicle systems (DSRC / C-V2X) are too expensive for most vehicles.</li>
        </ul></div></div>
      <div class="vx-card c6"><div class="vx-card-h"><v-icon icon="mdi-bullseye-arrow"></v-icon>Project objectives</div>
        <div class="vx-card-b"><ol class="abx-ul">
          <li>Exchange real-time vehicle information.</li><li>Detect potential collision situations.</li><li>Alert drivers during emergency braking.</li>
          <li>Share accident and road-hazard information.</li><li>Demonstrate a scalable V2V communication prototype.</li>
          <li>Monitor communication between participating vehicles.</li><li>Provide a clear interface for vehicle information and safety events.</li>
        </ol></div></div>
    </div>

    <div class="vx-card" style="margin-top:16px">
      <div class="vx-card-h"><v-icon icon="mdi-format-list-checks"></v-icon>Feature status
        <div class="vx-right"><span v-for="(t, k) in label" :key="k" class="vx-badge" :class="'s-' + cls[k]">{{ t }}</span></div></div>
      <div class="vx-card-b vx-scroll">
        <template v-for="grp in features" :key="grp.name">
          <div class="abx-gh">{{ grp.name }}</div>
          <table class="vx-table" style="margin-bottom:10px">
            <tr v-for="f in grp.rows" :key="f[0]">
              <td style="width:26%"><b>{{ f[0] }}</b></td>
              <td style="width:16%"><span class="vx-badge" :class="'s-' + cls[f[1]]">{{ label[f[1]] }}</span></td>
              <td class="vx-muted">{{ f[2] }}</td>
            </tr>
          </table>
        </template>
        <div class="vx-banner" style="border-color:var(--border2);color:var(--muted);margin:6px 0 0"><v-icon icon="mdi-test-tube"></v-icon><div><b>Testing status:</b> the safety logic (packet, CRC, distance, neighbours, collision/braking/crash rules) passes the PC unit tests, and the SCADA is tested against the gateway simulator. Two-vehicle field results (spec S14) are not recorded yet; the graphs in docs/results/sample are synthetic test data.</div></div>
      </div>
    </div>

    <div class="vx-card" style="margin-top:16px">
      <div class="vx-card-h"><v-icon icon="mdi-sitemap-outline"></v-icon>System architecture (actual hardware)</div>
      <div class="vx-card-b">
        <div class="abx-arch">
          <div class="abx-box"><div class="abx-bt"><v-icon icon="mdi-car-side" size="18"></v-icon>Vehicle A · OBU #1</div>
            <ul><li>STM32F103 "Blue Pill" controller</li><li>Neo-6M GPS</li><li>E28-2G4M20SX radio (SX1281, 2.4 GHz LoRa)</li><li>MPU-6050 motion sensor</li><li>Buzzer, red/yellow/green LEDs, button</li><li>18650 battery power</li></ul></div>
          <div class="abx-arr"><v-icon icon="mdi-swap-horizontal-bold" size="30"></v-icon><div>2.4 GHz direct radio<br>5 status messages/s<br>+ instant event alerts</div></div>
          <div class="abx-box"><div class="abx-bt"><v-icon icon="mdi-car-side" size="18"></v-icon>Vehicle B · OBU #2 + gateway</div>
            <ul><li>Same hardware as OBU #1</li><li>Modbus RTU slave over USB</li><li>Reports itself and every vehicle it hears</li></ul></div>
          <div class="abx-arr"><v-icon icon="mdi-arrow-right-bold" size="30"></v-icon><div>USB cable<br>Modbus RTU<br>read 4×/s</div></div>
          <div class="abx-box"><div class="abx-bt"><v-icon icon="mdi-monitor-dashboard" size="18"></v-icon>SCADA laptop</div>
            <ul><li>Node-RED + this dashboard</li><li>Live map, alarms, commands</li><li>SQLite historian + CSV export</li></ul></div>
        </div>
        <p class="vx-faint" style="font-size:12.5px;margin:12px 0 0">Local driver interface: buzzer and three LEDs (no screen; an OLED display is optional future work; the Driver View page shows what one could display). An early concept mentioned ESP32 / ESP-NOW / SX1278; this build uses the STM32 + SX1281 hardware above.</p>
      </div>
    </div>

    <div class="vx-grid" style="margin-top:16px">
      <div class="vx-card c8"><div class="vx-card-h"><v-icon icon="mdi-transit-connection-variant"></v-icon>How it works: system workflow</div>
        <div class="vx-card-b">
          <div v-for="(s, i) in workflow" :key="i" class="abx-step"><span class="abx-n">{{ i + 1 }}</span><div><b>{{ s[0] }}</b><div class="vx-muted" style="font-size:13px">{{ s[1] }}</div></div></div>
        </div></div>
      <div class="vx-card c4"><div class="vx-card-h"><v-icon icon="mdi-telescope"></v-icon>Future scope</div>
        <div class="vx-card-b"><ul class="abx-ul">
          <li>Vehicle-to-Infrastructure (V2I), e.g. roadside units at blind curves and junctions.</li><li>AI-based collision prediction.</li>
          <li>5G-enabled V2X communication.</li><li>Smart traffic signal integration.</li><li>Cloud analytics for road safety.</li>
        </ul>
        <div class="abx-gh" style="margin-top:14px">Reading the values</div>
        <div class="vx-kv">
          <div>Measured</div><div style="text-align:left;font-weight:500">GPS, IMU and radio readings from the vehicles</div>
          <div>Calculated</div><div style="text-align:left;font-weight:500">distance, time to collision, warning level (by the OBU)</div>
          <div>Simulated</div><div style="text-align:left;font-weight:500">only if a board is flashed with firmware SIM_MODE; shown as SIM in the header</div>
        </div></div></div>
    </div>
  </div>
</template>

<script>
export default {
  data () {
    return {
      label: { implemented: 'Implemented', experimental: 'Experimental', partial: 'Partially implemented', planned: 'Planned', unsupported: 'Not supported' },
      cls: { implemented: 'ok', experimental: 'warn', partial: 'info', planned: 'unk', unsupported: 'crit' },
      features: [
        { name: 'Core features', rows: [
          ['Vehicle location sharing', 'implemented', 'Each vehicle broadcasts its GPS position 5 times a second in a 32-byte Basic Safety Message, protected by CRC-16 and a sequence number.'],
          ['Vehicle speed sharing', 'implemented', 'GPS speed is in every Basic Safety Message.'],
          ['Vehicle direction sharing', 'implemented', 'GPS course (heading) is in every Basic Safety Message.'],
          ['Collision warning (FCW)', 'implemented', 'Each OBU computes distance and time to collision to every vehicle ahead, 20 times a second. Two levels: Caution and Critical (buzzer + LEDs, alarm on SCADA).'],
          ['Emergency braking alert (EEBL)', 'implemented', 'The motion sensor detects hard braking; the OBU broadcasts a brake alert 3 times and vehicles behind it beep.']
        ] },
        { name: 'Advanced features', rows: [
          ['Accident detection (accelerometer)', 'implemented', 'A confirmed high-g impact (crash) or a large tilt held for 1 s (rollover) sends an SOS with GPS location every second. Tested with unit tests and simulated crashes only.'],
          ['Pothole reporting', 'experimental', 'A vertical shock sends a HAZARD message with the GPS position; SCADA merges reports within 10 m on the map. Threshold not yet calibrated on a real road.'],
          ['Blind curve warning', 'planned', 'The radio reaches beyond line of sight, but there is no curve-specific logic; the collision warning only looks in a narrow cone straight ahead.'],
          ['Wrong-way vehicle detection', 'planned', 'Heading is already shared, but no wrong-way rule exists in the firmware yet.'],
          ['Emergency vehicle priority alerts', 'unsupported', 'No emergency-vehicle message type; adding one needs a packet-specification change.']
        ] },
        { name: 'Monitoring and system', rows: [
          ['SCADA live map, vehicle data, alarms', 'implemented', 'Node-RED polls the gateway 4 times a second over Modbus RTU and raises alarms on safety events.'],
          ['SCADA commands to vehicles', 'implemented', 'Hazard alert, speed advisory, clear SOS, buzzer test and ping, relayed over the V2V radio; vehicles reply with an ACK.'],
          ['Event and telemetry recording', 'implemented', 'SQLite historian: telemetry once per second per vehicle, every alarm with time, location and acknowledgement; CSV export.'],
          ['Vehicle owner accounts and Family SOS', 'implemented', 'Owners register with their vehicle number and OBU unit and see their own vehicle; other vehicles appear without details (number on click). A crash or rollover writes an in-app emergency message with a Google Maps link for up to two family numbers (Family SOS inbox on the start page). No SMS is sent. Tested on the PC only.'],
          ['Battery monitoring', 'implemented', 'Battery level shared as a percentage with a low-battery flag.'],
          ['Indoor simulation mode', 'implemented', 'Firmware SIM_MODE (simulated GPS) for indoor tests. The SCADA itself runs on live hardware only.'],
          ['Radio ranging, dead-reckoning, encryption', 'planned', 'Optional extras (SX1281 time-of-flight ranging, IMU dead-reckoning, message encryption). Not built.']
        ] }
      ],
      workflow: [
        ['Read GPS coordinates', 'OBU: Neo-6M GPS at 5 updates per second.'],
        ['Get speed and direction', 'OBU: from the GPS; braking and impacts from the motion sensor.'],
        ['Prepare vehicle status', 'OBU: 32-byte message with position, speed, heading and flags.'],
        ['Broadcast wirelessly', 'OBU: SX1281 radio every 200 ms, plus 3 quick copies for urgent events.'],
        ['Receive from nearby vehicles', 'OBU: the radio listens between its own transmissions.'],
        ['Validate packets', 'OBU: start byte, length, CRC-16, sequence number and freshness checks.'],
        ['Identify nearby vehicles', 'OBU: neighbour table (up to 3), removed after 1.5 s of silence.'],
        ['Calculate distance', 'OBU: great-circle distance between the two GPS positions.'],
        ['Evaluate collision risk', 'OBU: other vehicle ahead and same direction? Then time to collision.'],
        ['Trigger a warning', 'OBU: buzzer and LED pattern for Caution, Critical, braking, hazard or SOS.'],
        ['Display information', 'OBU: LEDs and buzzer; gateway sends everything to this SCADA.'],
        ['Record events', 'SCADA: alarms and telemetry stored in SQLite; CSV export.']
      ]
    }
  }
}
</script>

<style>
.abx-hero { padding: 22px 24px; background: var(--panel); border-bottom: 1px solid var(--border); }
.abx-k { font-size: 12px; font-weight: 700; letter-spacing: .1em; text-transform: uppercase; color: var(--cyan); }
.abx-t { font-size: 26px; font-weight: 800; margin: 4px 0 8px; }
.abx-t span { color: var(--accent); }
.abx-hero p { margin: 0; max-width: 980px; color: var(--muted); font-size: 14.5px; line-height: 1.6; }
.abx-hero p b { color: var(--text); }
.abx-ul { margin: 0; padding-left: 20px; line-height: 1.75; color: var(--muted); }
.abx-gh { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .07em; color: var(--faint); margin: 8px 0 4px; }
.abx-arch { display: flex; gap: 10px; align-items: stretch; flex-wrap: wrap; }
.abx-box { flex: 1 1 220px; background: var(--panel2); border: 1px solid var(--border); border-top: 3px solid var(--accent); border-radius: 12px; padding: 12px 14px; }
.abx-box ul { margin: 6px 0 0; padding-left: 18px; color: var(--muted); font-size: 13px; line-height: 1.7; }
.abx-bt { font-weight: 700; display: flex; align-items: center; gap: 8px; }
.abx-arr { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 120px; color: var(--cyan); text-align: center; }
.abx-arr div { font-size: 11.5px; color: var(--muted); margin-top: 4px; }
.abx-step { display: flex; gap: 12px; align-items: flex-start; padding: 8px 0; border-bottom: 1px solid var(--border); }
.abx-step:last-child { border-bottom: 0; }
.abx-n { width: 26px; height: 26px; border-radius: 50%; background: color-mix(in srgb, var(--accent) 20%, transparent); color: var(--accent); font-weight: 800; font-size: 12.5px; display: grid; place-items: center; flex: none; }
</style>
