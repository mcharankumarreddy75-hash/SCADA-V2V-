<template>
  <div class="vx">
    <div class="vx-h1">Vehicles</div>
    <p class="vx-sub">Everything each On-Board Unit reports in its 5-per-second V2V messages. Speed, direction and position come from GPS; acceleration and tilt from the motion sensor (IMU); signal values are measured by the gateway's radio.</p>

    <div v-if="!ownVs.length" class="vx-card"><div class="vx-empty"><v-icon icon="mdi-car-off" size="36"></v-icon>{{ !m ? 'Loading vehicle data…' : (online ? 'The gateway has not reported any vehicle yet.' : 'No data: the gateway is not connected.') }}</div></div>

    <div class="vx-grid">
      <div v-for="v in ownVs" :key="v.id" class="vx-card c6 vhx" :style="{ '--vc': vColor(v.id) }">
        <div class="vhx-head">
          <div class="vhx-ic"><v-icon icon="mdi-car-side" size="30"></v-icon></div>
          <div style="flex:1;min-width:0">
            <div class="vhx-name">{{ v.mine ? 'My vehicle · ' + v.plate : vName(v) }}</div>
            <div class="vx-faint" style="font-size:12.5px">{{ v.isGateway ? 'OBU with SCADA gateway (reports directly)' : 'Heard by the gateway over the V2V radio' }}</div>
          </div>
          <span class="vx-badge" :class="v.online && online ? 's-ok' : 's-crit'">{{ v.online && online ? 'Online' : 'Offline' }}</span>
        </div>

        <div class="vhx-big">
          <div class="vhx-gauge">
            <svg viewBox="0 0 160 96">
              <path v-for="s in segs" :key="s.c" :d="arc(s.a, s.b)" :stroke="s.c" class="vhx-g-seg"></path>
              <path :d="arc(0, Math.min(1, v.speed / 60))" :stroke="vHex(v.id)" class="vhx-g-val"></path>
              <text x="14" y="94" class="vhx-g-t">0</text><text x="146" y="94" class="vhx-g-t" text-anchor="end">60</text>
              <text x="80" y="78" class="vhx-g-n">{{ Math.round(v.speed) }}</text>
            </svg>
            <div class="vx-faint" style="text-align:center;margin-top:-4px">km/h <span class="vx-badge nodot s-info" style="padding:0 6px;font-size:10px">GPS</span></div>
          </div>
          <div class="vhx-compass">
            <svg viewBox="0 0 60 60"><circle cx="30" cy="30" r="27" fill="none" stroke="var(--border2)" stroke-width="2"></circle>
              <text x="30" y="11" text-anchor="middle">N</text>
              <g :style="{ transform: 'rotate(' + v.heading + 'deg)', transformOrigin: '30px 30px', transition: 'transform .4s' }"><path d="M30 13 L37 38 L30 33 L23 38 Z" :fill="vHex(v.id)"></path></g></svg>
            <div><div class="vhx-v2">{{ v.dir }}</div><div class="vx-faint">{{ fx(v.heading, 0) }}° from north</div></div>
          </div>
        </div>

        <div v-if="v.events.length" class="vhx-chips"><span v-for="e in v.events" :key="e.text" class="vx-badge" :class="'s-' + {danger:'crit',warn:'warn',info:'info'}[e.sev]">{{ e.text }}</span></div>

        <div class="vhx-cols">
          <div>
            <div class="vhx-sec">Position & GPS</div>
            <div class="vx-kv">
              <div>Latitude</div><div>{{ v.gpsValid ? v.lat.toFixed(6) : '—' }}</div>
              <div>Longitude</div><div>{{ v.gpsValid ? v.lon.toFixed(6) : '—' }}</div>
              <div>GPS fix</div><div :class="v.gpsValid ? 't-ok' : 't-warn'">{{ v.gpsValid ? 'Valid' : 'No fix' }}</div>
              <div>Satellites</div><div>{{ v.sats }}</div>
              <div><span class="vx-tip" data-tip="Horizontal dilution of precision. 1 = excellent, above 5 = poor.">HDOP</span></div><div>{{ v.hdop }}</div>
            </div>
          </div>
          <div>
            <div class="vhx-sec">Motion (IMU) & power</div>
            <div class="vx-kv">
              <div><span class="vx-tip" data-tip="Forward acceleration. Negative values mean braking.">Acceleration</span></div><div :class="v.hardBrake ? 't-warn' : ''">{{ fx(v.accel, 2, ' m/s²') }}</div>
              <div>Roll</div><div>{{ v.roll }}°</div>
              <div>Pitch</div><div>{{ v.pitch }}°</div>
              <div>Battery</div><div><div class="vhx-bat"><i :style="{ width: Math.min(100, v.battery) + '%', background: v.lowBattery ? 'var(--crit)' : 'var(--ok)' }"></i></div>{{ v.battery }}%</div>
              <div>Low battery</div><div :class="v.lowBattery ? 't-crit' : ''">{{ v.lowBattery ? 'Yes' : 'No' }}</div>
            </div>
          </div>
          <div>
            <div class="vhx-sec">Radio link</div>
            <div v-if="v.isGateway" class="vx-faint" style="font-size:13px;padding:6px 0">This is the gateway's own vehicle, so it has no received-signal values. See the other vehicle's card.</div>
            <div v-else class="vx-kv">
              <div><span class="vx-tip" data-tip="Received signal strength. Closer to 0 is stronger; below about -100 dBm is weak.">RSSI</span></div><div>{{ v.rssi }} dBm</div>
              <div><span class="vx-tip" data-tip="Signal-to-noise ratio of the last packet.">SNR</span></div><div>{{ fx(v.snr, 1, ' dB') }}</div>
              <div><span class="vx-tip" data-tip="Packet delivery ratio: share of expected messages received.">PDR</span></div><div>{{ fx(v.pdr, 1, '%') }}</div>
              <div>Last heard</div><div :class="v.ageMs > 1000 ? 't-warn' : ''">{{ v.ageMs }} ms ago</div>
              <div>Distance</div><div>{{ fx(v.distance, 1, ' m') }}</div>
            </div>
          </div>
        </div>

        <div class="vhx-charts">
          <div v-for="c in charts(v.id)" :key="c.k" class="vhx-chart">
            <div class="vhx-ct"><span>{{ c.t }}</span><b class="vx-num">{{ c.now }}</b></div>
            <svg v-if="c.d" viewBox="0 0 300 70" preserveAspectRatio="none" class="vx-chart" style="height:70px">
              <line class="gl" x1="0" x2="300" y1="1" y2="1"></line><line class="gl" x1="0" x2="300" y1="35" y2="35"></line><line class="gl" x1="0" x2="300" y1="69" y2="69"></line>
              <line v-if="c.zero !== null" x1="0" x2="300" :y1="c.zero" :y2="c.zero" stroke="var(--faint)" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"></line>
              <path :d="c.d" fill="none" :stroke="vHex(v.id)" stroke-width="2" vector-effect="non-scaling-stroke"></path>
            </svg>
            <div v-else class="vx-faint" style="font-size:12px;height:70px;display:grid;place-items:center">Collecting live data…</div>
            <div class="vhx-cr vx-faint"><span>{{ c.d ? 'scale ' + c.lo + ' … ' + c.hi : '' }}</span><span>last {{ span }}</span></div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  data () { return { segs: [{ a: 0, b: 40 / 60, c: '#7d858f' }, { a: 40 / 60, b: 50 / 60, c: '#d9a520' }, { a: 50 / 60, b: 1, c: '#c8382f' }] } },
  computed: {
    span () {
      if (!this.h || this.h.t.length < 2) return '—'
      const s = Math.round((this.h.t[this.h.t.length - 1] - this.h.t[0]) / 1000)
      return s < 120 ? s + ' s' : Math.round(s / 60) + ' min'
    }
  },
  methods: {
    charts (id) {
      const hv = this.h && this.h.v && this.h.v[id]
      const mk = (k, t, arr, unit, zeroLine) => {
        if (!arr || arr.filter((x) => x !== null).length < 2) return { k, t, d: '', now: '—', lo: '', hi: '', zero: null }
        let [lo, hi] = this.range([arr], 0.15)
        if (k === 'spd') lo = 0
        const last = [...arr].reverse().find((x) => x !== null)
        const zero = zeroLine && lo < 0 && hi > 0 ? 70 - ((0 - lo) / (hi - lo)) * 70 : null
        return { k, t, d: this.spark(arr, 300, 70, lo, hi), now: this.fx(last, k === 'spd' ? 0 : 2, unit), lo: this.fx(lo, 1), hi: this.fx(hi, 1), zero }
      }
      // S12.5: acceleration chart covers the last 60 s (history samples are 2 s apart)
      const acc60 = hv && hv.acc ? hv.acc.slice(-30) : null
      return [mk('spd', 'Speed', hv && hv.spd, ' km/h', false), mk('acc', 'Acceleration, last 60 s (− = braking)', acc60, ' m/s²', true)]
    },
    // half-circle gauge 0..60 km/h (S12.5); f in 0..1
    arc (a, b) {
      if (b <= a) return ''
      const pt = (f) => { const t = Math.PI * (1 - f); return (80 + 62 * Math.cos(t)).toFixed(1) + ' ' + (84 - 62 * Math.sin(t)).toFixed(1) }
      return 'M' + pt(a) + ' A62 62 0 0 1 ' + pt(b)
    }
  }
}
</script>

<style>
.vhx { padding: 18px; border-top: 3px solid var(--vc); }
.vhx-head { display: flex; align-items: center; gap: 14px; }
.vhx-ic { width: 52px; height: 52px; border-radius: 14px; display: grid; place-items: center; color: var(--vc); background: color-mix(in srgb, var(--vc) 16%, transparent); }
.vhx-name { font-size: 19px; font-weight: 750; }
.vhx-big { display: flex; gap: 28px; align-items: center; margin: 16px 0 6px; flex-wrap: wrap; }
.vhx-v { font-size: 44px; font-weight: 800; line-height: 1; }
.vhx-v small { font-size: 15px; color: var(--muted); font-weight: 600; margin-left: 4px; }
.vhx-v2 { font-size: 18px; font-weight: 700; }
.vhx-gauge { width: 170px; }
.vhx-gauge svg { width: 100%; display: block; }
.vhx-g-seg { fill: none; stroke-width: 4; opacity: .55; }
.vhx-g-val { fill: none; stroke-width: 12; stroke-linecap: round; transition: d .4s; }
.vhx-g-t { fill: var(--faint); font: 600 10px var(--font); }
.vhx-g-n { fill: var(--text); font: 800 34px var(--font); text-anchor: middle; }
.vhx-compass { display: flex; gap: 12px; align-items: center; }
.vhx-compass svg { width: 62px; height: 62px; }
.vhx-compass text { fill: var(--muted); font-size: 8px; font-weight: 700; }
.vhx-chips { display: flex; gap: 6px; flex-wrap: wrap; margin: 6px 0; }
.vhx-cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 18px; margin-top: 12px; }
@media (max-width: 1500px) { .vhx-cols { grid-template-columns: 1fr 1fr; } }
@media (max-width: 700px) { .vhx-cols { grid-template-columns: 1fr; } }
.vhx-sec { font-size: 11.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--faint); margin-bottom: 4px; }
.vhx-bat { display: inline-block; width: 60px; height: 7px; border-radius: 4px; background: var(--border); margin-right: 8px; vertical-align: middle; overflow: hidden; }
.vhx-bat i { display: block; height: 100%; border-radius: 4px; }
.vhx-charts { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 16px; }
@media (max-width: 700px) { .vhx-charts { grid-template-columns: 1fr; } }
.vhx-chart { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 10px 12px; }
.vhx-ct { display: flex; justify-content: space-between; font-size: 12.5px; color: var(--muted); margin-bottom: 6px; }
.vhx-ct b { color: var(--text); }
.vhx-cr { display: flex; justify-content: space-between; font-size: 11px; margin-top: 2px; }
</style>
