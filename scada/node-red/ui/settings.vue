<template>
  <div class="vx">
    <div class="vx-h1">Settings</div>
    <p class="vx-sub">Display preferences are saved in this browser. System and safety settings are read-only here: they come from the SCADA start-up configuration and the OBU firmware.</p>

    <div class="vx-grid">
      <div class="vx-card c6">
        <div class="vx-card-h"><v-icon icon="mdi-palette-outline"></v-icon>Display</div>
        <div class="vx-card-b">
          <div class="stx-row"><div><b>Theme</b><div class="vx-faint">Dark suits a control room; light suits daylight and printing.</div></div>
            <div class="vx-seg"><button :class="{ on: theme === 'dark' }" @click="setTheme('dark')">Dark</button><button :class="{ on: theme === 'light' }" @click="setTheme('light')">Light</button></div></div>
          <div class="stx-row"><div><b>Compact sidebar</b><div class="vx-faint">Show icons only in the menu.</div></div>
            <button class="vx-switch" :class="{ on: collapsed }" @click="setPref('v2v-collapsed', collapsed ? '0' : '1')" aria-label="Compact sidebar"></button></div>
          <div class="stx-row"><div><b>Pop-up alarm notices</b><div class="vx-faint">Corner pop-ups for HIGH and CRITICAL alarms.</div></div>
            <button class="vx-switch" :class="{ on: popups }" @click="setPref('v2v-popups', popups ? 'off' : 'on')" aria-label="Pop-up notices"></button></div>
          <div class="stx-row"><div><b>Default map view</b><div class="vx-faint">Base layer for the Overview and Live Map.</div></div>
            <div class="vx-seg"><button v-for="l in ['Satellite', 'Streets', 'Dark']" :key="l" :class="{ on: layer === l }" @click="setPref('v2v-maplayer', l)">{{ l }}</button></div></div>
          <div class="stx-row"><div><b>Driver View vehicle</b><div class="vx-faint">Which vehicle the Driver View shows.</div></div>
            <div class="vx-seg"><button v-for="id in [1, 2]" :key="id" :class="{ on: driver === id }" @click="setPref('v2v-driver', String(id))">Vehicle {{ id }}</button></div></div>
        </div>
      </div>

      <div class="vx-card c6">
        <div class="vx-card-h"><v-icon icon="mdi-lan"></v-icon>Connection <div class="vx-right vx-faint">set when SCADA starts</div></div>
        <div class="vx-card-b">
          <div class="vx-kv">
            <div>Data source</div><div>{{ m ? (m.source.mode === 'SIM' ? 'Gateway simulator (V2V_SOURCE=SIM)' : 'Real gateway (V2V_SOURCE=GATEWAY)') : '—' }}</div>
            <div>{{ m && m.source.mode === 'SIM' ? 'Simulator address' : 'Serial port' }}</div><div>{{ m ? (m.source.mode === 'SIM' ? '127.0.0.1:5020 (Modbus TCP)' : m.source.port + ' (Modbus RTU)') : '—' }}</div>
            <div>Serial settings</div><div>115200 baud, 8N1</div>
            <div>Modbus slave ID</div><div>1</div>
            <div>Polling</div><div>registers 0–109 every 250 ms</div>
            <div>Command registers</div><div>100–103 (FC16)</div>
            <div>Historian</div><div>SQLite, scada/historian/v2v.db</div>
            <div>Gateway firmware</div><div>{{ m && m.gateway ? 'v' + (m.gateway.fw / 100).toFixed(2) : '—' }}</div>
          </div>
          <p class="vx-faint" style="font-size:12.5px;margin:10px 0 0">Real gateway: <code>scada\start_scada.bat COMx</code> (default). Simulator: <code>scada\start_scada.bat --sim</code>.</p>
        </div>
      </div>

      <div class="vx-card c12">
        <div class="vx-card-h"><v-icon icon="mdi-shield-car"></v-icon>Safety thresholds <div class="vx-right vx-faint">read from firmware/v2v_obu/config.h · change there and re-flash the OBUs</div></div>
        <div class="vx-card-b stx-th">
          <div v-for="t in thresholds" :key="t.k" class="stx-th-i">
            <div class="vx-faint" style="font-size:12px">{{ t.f }}</div>
            <div class="stx-th-v vx-num">{{ t.v }}</div>
            <div style="font-size:12.5px">{{ t.d }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  data () { return { cfg: V2V_CONFIG, theme: 'dark', collapsed: false, popups: true, layer: 'Satellite', driver: 2 } },
  mounted () { this.read() },
  computed: {
    thresholds () {
      const c = this.cfg
      return [
        { k: 'c', f: 'Collision warning', v: c.TTC_CAUTION_S + ' s', d: 'Caution when time to collision is below this' },
        { k: 'cr', f: 'Collision warning', v: c.TTC_CRITICAL_S + ' s', d: 'Critical (brake now) below this' },
        { k: 'hb', f: 'Emergency braking', v: c.HARD_BRAKE_MS2 + ' m/s²', d: 'Deceleration for ' + c.HARD_BRAKE_TIME_MS + ' ms triggers a brake alert' },
        { k: 'cg', f: 'Crash detection', v: c.CRASH_G + ' g', d: 'Impact that starts an SOS' },
        { k: 'ro', f: 'Rollover detection', v: c.ROLLOVER_DEG + '°', d: 'Tilt held for ' + c.ROLLOVER_TIME_MS + ' ms starts an SOS' },
        { k: 'ph', f: 'Pothole (experimental)', v: c.POTHOLE_G + ' g', d: 'Vertical shock reported as a hazard' }
      ]
    }
  },
  methods: {
    read () {
      this.theme = localStorage.getItem('v2v-theme') === 'light' ? 'light' : 'dark'
      this.collapsed = localStorage.getItem('v2v-collapsed') === '1'
      this.popups = localStorage.getItem('v2v-popups') !== 'off'
      this.layer = localStorage.getItem('v2v-maplayer') || 'Satellite'
      this.driver = Number(localStorage.getItem('v2v-driver') || 2)
    },
    setPref (k, v) {
      localStorage.setItem(k, v)
      document.documentElement.classList.toggle('v2v-nopop', localStorage.getItem('v2v-popups') === 'off')
      window.dispatchEvent(new Event('v2v-prefs'))
      this.read()
    },
    setTheme (t) { this.setPref('v2v-theme', t) }
  }
}
</script>

<style>
.stx-row { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 12px 0; border-bottom: 1px solid var(--border); }
.stx-row:last-child { border-bottom: 0; }
.stx-row .vx-faint { font-size: 12.5px; }
.stx-th { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 12px; }
.stx-th-i { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; }
.stx-th-v { font-size: 24px; font-weight: 800; margin: 2px 0; }
.vx code { background: var(--panel2); border: 1px solid var(--border); border-radius: 5px; padding: 0 5px; font-size: 12px; }
</style>
