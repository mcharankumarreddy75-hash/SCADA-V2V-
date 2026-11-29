<template>
  <div ref="root" class="hud" :class="'t-' + view.tone">
    <!-- top bar -->
    <div class="hud-bar">
      <div class="hud-seg">
        <span class="hud-seg-l">Driving</span>
        <button v-for="id in ids" :key="id" :class="{ on: me === id }" @click="pick(id)">
          <i :style="{ background: vHex(id) }"></i>Vehicle {{ id }}
        </button>
      </div>
      <div class="hud-ind">
        <span :class="gpsOk ? 'ok' : 'bad'" :title="gpsOk ? 'GPS fix' : 'No GPS fix'"><v-icon icon="mdi-crosshairs-gps" size="18"></v-icon>GPS</span>
        <span :class="linkOk ? 'ok' : 'bad'" :title="linkOk ? 'Other vehicle heard over the V2V radio' : 'No other vehicle heard'"><v-icon icon="mdi-access-point-network" size="18"></v-icon>V2V</span>
        <span :class="online ? 'ok' : 'bad'" :title="online ? 'Live data' : 'No live data'"><v-icon icon="mdi-lan-connect" size="18"></v-icon>DATA</span>
        <span v-if="m && m.source.kind !== 'live'" class="sim" :title="m.source.detail">SIMULATION</span>
        <button class="hud-btn" :class="{ on: sound }" @click="toggleSound" :title="sound ? 'Warning sounds on' : 'Warning sounds off'">
          <v-icon :icon="sound ? 'mdi-volume-high' : 'mdi-volume-off'" size="19"></v-icon></button>
        <button class="hud-btn" @click="fullscreen" title="Full screen"><v-icon :icon="isFull ? 'mdi-fullscreen-exit' : 'mdi-fullscreen'" size="20"></v-icon></button>
      </div>
    </div>

    <!-- main alert -->
    <div class="hud-alert">
      <v-icon :icon="view.icon" class="hud-alert-ic"></v-icon>
      <div>
        <div class="hud-word">{{ view.word }}</div>
        <div class="hud-sub">{{ view.sub }}</div>
      </div>
    </div>

    <div class="hud-main">
      <!-- speedometer -->
      <div class="hud-panel hud-speed">
        <svg viewBox="0 0 220 190" class="hud-gauge">
          <path :d="arc(0, 1)" class="g-bg"></path>
          <path :d="arc(0, speedFrac)" class="g-fg"></path>
          <g v-for="t in ticks" :key="t.v">
            <line :x1="t.x1" :y1="t.y1" :x2="t.x2" :y2="t.y2" class="g-tick"></line>
            <text :x="t.tx" :y="t.ty" class="g-tl">{{ t.v }}</text>
          </g>
          <text x="110" y="112" class="g-val">{{ mine ? Math.round(mine.speed) : '--' }}</text>
          <text x="110" y="136" class="g-unit">km/h</text>
        </svg>
        <div class="hud-cap">Speed <span>GPS</span></div>
      </div>

      <!-- road radar -->
      <div class="hud-panel hud-road">
        <svg viewBox="0 0 240 360" class="hud-radar" preserveAspectRatio="xMidYMid meet">
          <defs>
            <linearGradient id="hudfade" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stop-color="#000" stop-opacity=".55"></stop><stop offset=".2" stop-color="#000" stop-opacity="0"></stop>
              <stop offset=".85" stop-color="#000" stop-opacity="0"></stop><stop offset="1" stop-color="#000" stop-opacity=".55"></stop>
            </linearGradient>
          </defs>
          <path d="M70 0 L170 0 L230 360 L10 360 Z" class="r-road"></path>
          <line x1="70" y1="0" x2="10" y2="360" class="r-edge"></line><line x1="170" y1="0" x2="230" y2="360" class="r-edge"></line>
          <line x1="103" y1="0" x2="83" y2="360" class="r-lane" :style="laneAnim"></line>
          <line x1="137" y1="0" x2="157" y2="360" class="r-lane" :style="laneAnim"></line>
          <g v-for="r in rings" :key="r.d"><line :x1="r.x1" :x2="r.x2" :y1="r.y" :y2="r.y" class="r-ring"></line><text :x="r.x2 + 12" :y="r.y + 3" class="r-rt">{{ r.d }} m</text></g>
          <!-- other vehicle -->
          <g v-if="other.show" :transform="'translate(' + other.x + ',' + other.y + ') scale(' + other.s + ')'">
            <circle r="26" :class="'r-glow ' + view.tone"></circle>
            <g transform="translate(-12,-20)"><path :d="CAR" :fill="vHex(other.id)"></path><path :d="GLASS" fill="#0b1324" opacity=".8"></path></g>
          </g>
          <g v-if="other.show" class="r-otxt"><text :x="other.x" :y="other.y + (other.y < 230 ? -32 : 40)">V{{ other.id }} · {{ Math.round(dist) }} m {{ other.edge ? '+' : '' }}</text></g>
          <!-- own vehicle -->
          <g transform="translate(108,262)"><path :d="CAR" :fill="mine ? vHex(mine.id) : '#64748b'"></path><path :d="GLASS" fill="#0b1324" opacity=".8"></path></g>
          <text x="120" y="320" class="r-me">YOU</text>
        </svg>
        <div class="hud-cap">{{ radarCaption }}</div>
      </div>

      <!-- info tiles -->
      <div class="hud-panel hud-info">
        <div class="hud-tile">
          <div class="hud-tl">Time to collision</div>
          <div class="hud-tv" :class="ttcCls">{{ ttc === null ? '--' : ttc.toFixed(1) }}<small v-if="ttc !== null">s</small></div>
          <div class="hud-th">{{ ttcHint }}</div>
        </div>
        <div class="hud-tile">
          <div class="hud-tl">Distance to {{ otherId ? 'Vehicle ' + otherId : 'other vehicle' }}</div>
          <div class="hud-tv">{{ dist === null ? '--' : Math.round(dist) }}<small v-if="dist !== null">m</small></div>
          <div class="hud-th">{{ other.show ? (other.ahead ? 'ahead of you' : 'behind you') : (dist !== null ? 'position unknown' : 'not in range') }}</div>
        </div>
        <div class="hud-tile hud-comp">
          <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="29" class="c-ring"></circle>
            <text x="32" y="12" class="c-n">N</text>
            <g :style="{ transform: 'rotate(' + (mine ? mine.heading : 0) + 'deg)', transformOrigin: '32px 32px', transition: 'transform .5s' }"><path d="M32 12 L39 40 L32 35 L25 40 Z" class="c-arrow"></path></g></svg>
          <div><div class="hud-tl">Heading</div><div class="hud-tv2">{{ mine ? mine.dir : '—' }}</div><div class="hud-th">{{ mine ? Math.round(mine.heading) + '°' : '' }}</div></div>
        </div>
      </div>
    </div>

    <!-- nearby events strip -->
    <div class="hud-strip">
      <span v-if="!nearby.length" class="hud-chip ok"><v-icon icon="mdi-check" size="16"></v-icon>No events from nearby vehicles</span>
      <span v-for="n in nearby" :key="n.t" class="hud-chip" :class="n.c"><v-icon :icon="n.i" size="16"></v-icon>{{ n.t }}</span>
      <span class="hud-note">Demo of an in-car display · the real OBU warns with buzzer and LEDs</span>
    </div>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  data () {
    return {
      me: Number(localStorage.getItem('v2v-driver') || 2),
      sound: localStorage.getItem('v2v-sound') === 'on',
      isFull: false,
      lastTone: '',
      CAR: 'M12 0c-4.4 0-7 2.6-7.5 6.8L4 13v19c0 3.3 2.2 5.8 5.4 6h5.2c3.2-.2 5.4-2.7 5.4-6V13l-.5-6.2C19 2.6 16.4 0 12 0z',
      GLASS: 'M6.6 11.5c3.5-1.3 7.3-1.3 10.8 0l-.9 5.5H7.5zM7.2 28h9.6l.7 4.2c-3.6.9-7.4.9-11 0z'
    }
  },
  mounted () {
    this.$_p = () => { this.me = Number(localStorage.getItem('v2v-driver') || 2) }
    window.addEventListener('v2v-prefs', this.$_p)
    this.$_fs = () => { this.isFull = !!document.fullscreenElement }
    document.addEventListener('fullscreenchange', this.$_fs)
  },
  unmounted () {
    window.removeEventListener('v2v-prefs', this.$_p)
    document.removeEventListener('fullscreenchange', this.$_fs)
  },
  watch: {
    view (v) {
      if (v.tone !== this.lastTone) {
        const rank = { off: 0, green: 0, amber: 1, red: 2, sos: 3 }
        if (this.sound && (rank[v.tone] || 0) > (rank[this.lastTone] || 0)) this.beep(v.tone)
        this.lastTone = v.tone
      }
    }
  },
  computed: {
    ids () { const s = new Set([1, 2]); this.vs.forEach((v) => s.add(v.id)); return [...s].sort() },
    mine () { return this.vs.find((v) => v.id === this.me) || null },
    others () { return this.vs.filter((v) => v.id !== this.me) },
    otherId () {
      const l = this.m && this.m.link
      if (!l) return null
      return l.a === this.me ? l.b : (l.b === this.me ? l.a : null)
    },
    otherV () { return this.vs.find((v) => v.id === this.otherId) || null },
    dist () { return this.otherId !== null && this.m.link.distance !== null ? this.m.link.distance : null },
    // Only the gateway's OBU reports its time to collision to SCADA.
    ttc () { return this.mine && this.mine.isGateway && this.m.link ? this.m.link.ttc : null },
    gpsOk () { return !!(this.mine && this.mine.gpsValid && this.online) },
    linkOk () { return this.online && this.otherV && this.otherV.online },
    speedFrac () { return this.mine ? Math.min(1, Math.max(0, this.mine.speed / 100)) : 0 },
    ticks () {
      const out = []
      for (let v = 0; v <= 100; v += 20) {
        const a = this.ang(v / 100)
        const c = Math.cos(a); const s = Math.sin(a)
        out.push({ v, x1: 110 + 72 * c, y1: 110 + 72 * s, x2: 110 + 80 * c, y2: 110 + 80 * s, tx: 110 + 60 * c, ty: 113 + 60 * s })
      }
      return out
    },
    laneAnim () {
      const sp = this.mine ? this.mine.speed : 0
      return sp > 0.5 && this.online ? { animationDuration: Math.max(0.25, 18 / sp) + 's' } : { animationPlayState: 'paused' }
    },
    rings () {
      return [25, 50, 100].map((d) => {
        const y = 262 - this.ahead(d)
        const t = y / 360
        return { d, y, x1: 70 - 60 * t + 4, x2: 170 + 60 * t - 4 }
      })
    },
    // Where to draw the other vehicle: bearing from me to it, relative to my heading (both GPS fixes needed).
    other () {
      const o = this.otherV; const me = this.mine
      if (!o || !me || !o.gpsValid || !me.gpsValid || this.dist === null) return { show: false }
      const R = Math.PI / 180
      const y = Math.sin((o.lon - me.lon) * R) * Math.cos(o.lat * R)
      const x = Math.cos(me.lat * R) * Math.sin(o.lat * R) - Math.sin(me.lat * R) * Math.cos(o.lat * R) * Math.cos((o.lon - me.lon) * R)
      const brg = (Math.atan2(y, x) / R + 360) % 360
      let rel = ((brg - me.heading + 540) % 360) - 180
      const d = this.dist
      const ahead = Math.abs(rel) <= 90
      const along = d * Math.cos(rel * R)
      const across = d * Math.sin(rel * R)
      const edge = ahead ? d > 150 : d > 40
      const py = ahead ? 262 - this.ahead(Math.min(150, along)) : 262 + Math.min(40, -along) * 1.6
      const px = 120 + Math.max(-60, Math.min(60, across * 2))
      const s = 0.62 + 0.38 * (py / 262)
      return { show: true, id: o.id, x: px, y: Math.max(26, Math.min(330, py)), s: Math.max(0.55, Math.min(1.1, s)), ahead, edge }
    },
    radarCaption () {
      if (!this.mine) return 'Your vehicle is not reporting'
      if (!this.mine.gpsValid) return 'No GPS fix: positions unknown'
      if (this.otherId === null) return 'No other vehicle in radio range'
      if (!this.other.show) return 'Other vehicle has no GPS fix'
      return 'Top view · ahead up to 150 m'
    },
    ttcCls () { return this.ttc === null ? '' : (this.mine.warn === 2 ? 'crit' : (this.mine.warn === 1 ? 'warn' : '')) },
    ttcHint () {
      if (!this.mine) return ''
      if (!this.mine.isGateway) return 'computed on this vehicle; not reported to SCADA'
      return this.ttc === null ? 'not closing in' : 'at current closing speed'
    },
    nearby () {
      const out = []
      for (const o of this.others) {
        if (o.crash || o.rollover) out.push({ t: 'Vehicle ' + o.id + ' sent an SOS (' + (o.crash ? 'crash' : 'rollover') + ')', c: 'crit', i: 'mdi-car-emergency' })
        if (o.hardBrake) out.push({ t: 'Vehicle ' + o.id + ' is braking hard', c: 'warn', i: 'mdi-car-brake-alert' })
        if (o.hazard) out.push({ t: 'Road hazard reported by Vehicle ' + o.id, c: 'warn', i: 'mdi-alert' })
      }
      if (this.mine && this.mine.lowBattery) out.push({ t: 'Your OBU battery is low', c: 'info', i: 'mdi-battery-alert' })
      return out
    },
    view () {
      if (!this.online) return { tone: 'off', icon: 'mdi-lan-disconnect', word: 'NO DATA', sub: 'Safety status unknown: no live data' }
      const v = this.mine
      if (!v || !v.online) return { tone: 'off', icon: 'mdi-car-off', word: 'NOT HEARD', sub: 'Vehicle ' + this.me + ' is not reporting' }
      const crashOther = this.others.find((o) => o.crash || o.rollover)
      const brakeOther = this.others.find((o) => o.hardBrake)
      const hazOther = this.others.find((o) => o.hazard)
      const d = this.dist === null ? '' : ' · ' + Math.round(this.dist) + ' m'
      if (v.crash || v.rollover) return { tone: 'sos', icon: 'mdi-alarm-light', word: 'SOS SENT', sub: 'Your location is being broadcast every second' }
      if (v.warn === 2) return { tone: 'red', icon: 'mdi-car-brake-alert', word: 'BRAKE NOW', sub: 'Vehicle ahead' + d }
      if (crashOther) return { tone: 'red', icon: 'mdi-car-emergency', word: 'ACCIDENT AHEAD', sub: 'Vehicle ' + crashOther.id + ' sent an SOS' + d }
      if (v.warn === 1) return { tone: 'amber', icon: 'mdi-car-speed-limiter', word: 'SLOW DOWN', sub: 'Closing in on the vehicle ahead' + d }
      if (brakeOther) return { tone: 'amber', icon: 'mdi-car-brake-hold', word: 'CAUTION', sub: 'Vehicle ' + brakeOther.id + ' is braking hard' + d }
      if (hazOther) return { tone: 'amber', icon: 'mdi-alert', word: 'HAZARD', sub: 'Road hazard reported nearby' }
      if (!v.gpsValid) return { tone: 'off', icon: 'mdi-crosshairs-question', word: 'NO GPS', sub: 'Collision warning needs a GPS fix' }
      if (this.otherId === null) return { tone: 'green', icon: 'mdi-shield-check', word: 'CLEAR', sub: 'No other vehicle in range' }
      return { tone: 'green', icon: 'mdi-shield-check', word: 'CLEAR', sub: 'Vehicle ' + this.otherId + d + ' · no risk detected' }
    }
  },
  methods: {
    pick (id) { this.me = id; localStorage.setItem('v2v-driver', String(id)) },
    ahead (m) { return 236 * Math.sqrt(Math.max(0, m) / 150) },
    ang (f) { return (150 + 240 * f) * Math.PI / 180 },
    arc (f0, f1) {
      if (f1 <= f0) return ''
      const a0 = this.ang(f0); const a1 = this.ang(f1); const r = 88
      const large = (f1 - f0) * 240 > 180 ? 1 : 0
      return 'M' + (110 + r * Math.cos(a0)).toFixed(1) + ' ' + (110 + r * Math.sin(a0)).toFixed(1) + ' A' + r + ' ' + r + ' 0 ' + large + ' 1 ' + (110 + r * Math.cos(a1)).toFixed(1) + ' ' + (110 + r * Math.sin(a1)).toFixed(1)
    },
    toggleSound () {
      this.sound = !this.sound
      localStorage.setItem('v2v-sound', this.sound ? 'on' : 'off')
      if (this.sound) this.beep('amber')
    },
    beep (tone) {
      try {
        const AC = window.AudioContext || window.webkitAudioContext
        if (!AC) return
        this.$_ac = this.$_ac || new AC()
        const ac = this.$_ac
        const n = tone === 'amber' ? 1 : 3
        for (let i = 0; i < n; i++) {
          const o = ac.createOscillator(); const g = ac.createGain()
          o.frequency.value = tone === 'amber' ? 880 : 1320
          g.gain.value = 0.12
          o.connect(g); g.connect(ac.destination)
          const t = ac.currentTime + i * 0.18
          o.start(t); o.stop(t + 0.12)
        }
      } catch (e) { /* audio not available */ }
    },
    fullscreen () {
      if (document.fullscreenElement) document.exitFullscreen()
      else if (this.$refs.root.requestFullscreen) this.$refs.root.requestFullscreen()
    }
  }
}
</script>

<style>
.hud { --tc: #22c55e; position: relative; display: flex; flex-direction: column; gap: 14px; min-height: calc(100vh - 110px); padding: 16px 18px; border-radius: 22px; color: #e8eef8; font-family: var(--font);
  background: radial-gradient(ellipse at 50% -10%, color-mix(in srgb, var(--tc) 26%, transparent) 0%, transparent 55%), linear-gradient(180deg, #070c18 0%, #04070f 100%);
  border: 1px solid color-mix(in srgb, var(--tc) 45%, transparent); box-shadow: inset 0 0 60px color-mix(in srgb, var(--tc) 12%, transparent), 0 10px 30px rgba(0, 0, 0, .4); transition: border-color .3s, box-shadow .3s; }
.hud:fullscreen { border-radius: 0; min-height: 100vh; }
.hud.t-green { --tc: #22c55e; } .hud.t-amber { --tc: #f59e0b; } .hud.t-red { --tc: #ef4444; } .hud.t-sos { --tc: #ef4444; } .hud.t-off { --tc: #64748b; }
.hud.t-sos, .hud.t-red { animation: hud-pulse 1s infinite; }
@keyframes hud-pulse { 50% { box-shadow: inset 0 0 120px rgba(239, 68, 68, .35), 0 10px 30px rgba(0, 0, 0, .4); } }
.hud-bar { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; }
.hud-seg { display: inline-flex; align-items: center; gap: 4px; background: rgba(255, 255, 255, .06); border: 1px solid rgba(255, 255, 255, .1); border-radius: 999px; padding: 4px; }
.hud-seg-l { font-size: 12px; text-transform: uppercase; letter-spacing: .1em; color: #8a9bb8; padding: 0 8px 0 10px; }
.hud-seg button { border: 0; background: none; color: #cbd5e1; font: 600 14px var(--font); padding: 7px 14px; border-radius: 999px; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; }
.hud-seg button i { width: 9px; height: 9px; border-radius: 50%; }
.hud-seg button.on { background: #fff; color: #0b1324; }
.hud-ind { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.hud-ind > span { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; font-weight: 700; letter-spacing: .06em; padding: 5px 10px; border-radius: 999px; background: rgba(255, 255, 255, .06); }
.hud-ind > span.ok { color: #4ade80; } .hud-ind > span.bad { color: #f87171; }
.hud-ind > span.sim { color: #fbbf24; background: rgba(245, 158, 11, .14); }
.hud-btn { width: 38px; height: 38px; border-radius: 12px; border: 1px solid rgba(255, 255, 255, .14); background: rgba(255, 255, 255, .06); color: #cbd5e1; display: grid; place-items: center; cursor: pointer; }
.hud-btn.on { color: #fff; border-color: var(--tc); background: color-mix(in srgb, var(--tc) 22%, transparent); }

.hud-alert { display: flex; align-items: center; justify-content: center; gap: 22px; padding: 16px 20px; border-radius: 18px; text-align: left;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--tc) 22%, transparent), transparent); border-top: 1px solid color-mix(in srgb, var(--tc) 40%, transparent); border-bottom: 1px solid color-mix(in srgb, var(--tc) 40%, transparent); }
.hud .hud-alert-ic { font-size: clamp(52px, 6vw, 84px) !important; width: auto; height: auto; color: var(--tc); filter: drop-shadow(0 0 14px var(--tc)); }
.hud-word { font-size: clamp(44px, 7vw, 96px); font-weight: 900; line-height: .95; letter-spacing: .02em; color: #fff; text-shadow: 0 0 30px color-mix(in srgb, var(--tc) 60%, transparent); }
.hud-sub { font-size: clamp(16px, 1.8vw, 24px); color: #cbd5e1; margin-top: 6px; }

.hud-main { flex: 1; display: grid; grid-template-columns: 1fr 1.05fr 1fr; gap: 14px; min-height: 0; }
.hud-panel { background: rgba(255, 255, 255, .035); border: 1px solid rgba(255, 255, 255, .08); border-radius: 18px; padding: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 0; }
.hud-cap { font-size: 12.5px; color: #8a9bb8; margin-top: 4px; text-align: center; }
.hud-cap span { font-size: 10px; font-weight: 700; color: #67e8f9; border: 1px solid rgba(103, 232, 249, .4); border-radius: 5px; padding: 0 4px; margin-left: 4px; }
.hud-gauge { width: 100%; max-width: 330px; }
.g-bg { fill: none; stroke: rgba(255, 255, 255, .08); stroke-width: 14; stroke-linecap: round; }
.g-fg { fill: none; stroke: var(--tc); stroke-width: 14; stroke-linecap: round; filter: drop-shadow(0 0 6px var(--tc)); transition: d .4s; }
.g-tick { stroke: rgba(255, 255, 255, .35); stroke-width: 2; }
.g-tl { fill: #8a9bb8; font: 600 10px var(--font); text-anchor: middle; }
.g-val { fill: #fff; font: 800 54px var(--font); text-anchor: middle; }
.g-unit { fill: #8a9bb8; font: 600 14px var(--font); text-anchor: middle; }

.hud-radar { width: 100%; max-height: 420px; }
.r-road { fill: rgba(148, 163, 184, .10); }
.r-edge { stroke: rgba(226, 232, 240, .55); stroke-width: 2.5; }
.r-lane { stroke: rgba(226, 232, 240, .45); stroke-width: 2; stroke-dasharray: 14 16; animation: hud-lane 1s linear infinite; }
@keyframes hud-lane { to { stroke-dashoffset: -30; } }
.r-ring { stroke: rgba(103, 232, 249, .22); stroke-width: 1; stroke-dasharray: 3 4; }
.r-rt { fill: rgba(103, 232, 249, .65); font: 600 9px var(--font); }
.r-glow { fill: none; stroke-width: 3; opacity: .9; }
.r-glow.green { stroke: #22c55e; } .r-glow.amber { stroke: #f59e0b; } .r-glow.red, .r-glow.sos { stroke: #ef4444; animation: hud-blink .6s infinite; } .r-glow.off { stroke: #64748b; }
@keyframes hud-blink { 50% { opacity: .2; } }
.r-otxt text { fill: #fff; font: 700 13px var(--font); text-anchor: middle; paint-order: stroke; stroke: #04070f; stroke-width: 4px; }
.r-me { fill: #cbd5e1; font: 800 11px var(--font); text-anchor: middle; letter-spacing: .15em; }

.hud-info { gap: 10px; align-items: stretch; justify-content: flex-start; }
.hud-tile { background: rgba(255, 255, 255, .04); border: 1px solid rgba(255, 255, 255, .07); border-radius: 14px; padding: 12px 14px; }
.hud-tl { font-size: 11.5px; text-transform: uppercase; letter-spacing: .08em; color: #8a9bb8; font-weight: 700; }
.hud-tv { font-size: clamp(34px, 3.6vw, 50px); font-weight: 800; line-height: 1.05; font-variant-numeric: tabular-nums; }
.hud-tv small { font-size: 16px; color: #8a9bb8; margin-left: 4px; font-weight: 600; }
.hud-tv.warn { color: #fbbf24; } .hud-tv.crit { color: #f87171; }
.hud-tv2 { font-size: 22px; font-weight: 800; }
.hud-th { font-size: 12px; color: #8a9bb8; margin-top: 2px; }
.hud-comp { display: flex; align-items: center; gap: 14px; }
.hud-comp svg { width: 64px; height: 64px; flex: none; }
.c-ring { fill: none; stroke: rgba(255, 255, 255, .18); stroke-width: 2; }
.c-n { fill: #f87171; font: 800 9px var(--font); text-anchor: middle; }
.c-arrow { fill: var(--tc); }

.hud-strip { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.hud-chip { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 650; padding: 6px 12px; border-radius: 999px; background: rgba(255, 255, 255, .06); }
.hud-chip.ok { color: #4ade80; } .hud-chip.warn { color: #fbbf24; background: rgba(245, 158, 11, .12); } .hud-chip.crit { color: #f87171; background: rgba(239, 68, 68, .14); } .hud-chip.info { color: #7dd3fc; }
.hud-note { margin-left: auto; font-size: 11.5px; color: #64748b; }

@media (max-width: 1100px) { .hud-main { grid-template-columns: 1fr 1fr; } .hud-info { grid-column: span 2; flex-direction: row; flex-wrap: wrap; } .hud-info .hud-tile { flex: 1 1 200px; } }
@media (max-width: 640px) { .hud { padding: 12px; } .hud-main { grid-template-columns: 1fr; } .hud-info { grid-column: auto; } .hud-alert { gap: 12px; } .hud-note { margin-left: 0; } }
</style>
