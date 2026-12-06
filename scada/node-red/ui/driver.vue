<template>
  <div ref="root" class="hud" :class="'t-' + view.tone">
    <!-- ============ 3D driving scene (the main view) ============ -->
    <section class="dv" aria-label="3D driver view">
      <!-- real map (OpenStreetMap roads and buildings); the drawn 3D scene below is the fallback -->
      <div v-show="dmState !== 'off'" ref="dmap" class="dv-map" :style="{ visibility: dmState === 'ok' ? 'visible' : 'hidden' }" role="img" :aria-label="p3Label"></div>
      <div v-show="dmState !== 'ok'" ref="stage" class="dv-stage" role="img" :aria-label="p3Label"></div>
      <!-- edge markers for vehicles outside the view (the vehicle list below the view has the same facts) -->
      <div v-show="dmState === 'ok'" ref="edge" class="dv-edge" aria-hidden="true"></div>

      <!-- top left: speed + safety level -->
      <div class="dv-tl">
        <div class="dv-speed" :aria-label="mine && mine.speed !== null ? Math.round(mine.speed) + ' kilometres per hour' : 'Speed unknown'">
          <div class="dv-sv">{{ mine && mine.speed !== null ? Math.round(mine.speed) : '--' }}<small>km/h</small></div>
          <div class="dv-lvl">{{ levelText }}</div>
        </div>
        <div v-if="isOwner" class="dv-glass dv-drv"><i :style="{ background: vHex(myId) }"></i>{{ myPlate }}</div>
        <div v-else class="dv-glass dv-drv dv-seg" role="group" aria-label="Vehicle being driven">
          <button v-for="id in ids" :key="id" :class="{ on: myId === id }" :aria-pressed="myId === id" @click="pick(id)">
            <i :style="{ background: vHex(id) }"></i>V{{ id }}
          </button>
        </div>
      </div>

      <!-- top centre: the one thing the driver must read -->
      <div class="dv-alert dv-glass" role="status" aria-live="polite">
        <div class="dv-alert-ic"><v-icon :icon="view.icon" size="26"></v-icon></div>
        <div class="dv-alert-t">
          <div class="dv-word">{{ view.word }}</div>
          <div class="dv-sub">{{ view.sub }}</div>
        </div>
      </div>

      <!-- left: key numbers -->
      <div class="dv-l dv-glass">
        <div class="dv-stat">
          <v-icon icon="mdi-car-multiple" size="22"></v-icon>
          <div><b>{{ online ? heard : '--' }}</b><span>Vehicles heard</span></div>
        </div>
        <div class="dv-stat">
          <v-icon icon="mdi-map-marker-distance" size="22"></v-icon>
          <div><b>{{ nearest === null ? '--' : (nearest < 10 ? nearest.toFixed(1) : Math.round(nearest)) }}<small v-if="nearest !== null">m</small></b><span>Nearest</span></div>
        </div>
        <div class="dv-stat" :title="ttcHint">
          <v-icon icon="mdi-timer-alert-outline" size="22"></v-icon>
          <div><b :class="ttcCls">{{ ttc === null ? '--' : ttc.toFixed(1) }}<small v-if="ttc !== null">s</small></b><span>Time to collision</span></div>
        </div>
      </div>

      <!-- right: controls -->
      <div class="dv-r">
        <button class="dv-btn" :class="{ on: sound }" @click="toggleSound" :aria-pressed="sound" :aria-label="sound ? 'Turn warning sounds off' : 'Turn warning sounds on'" :title="sound ? 'Warning sounds on' : 'Warning sounds off'">
          <v-icon :icon="sound ? 'mdi-volume-high' : 'mdi-volume-off'" size="20"></v-icon></button>
        <button class="dv-btn" @click="setCam(camMode === 'top' ? '3d' : 'top')" :aria-label="camMode === 'top' ? 'Switch to 3D view' : 'Switch to top view'" :title="camMode === 'top' ? '3D view' : 'Top view'">
          <v-icon :icon="camMode === 'top' ? 'mdi-rotate-3d-variant' : 'mdi-arrow-collapse-down'" size="20"></v-icon></button>
        <button class="dv-btn" @click="zoomBy(0.8)" aria-label="Zoom in" title="Zoom in"><v-icon icon="mdi-magnify-plus-outline" size="20"></v-icon></button>
        <button class="dv-btn" @click="zoomBy(1.25)" aria-label="Zoom out" title="Zoom out"><v-icon icon="mdi-magnify-minus-outline" size="20"></v-icon></button>
        <button class="dv-btn" @click="resetCam" aria-label="Re-centre the view on your vehicle" title="Re-centre view"><v-icon icon="mdi-crosshairs-gps" size="20"></v-icon></button>
        <button class="dv-btn" @click="fullscreen" :aria-label="isFull ? 'Exit full screen' : 'Full screen'" :title="isFull ? 'Exit full screen' : 'Full screen'"><v-icon :icon="isFull ? 'mdi-fullscreen-exit' : 'mdi-fullscreen'" size="20"></v-icon></button>
      </div>

      <!-- bottom left: heading + link status -->
      <div class="dv-bl dv-glass">
        <svg viewBox="0 0 64 64" aria-hidden="true" class="dv-comp"><circle cx="32" cy="32" r="29" class="c-ring"></circle>
          <text x="32" y="13" class="c-n">N</text>
          <g :style="{ transform: 'rotate(' + (mine && mine.heading !== null ? mine.heading : 0) + 'deg)', transformOrigin: '32px 32px' }" class="c-rot"><path d="M32 15 L38 40 L32 36 L26 40 Z" class="c-arrow"></path></g></svg>
        <div class="dv-bl-t">
          <div class="dv-head">{{ mine && mine.heading !== null ? mine.dir + ' · ' + Math.round(mine.heading) + '°' : 'Heading —' }}</div>
          <div class="dv-ind">
            <span :class="gpsOk ? 'ok' : 'bad'" :title="gpsOk ? 'GPS fix' : 'No GPS fix'"><i></i>GPS</span>
            <span :class="linkOk ? 'ok' : 'bad'" :title="linkOk ? 'Other vehicle heard over the V2V radio' : 'No other vehicle heard'"><i></i>V2V</span>
            <span :class="online ? 'ok' : 'bad'" :title="online ? 'Live data' : 'No live data'"><i></i>Data</span>
            <span v-if="m && m.source.kind !== 'live'" class="sim" :title="m.source.detail">{{ m.source.browser ? 'SIM' : 'FW SIM' }}</span>
          </div>
        </div>
      </div>

      <!-- bottom right: legend -->
      <div class="dv-br dv-glass">
        <div class="dv-leg">
          <span><i class="z-crit"></i>Danger &lt; {{ cfg.TTC_CRITICAL_S }} s</span>
          <span><i class="z-warn"></i>Warning &lt; {{ cfg.TTC_CAUTION_S }} s</span>
          <span><i class="z-safe"></i>Safe</span>
        </div>
        <div class="dv-leg dv-leg2">
          <span><i class="c-own"></i>Your vehicle</span>
          <span><i class="c-oth"></i>Other vehicles</span>
        </div>
        <button type="button" class="dv-more" :aria-expanded="legendOpen" aria-controls="dvLegNote" @click="legendOpen = !legendOpen">
          <v-icon :icon="legendOpen ? 'mdi-chevron-down' : 'mdi-information-outline'" size="16"></v-icon>{{ legendOpen ? 'Hide help' : 'What do these mean?' }}</button>
        <div id="dvLegNote" v-show="legendOpen">
          <div class="dv-note">Zones = distance you cover in that time at your speed. An amber or red glow under a car = OBU warning.
            {{ dmState === 'ok' ? 'Real map: roads and buildings from OpenStreetMap; every vehicle is at its real GPS position.' : 'Road is illustrative (real map ' + (dmState === 'loading' ? 'loading' : 'unavailable' + (dmErr ? ': ' + dmErr : '')) + '); vehicle positions are real GPS.' }}</div>
          <div class="dv-note">Drag to rotate · scroll to zoom · tap a car for its details</div>
        </div>
      </div>

      <!-- selected vehicle: label follows the car -->
      <div ref="sel" class="dv-tag" :class="selInfo ? selInfo.cls : ''" aria-hidden="true">
        <template v-if="selInfo">
          <div class="dv-tag-n">{{ selInfo.name }}</div>
          <div class="dv-tag-l" v-for="l in selInfo.lines" :key="l">{{ l }}</div>
        </template>
      </div>

      <!-- empty / error state -->
      <div v-if="err3 || !p3.ok || (p3.ok && !p3.cars.length)" class="dv-msg" :class="{ soft: !err3 && p3.ok }">
        <v-icon :icon="err3 ? 'mdi-cube-off-outline' : (p3.ok ? 'mdi-radar' : 'mdi-crosshairs-question')" size="22"></v-icon>
        <span>{{ err3 || (p3.ok ? 'No other vehicle with a GPS fix in radio range' : p3.why) }}</span>
      </div>
    </section>

    <!-- ============ below the scene: vehicle list + events ============ -->
    <div class="hud-low">
      <section class="hud-panel" aria-label="Nearby vehicles">
        <div class="hud-ph">Nearby vehicles <span class="hud-ph-r">{{ p3.ok ? p3.cars.length + ' placed on the view' : '' }}</span></div>
        <div v-if="!p3.ok" class="hud-empty">{{ p3.why }}</div>
        <div v-else-if="!p3.cars.length" class="hud-empty">No other vehicle with a GPS fix in radio range</div>
        <div v-else class="hud-rows">
          <button v-for="c in p3.cars" :key="'s' + c.id" class="hud-row" :class="[c.cls, { sel: sel === c.id }]" :aria-pressed="sel === c.id" @click="select(c.id)">
            <span class="hud-row-dot" :class="c.cls"></span>
            <span class="hud-row-n">{{ sel === c.id ? selName(c) : c.label }}</span>
            <span class="hud-row-d">{{ c.dText }}</span>
            <span class="hud-row-w">{{ c.where }}</span>
            <span class="hud-row-w">{{ c.motion }}</span>
          </button>
        </div>
      </section>
      <section class="hud-panel" aria-label="Events from nearby vehicles">
        <div class="hud-ph">Events</div>
        <div class="hud-strip">
          <span v-if="!nearby.length" class="hud-chip ok"><v-icon icon="mdi-check" size="16"></v-icon>No events from nearby vehicles</span>
          <span v-for="n in nearby" :key="n.t" class="hud-chip" :class="n.c"><v-icon :icon="n.i" size="16"></v-icon>{{ n.t }}</span>
        </div>
        <div class="hud-th">{{ ttcHint ? 'Time to collision: ' + ttcHint + '.' : '' }}</div>
        <div class="hud-note">Demo of an in-car display · the real OBU warns with buzzer and LEDs</div>
      </section>
    </div>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  data () {
    return {
      cfg: V2V_CONFIG,
      pickedId: Number(localStorage.getItem('v2v-driver') || 2),
      sound: localStorage.getItem('v2v-sound') === 'on',
      isFull: false,
      lastTone: '',
      camMode: localStorage.getItem('v2v-3d-view') === 'top' ? 'top' : '3d',
      sel: null,
      legendOpen: false,
      err3: '',
      dmState: 'loading',   // real map: loading | ok | off (drawn 3D scene used instead)
      dmErr: '',
      // 3D scene constants (metres). The road is drawn for orientation only; it is not map data.
      S3: {
        LANE_W: 3.5, LANES: 5, TILE_M: 12, DASH_M: 4, ROAD_LEN_M: 640, SPAN_M: 300,
        RANGE_M: 150,          // vehicles farther than this are drawn at this distance (the list still shows the real distance)
        ZONE_MIN_CRIT_M: 4,    // display floor for the danger ring when stopped (about one car length)
        ZONE_MIN_GAP_M: 4,     // display floor for the width of the warning ring
        PATH_DEFAULT_M: 36     // length of the path strip when no vehicle is ahead in your lane
      }
    }
  },
  mounted () {
    this.$_p = () => { this.pickedId = Number(localStorage.getItem('v2v-driver') || 2) }
    window.addEventListener('v2v-prefs', this.$_p)
    this.$_fs = () => { this.isFull = !!document.fullscreenElement }
    document.addEventListener('fullscreenchange', this.$_fs)
    this.$_key = (e) => { if (e.key === 'Escape') this.sel = null }
    window.addEventListener('keydown', this.$_key)
    this.$_dead = false
    this.$_cam = { yaw: 0, zoom: 1 }     // shared by the real map and the drawn scene (drag, zoom, re-centre)
    this.initScene()
    this.dmInit()
  },
  unmounted () {
    this.$_dead = true
    window.removeEventListener('v2v-prefs', this.$_p)
    document.removeEventListener('fullscreenchange', this.$_fs)
    window.removeEventListener('keydown', this.$_key)
    this.disposeScene()
    this.dmDestroy()
  },
  watch: {
    m () { this.dmTarget() },
    myId () { if (this.$_dm) this.$_dm.cam = null; this.dmTarget() },
    sel () { if (this.$_dm) this.$_dm.dirty = true },
    camMode () { if (this.$_dm) this.$_dm.dirty = true },
    view (v) {
      if (v.tone !== this.lastTone) {
        const rank = { off: 0, green: 0, amber: 1, red: 2, sos: 3 }
        if (this.sound && (rank[v.tone] || 0) > (rank[this.lastTone] || 0)) this.beep(v.tone)
        this.lastTone = v.tone
      }
    }
  },
  computed: {
    // 'me' (the vehicle being driven): an owner always drives their own OBU; the operator can pick one.
    myId () { return this.isOwner ? this.me.obuId : this.pickedId },
    myPlate () { return this.isOwner ? this.me.vehicle : '' },
    ids () { const s = new Set([1, 2]); this.vs.forEach((v) => s.add(v.id)); return [...s].sort() },
    mine () { return this.vs.find((v) => v.id === this.myId) || null },
    others () { return this.vs.filter((v) => v.id !== this.myId) },
    heard () { return this.others.filter((o) => o.online).length },
    otherId () {
      const l = this.m && this.m.link
      if (!l) return null
      return l.a === this.myId ? l.b : (l.b === this.myId ? l.a : null)
    },
    otherV () { return this.vs.find((v) => v.id === this.otherId) || null },
    dist () { return this.otherId !== null && this.m.link.distance !== null ? this.m.link.distance : null },
    nearest () { return this.p3.ok && this.p3.cars.length ? this.p3.cars[0].d : this.dist },
    // Only the gateway's OBU reports its time to collision to SCADA.
    ttc () { return this.mine && this.mine.isGateway && this.m.link ? this.m.link.ttc : null },
    gpsOk () { return !!(this.mine && this.mine.gpsValid && this.online) },
    linkOk () { return this.online && this.otherV && this.otherV.online },
    levelText () { return { green: 'Safe', amber: 'Caution', red: 'Critical', sos: 'Emergency', off: 'Unknown' }[this.view.tone] || '' },
    // Nearby vehicles in metres relative to my car: fwd = ahead (+) / behind (-), right = right (+) / left (-).
    p3 () {
      if (!this.online) return { ok: false, why: this.streamOk ? 'Gateway offline: no OBU reporting, so no vehicle is shown' : 'No live data from SCADA', cars: [] }
      const me = this.mine
      if (!me || !me.online) return { ok: false, why: (this.isOwner ? 'Your vehicle' : 'Vehicle ' + this.myId) + ' is not reporting', cars: [] }
      if (!me.gpsValid) return { ok: false, why: 'Your vehicle has no GPS fix, so nearby vehicles cannot be placed', cars: [] }
      const rad = Math.PI / 180; const RE = 6371000; const h = (me.heading || 0) * rad
      const raw = []
      for (const o of this.others) {
        if (!o.gpsValid || !o.online) continue
        const e = (o.lon - me.lon) * rad * RE * Math.cos(me.lat * rad)
        const n = (o.lat - me.lat) * rad * RE
        const gps = Math.hypot(e, n)
        // the OBU's own distance is authoritative for the linked vehicle; scale the GPS offset to match it
        const d = (o.id === this.otherId && this.dist !== null) ? this.dist : gps
        const k = gps > 0.5 ? d / gps : 1
        raw.push({ o, d, fwd: (n * Math.cos(h) + e * Math.sin(h)) * k, right: (e * Math.cos(h) - n * Math.sin(h)) * k })
      }
      const tone = this.view.tone
      const cars = raw.sort((a, b) => a.d - b.d).map((c) => {
        const relH = ((c.o.heading - me.heading + 540) % 360) - 180
        const linked = c.o.id === this.otherId
        // colour comes from the OBU's own warnings (firmware), never from the drawing
        const cls = (linked && (tone === 'red' || tone === 'sos')) || c.o.warn === 2 || c.o.crash || c.o.rollover ? 'crit'
          : ((linked && tone === 'amber') || c.o.warn === 1 || c.o.hardBrake ? 'warn' : 'safe')
        const side = Math.abs(c.right) < 1 ? 'in line with you' : Math.abs(c.right).toFixed(1) + ' m to the ' + (c.right > 0 ? 'right' : 'left')
        const motion = Math.abs(relH) < 45 ? 'same direction' : (Math.abs(relH) > 135 ? 'oncoming' : 'crossing')
        return {
          id: c.o.id, v: c.o, fwd: c.fwd, right: c.right, relH, d: c.d, cls,
          label: c.o.anon ? 'Nearby vehicle' : 'Vehicle ' + c.o.id,
          dText: (c.d < 10 ? c.d.toFixed(1) : Math.round(c.d)) + ' m' + (c.d > this.S3.RANGE_M ? ' (drawn at ' + this.S3.RANGE_M + ' m)' : ''),
          where: Math.abs(c.fwd).toFixed(0) + ' m ' + (c.fwd >= 0 ? 'ahead' : 'behind') + ', ' + side,
          motion: motion + (c.o.speed !== null && c.o.speed !== undefined ? ' · ' + Math.round(c.o.speed) + ' km/h' : ''),
          speedMs: c.o.speed !== null && c.o.speed !== undefined ? c.o.speed / 3.6 : null
        }
      })
      return { ok: true, cars }
    },
    p3Label () {
      if (!this.p3.ok) return '3D driver view: ' + this.p3.why
      if (!this.p3.cars.length) return '3D driver view: your vehicle in the centre, no other vehicle placed'
      return '3D driver view, your vehicle in the centre: ' + this.p3.cars.map((c) => c.label + ', ' + c.dText + ', ' + c.where + ', ' + ({ safe: 'safe', warn: 'warning', crit: 'danger' })[c.cls]).join('; ')
    },
    selInfo () {
      if (this.sel === null) return null
      const me = this.mine
      // only car number, speed and direction
      const info = (v) => [
        'Speed: ' + (v.speed !== null && v.speed !== undefined ? Math.round(v.speed) + ' km/h' : 'not available'),
        'Direction: ' + (v.heading !== null && v.heading !== undefined ? v.dir + ' · ' + Math.round(v.heading) + '°' : 'not available')
      ]
      if (me && this.sel === me.id) return { cls: 'own', name: 'You · ' + (this.isOwner ? this.myPlate : this.plateOf(me)), lines: info(me) }
      const c = this.p3.ok ? this.p3.cars.find((x) => x.id === this.sel) : null
      if (!c) return null
      return { cls: 'oth', name: this.plateOf(c.v), lines: info(c.v) }
    },
    ttcCls () { return this.ttc === null || !this.mine ? '' : (this.mine.warn === 2 ? 'crit' : (this.mine.warn === 1 ? 'warn' : '')) },
    ttcHint () {
      if (!this.mine) return ''
      if (!this.mine.isGateway) return 'computed on this vehicle; not reported to SCADA'
      return this.ttc === null ? 'not closing in' : 'at current closing speed'
    },
    nearby () {
      const out = []
      for (const o of this.others) {
        const who = o.anon ? 'A nearby vehicle' : 'Vehicle ' + o.id
        if (o.crash || o.rollover) out.push({ t: who + ' sent an SOS (' + (o.crash ? 'crash' : 'rollover') + ')', c: 'crit', i: 'mdi-car-emergency' })
        if (o.hardBrake) out.push({ t: who + ' is braking hard', c: 'warn', i: 'mdi-car-brake-alert' })
        if (o.hazard) out.push({ t: 'Road hazard reported by ' + (o.anon ? 'a nearby vehicle' : 'Vehicle ' + o.id), c: 'warn', i: 'mdi-alert' })
      }
      if (this.mine && this.mine.lowBattery) out.push({ t: 'Your OBU battery is low', c: 'info', i: 'mdi-battery-alert' })
      return out
    },
    view () {
      if (!this.online) return { tone: 'off', icon: 'mdi-lan-disconnect', word: 'No data', sub: 'Safety status unknown: ' + (this.streamOk ? 'gateway offline' : 'no live data') }
      const v = this.mine
      if (!v || !v.online) return { tone: 'off', icon: 'mdi-car-off', word: 'Not heard', sub: (this.isOwner ? 'Your vehicle' : 'Vehicle ' + this.myId) + ' is not reporting' }
      const crashOther = this.others.find((o) => o.crash || o.rollover)
      const brakeOther = this.others.find((o) => o.hardBrake)
      const hazOther = this.others.find((o) => o.hazard)
      const d = this.dist === null ? '' : ' · ' + Math.round(this.dist) + ' m'
      if (v.crash || v.rollover) return { tone: 'sos', icon: 'mdi-alarm-light', word: 'SOS sent', sub: 'Your location is being broadcast every second' }
      if (v.warn === 2) return { tone: 'red', icon: 'mdi-car-brake-alert', word: 'Brake now', sub: 'Vehicle ahead' + d }
      if (crashOther) return { tone: 'red', icon: 'mdi-car-emergency', word: 'Accident ahead', sub: (crashOther.anon ? 'A nearby vehicle' : 'Vehicle ' + crashOther.id) + ' sent an SOS' + d }
      // the other vehicle's OBU is warning about us: show it here too, so BOTH drivers are warned
      const ow = this.otherV && this.otherV.online ? this.otherV.warn : 0
      if (ow === 2) return { tone: 'red', icon: 'mdi-car-brake-alert', word: 'Danger', sub: 'A vehicle is on a collision course with you' + d }
      if (v.warn === 1) return { tone: 'amber', icon: 'mdi-car-speed-limiter', word: 'Slow down', sub: 'Closing in on the vehicle ahead' + d }
      if (ow === 1) return { tone: 'amber', icon: 'mdi-car-speed-limiter', word: 'Caution', sub: 'A vehicle is closing in on you' + d }
      if (brakeOther) return { tone: 'amber', icon: 'mdi-car-brake-hold', word: 'Caution', sub: (brakeOther.anon ? 'A nearby vehicle' : 'Vehicle ' + brakeOther.id) + ' is braking hard' + d }
      if (hazOther) return { tone: 'amber', icon: 'mdi-alert', word: 'Hazard', sub: 'Road hazard reported nearby' }
      if (!v.gpsValid) return { tone: 'off', icon: 'mdi-crosshairs-question', word: 'No GPS', sub: 'Collision warning needs a GPS fix' }
      if (this.otherId === null) return { tone: 'green', icon: 'mdi-shield-check-outline', word: 'All clear', sub: 'No other vehicle in range' }
      return { tone: 'green', icon: 'mdi-shield-check-outline', word: 'All clear', sub: (this.otherV && this.otherV.anon ? 'Nearby vehicle' : 'Vehicle ' + this.otherId) + d + ' · no risk detected' }
    }
  },
  methods: {
    pick (id) { this.pickedId = id; this.sel = null; localStorage.setItem('v2v-driver', String(id)) },
    select (id) { this.sel = this.sel === id ? null : id },
    // The ID is shown on selection: operator sees "Vehicle n · plate", an owner sees the plate / OBU number.
    selName (c) { return c.v.anon ? this.plateOf(c.v) : this.vName(c.v) },
    setCam (mode) { this.camMode = mode; localStorage.setItem('v2v-3d-view', mode) },
    zoomBy (f) { const c = this.$_cam; c.zoom = Math.min(2.5, Math.max(0.4, c.zoom * f)); if (this.$_dm) this.$_dm.dirty = true },
    resetCam () { const c = this.$_cam; c.yaw = 0; c.zoom = 1; if (this.$_dm) { this.$_dm.dirty = true } },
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
    },

    // ---------------- Driver View on the real map (MapLibre, shared loadML/mlStyle). Camera behind your car,
    // looking along its GPS heading. Every vehicle is drawn at its real GPS position, so it is on the real road.
    // Without internet, WebGL or the map library the drawn 3D scene (three.js, below) is used instead.
    dmInit () {
      const el = this.$refs.dmap
      if (!el || this.$_dm) return
      this.dmState = 'loading'
      const to = setTimeout(() => { if (this.dmState === 'loading') this.dmFail('the map did not load within 15 s' + (this.$_dm && this.$_dm.why ? ': ' + this.$_dm.why : ' (no internet?)')) }, 15000)
      this.loadML().then((ml) => {
        if (this.$_dead || this.dmState === 'off') return
        let map
        try {
          map = new ml.Map({ container: el, style: this.mlStyle(0.62), center: [78.4867, 17.385], zoom: 18.5, pitch: 58, maxPitch: 72, interactive: false, attributionControl: { compact: true }, fadeDuration: 0 })
        } catch (e) { clearTimeout(to); this.dmFail('the map needs WebGL (' + e.message + ')'); return }
        const D = { map, ml, marks: {}, edge: {}, anim: {}, cam: null, zone: { c: 0, w: 0 }, good: 0, why: '', last: performance.now(), dirty: true, settled: false }
        this.$_dm = D
        map.on('data', (e) => { if (e.dataType === 'source' && e.sourceId === 'omt' && e.tile) D.good += 1 })
        map.on('error', (e) => {
          D.why = (e && e.error && e.error.message) || D.why
          if (!D.good && !D.chk) D.chk = setTimeout(() => { if (!D.good && this.$_dm === D) this.dmFail('map tiles unavailable (' + (D.why || 'no internet?') + ')') }, 6000)
        })
        map.on('load', () => {
          clearTimeout(to)
          if (this.dmState === 'off') return
          this.dmLayers()
          // compact attribution starts folded (the "i" button opens it), so it does not cover the road
          el.querySelectorAll('.maplibregl-compact-show').forEach((x) => x.classList.remove('maplibregl-compact-show'))
          this.dmState = 'ok'
          this.$nextTick(() => { map.resize(); this.dmTarget(); this.disposeScene() })   // map is up: free the drawn scene
        })
        D.ro = new ResizeObserver(() => { map.resize(); D.dirty = true }); D.ro.observe(el)
        // drag = turn the view around your car, wheel = zoom, click = select a car (same as the drawn scene)
        let down = null
        el.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, moved: false }; el.setPointerCapture(e.pointerId) })
        el.addEventListener('pointermove', (e) => {
          if (!down) return
          const dx = e.clientX - down.x
          if (Math.abs(dx) > 4 || Math.abs(e.clientY - down.y) > 4) down.moved = true
          if (down.moved) { this.$_cam.yaw -= dx * 0.006; down.x = e.clientX; down.y = e.clientY; D.dirty = true }
        })
        el.addEventListener('pointerup', (e) => { if (down && !down.moved) this.dmPick(e); down = null })
        el.addEventListener('pointercancel', () => { down = null })
        el.addEventListener('dblclick', () => this.resetCam())
        el.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomBy(Math.exp(e.deltaY * 0.001)) }, { passive: false })
        const loop = () => { this.dmFrame(); D.raf = requestAnimationFrame(loop) }
        D.raf = requestAnimationFrame(loop)
      }).catch((e) => { clearTimeout(to); this.dmFail(e.message) })
    },
    dmFail (why) {
      this.dmErr = why
      this.dmState = 'off'
      this.dmDestroy()
      if (!this.$_t3 && !this.$_dead) this.$nextTick(() => this.initScene())   // drawn scene as the fallback
    },
    dmDestroy () {
      const D = this.$_dm
      if (!D) return
      cancelAnimationFrame(D.raf); clearTimeout(D.chk)
      if (D.ro) D.ro.disconnect()
      for (const k of Object.keys(D.marks)) D.marks[k].remove()
      try { D.map.remove() } catch (e) { /* already gone */ }
      this.$_dm = null
    },
    dmLayers () {
      const map = this.$_dm.map
      map.addSource('dv', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } })
      const k = (v) => ['==', ['get', 'k'], v]
      // ground marks and cars under the buildings
      map.addLayer({ id: 'd-zone', type: 'fill', source: 'dv', filter: k('zone'), paint: { 'fill-color': ['get', 'c'], 'fill-opacity': ['get', 'o'] } }, 'building')
      map.addLayer({ id: 'd-edge', type: 'line', source: 'dv', filter: k('edge'), paint: { 'line-color': ['get', 'c'], 'line-opacity': ['get', 'o'], 'line-width': 2.5 } }, 'building')
      map.addLayer({ id: 'd-path', type: 'fill', source: 'dv', filter: k('path'), paint: { 'fill-color': ['get', 'c'], 'fill-opacity': 0.5 } }, 'building')
      map.addLayer({ id: 'd-halo', type: 'fill', source: 'dv', filter: k('halo'), paint: { 'fill-color': ['get', 'c'], 'fill-opacity': ['get', 'o'] } }, 'building')
      map.addLayer({ id: 'd-arrow', type: 'fill', source: 'dv', filter: k('arrow'), paint: { 'fill-color': ['get', 'c'], 'fill-opacity': 0.85 } }, 'building')
      map.addLayer({ id: 'd-sel', type: 'line', source: 'dv', filter: k('sel'), paint: { 'line-color': '#f5f7fa', 'line-width': 3 } }, 'building')
      // cars are drawn before the see-through buildings: a car behind a building still shows through it
      map.addLayer({ id: 'd-body', type: 'fill-extrusion', source: 'dv', filter: k('box'), paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'] } }, 'building')
    },
    // new data: every vehicle glides from where it is drawn now to its new GPS position
    dmTarget () {
      const D = this.$_dm
      if (!D || this.dmState !== 'ok') return
      const now = performance.now()
      const seen = new Set()
      for (const v of this.vs) {
        if (!v.gpsValid || !v.online || (v.lat === 0 && v.lon === 0)) continue
        const id = String(v.id); seen.add(id)
        const to = { lat: v.lat, lon: v.lon, h: v.heading || 0 }
        const a = D.anim[id]
        D.anim[id] = { from: a ? this.dmPos(a, now) : to, to, t0: now, v }
      }
      for (const id of Object.keys(D.anim)) if (!seen.has(id)) delete D.anim[id]
      D.dirty = true
    },
    dmPos (a, now) {
      const GLIDE_MS = 280   // data every 250 ms
      const reduce = this.$_rm ? this.$_rm.matches : (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches)
      const u = reduce ? 1 : Math.min(1, (now - a.t0) / GLIDE_MS)
      const dh = ((a.to.h - a.from.h + 540) % 360) - 180
      return { lat: a.from.lat + (a.to.lat - a.from.lat) * u, lon: a.from.lon + (a.to.lon - a.from.lon) * u, h: (a.from.h + dh * u + 360) % 360 }
    },
    dmPick (e) {
      const D = this.$_dm
      if (!D) return
      const r = this.$refs.dmap.getBoundingClientRect()
      const f = D.map.queryRenderedFeatures([e.clientX - r.left, e.clientY - r.top], { layers: ['d-body', 'd-halo'] })[0]
      this.sel = f ? (Number(f.properties.id) === this.sel ? null : Number(f.properties.id)) : null
    },
    dmFrame () {
      const D = this.$_dm
      if (!D || this.dmState !== 'ok') return
      // at most 30 frames a second, none while nothing moves (data arrives at 4 Hz)
      const FRAME_MS = 1000 / 30; const GLIDE_MS = 280
      const now = performance.now()
      if (now - D.last < FRAME_MS) return
      const tone = this.view.tone
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const pulsing = !reduce && (tone === 'red' || tone === 'sos' || (this.p3.ok && this.p3.cars.some((c) => c.cls === 'crit')))
      const ids = Object.keys(D.anim)
      const gliding = ids.some((id) => now - D.anim[id].t0 < GLIDE_MS)
      if (!gliding && !D.dirty && D.settled && !pulsing) return
      D.dirty = false
      const dt = Math.min(0.1, (now - D.last) / 1000); D.last = now
      const S = this.S3; const rad = Math.PI / 180
      const pulse = reduce ? 1 : 0.6 + 0.4 * Math.sin(now / 90)
      const k = reduce ? 1 : 1 - Math.exp(-dt * 6)
      const me = this.mine; const myKey = String(this.myId)
      const live = !!(this.online && me && me.online)
      const COL = { body: { own: '#4fdcaa', oth: '#55b4ff', off: '#5d6572' }, glow: { own: '#35d49a', oth: '#36a9ff', warn: '#ffb547', crit: '#ff4545', off: '#5d6572' } }
      const toneHex = { green: '#35d49a', amber: '#ffb547', red: '#ff4545', sos: '#ff4545', off: '#5d6572' }[tone] || '#5d6572'
      const cls = {}
      for (const c of (this.p3.ok ? this.p3.cars : [])) cls[c.id] = c.cls
      const feats = []; const pos = {}
      const F = (kk, g, pr) => feats.push({ type: 'Feature', geometry: g, properties: Object.assign({ k: kk }, pr) })
      // ground geometry in a frame centred on p: f metres forward along heading h, r metres to the right
      const frame = (p) => {
        const h = p.h * rad; const mx = 111320 * Math.cos(p.lat * rad)
        const ll = (f, r) => [p.lon + (f * Math.sin(h) + r * Math.cos(h)) / mx, p.lat + (f * Math.cos(h) - r * Math.sin(h)) / 111320]
        const ring = (pts) => pts.map((q) => ll(q[0], q[1])).concat([ll(pts[0][0], pts[0][1])])
        const circle = (rr) => { const out = []; for (let i = 0; i <= 64; i++) { const a = i / 64 * 2 * Math.PI; out.push(ll(rr * Math.cos(a), rr * Math.sin(a))) } return out }
        return { ll, ring, circle }
      }
      ids.forEach((id) => {
        const a = D.anim[id]; const v = a.v; const p = this.dmPos(a, now); pos[id] = p
        const own = id === myKey
        const G = frame(p)
        const kind = own ? (live ? 'own' : 'off') : 'oth'
        const warn = own ? (tone === 'amber' ? 'warn' : (tone === 'red' || tone === 'sos' ? 'crit' : 'safe')) : (cls[v.id] || 'safe')
        const glow = warn === 'warn' || warn === 'crit' ? COL.glow[warn] : COL.glow[kind]
        F('halo', { type: 'Polygon', coordinates: [G.circle(3.4)] }, { id: v.id, c: glow, o: warn === 'crit' ? 0.3 + 0.35 * pulse : (warn === 'warn' ? 0.45 : 0.28) })
        const sp = v.speed !== null && v.speed !== undefined ? v.speed / 3.6 : 0
        if (sp >= 0.3) { const L = Math.min(6, 1.4 + sp * 0.4) * 1.0; F('arrow', { type: 'Polygon', coordinates: [G.ring([[2.8, -0.6], [2.8 + L * 0.65, 0], [2.8, 0.6], [2.8 + L * 0.25, 0]])] }, { c: COL.glow[kind] }) }
        // car drawn 1.3x real size so it reads at a glance; dark cabin on top
        F('box', { type: 'Polygon', coordinates: [G.ring([[-2.9, -1.2], [2.9, -1.2], [2.9, 1.2], [-2.9, 1.2]])] }, { id: v.id, c: COL.body[kind], b: 0.35, h: 1.45 })
        F('box', { type: 'Polygon', coordinates: [G.ring([[-1.7, -1.0], [1.15, -1.0], [1.15, 1.0], [-1.7, 1.0]])] }, { id: v.id, c: '#1d2a36', b: 1.45, h: 2.25 })
        if (v.hardBrake) for (const r of [-1, 1]) F('box', { type: 'Polygon', coordinates: [G.ring([[-2.98, r * 0.4], [-2.88, r * 0.4], [-2.88, r * 1.0], [-2.98, r * 1.0]])] }, { id: v.id, c: '#ff4b3e', b: 0.7, h: 1.15 })
        if (this.sel === v.id) F('sel', { type: 'LineString', coordinates: G.circle(3.9) }, {})
        if (own && live && me.gpsValid) {
          // zones: distance you cover in TTC_CRITICAL_S / TTC_CAUTION_S at your speed (same rule as the OBU)
          const rc = Math.max(S.ZONE_MIN_CRIT_M, sp * this.cfg.TTC_CRITICAL_S)
          const rw = Math.max(rc + S.ZONE_MIN_GAP_M, sp * this.cfg.TTC_CAUTION_S)
          D.zone.c += (rc - D.zone.c) * k; D.zone.w += (rw - D.zone.w) * k
          const crit = tone === 'red' || tone === 'sos'
          F('zone', { type: 'Polygon', coordinates: [G.circle(D.zone.c)] }, { c: '#ff4545', o: crit ? 0.1 + 0.12 * pulse : 0.1 })
          F('zone', { type: 'Polygon', coordinates: [G.circle(D.zone.w), G.circle(D.zone.c).reverse()] }, { c: '#ffb547', o: 0.07 })
          F('edge', { type: 'LineString', coordinates: G.circle(D.zone.c) }, { c: '#ff4545', o: 0.8 })
          F('edge', { type: 'LineString', coordinates: G.circle(D.zone.w) }, { c: '#ffb547', o: 0.75 })
          // path strip up to the vehicle ahead in your lane, coloured by your safety level
          let ahead = null
          for (const c of (this.p3.ok ? this.p3.cars : [])) if (c.fwd > 0 && Math.abs(c.right) < S.LANE_W / 2 && (ahead === null || c.fwd < ahead)) ahead = c.fwd
          const len = Math.max(2, ahead !== null ? Math.min(S.RANGE_M, ahead) - 4.6 : S.PATH_DEFAULT_M)
          F('path', { type: 'Polygon', coordinates: [G.ring([[3.3, -1.15], [3.3 + len, -1.15], [3.3 + len, 1.15], [3.3, 1.15]])] }, { c: toneHex })
        }
      })
      D.map.getSource('dv').setData({ type: 'FeatureCollection', features: feats })
      this.dmMarks(pos, cls)
      this.dmCamera(pos, dt)
      this.dmEdge(pos, cls)
      // label of the selected vehicle follows it on screen
      const lab = this.$refs.sel
      if (lab) {
        const p = this.sel === null ? null : pos[String(this.sel)]
        if (p && this.selInfo) {
          const q = D.map.project([p.lon, p.lat])
          lab.style.transform = 'translate(' + q.x.toFixed(1) + 'px,' + (q.y - 34).toFixed(1) + 'px) translate(-50%, -100%)'
          lab.style.opacity = '1'
        } else lab.style.opacity = '0'
      }
    },
    // small upright label above every other vehicle: number (or "Nearby") and distance
    dmMarks (pos, cls) {
      const D = this.$_dm
      const want = {}
      const myKey = String(this.myId)
      for (const c of (this.p3.ok ? this.p3.cars : [])) {
        const p = pos[String(c.id)]
        if (!p || String(c.id) === myKey) continue
        const behind = c.fwd < 0
        const key = 'l' + c.id + (behind ? 'b' : 'a'); want[key] = true
        const txt = (c.v.anon ? 'Nearby' : 'V' + c.id) + ' · ' + (c.d < 10 ? c.d.toFixed(1) : Math.round(c.d)) + ' m'
        const cl = 'dmx-lbl l-' + (cls[c.id] || 'safe')
        let mk = D.marks[key]
        if (!mk) {
          const el = document.createElement('div'); const b = document.createElement('div'); el.appendChild(b)
          mk = new D.ml.Marker({ element: el, anchor: behind ? 'top' : 'bottom', offset: [0, behind ? 16 : -26], pitchAlignment: 'viewport', rotationAlignment: 'viewport' }).setLngLat([p.lon, p.lat]).addTo(D.map)
          D.marks[key] = mk
        } else mk.setLngLat([p.lon, p.lat])
        const b = mk.getElement().firstChild
        if (b.textContent !== txt) b.textContent = txt
        if (b.className !== cl) b.className = cl
      }
      for (const key of Object.keys(D.marks)) if (!want[key]) { D.marks[key].remove(); delete D.marks[key] }
    },
    // camera: behind your car, looking along its heading (drag turns it), zoomed out to keep the nearby vehicles
    // in view, your car in the lower part of the screen. Top view: straight down, your car in the centre.
    dmCamera (pos, dt) {
      const D = this.$_dm
      const ref = pos[String(this.myId)] || pos[Object.keys(pos)[0]]
      if (!ref) { D.settled = true; return }
      const S = this.S3; const rad = Math.PI / 180; const cam = this.$_cam
      const top = this.camMode === 'top'
      let fA = 0; let fB = 0; let fS = 0; let fT = 0; let fTb = 0
      const threats = []
      for (const c of (this.p3.ok ? this.p3.cars : [])) {
        const f = c.d > S.RANGE_M ? S.RANGE_M / c.d : 1
        fA = Math.max(fA, c.fwd * f); fB = Math.max(fB, -c.fwd * f); fS = Math.max(fS, Math.abs(c.right * f))
        // a vehicle that raises a warning or danger is always kept in view, wherever it is
        if (c.cls === 'warn' || c.cls === 'crit') {
          fT = Math.max(fT, -c.fwd * f, Math.abs(c.right * f) * 0.9); fTb = Math.max(fTb, -c.fwd * f)
          if (c.d <= S.RANGE_M) threats.push(String(c.id))
        }
      }
      // metres the view must span. Driver view: the road ahead for your warning time at your speed (the tilted view
      // shows well beyond this towards the horizon), the nearest traffic ahead (up to 60 m) and only close traffic
      // behind (up to 20 m), so your car stays large at any speed. Vehicles outside the view get an edge marker
      // (dmEdge) and are in the list below the view.
      const me = this.mine
      const sp = me && me.speed !== null && me.speed !== undefined ? me.speed / 3.6 : 0
      const need = top ? (Math.max(fA, fB, fS * 0.7) + 10) * 2.2
        : Math.min(90, Math.max(sp * this.cfg.TTC_CAUTION_S * 0.7 + 14, Math.min(fA, 60) * 0.8 + 10, Math.min(fB, 20) * 1.8 + 10, Math.min(fS, 25) * 1.5 + 10, Math.min(fT, 60) * 1.9 + 12))
      const R = Math.max(26, Math.min(200, need)) * cam.zoom
      const el = this.$refs.dmap
      const H = Math.max(200, el ? el.clientHeight : 600)
      const fb = this.dmFreeBand(H)
      // MapLibre (512 px tiles): metres per pixel = 78271.517 x cos(lat) / 2^zoom. A short free band (phones, where the
      // key numbers sit at the bottom of the view) zooms out a little so the road ahead still fits.
      const mpp = R / (Math.min(H, (fb.b - fb.t) * 1.3) * (top ? 0.9 : 0.95))
      // D.zb: extra zoom-out (zoom levels) while a warning vehicle would still fall outside the free area; found by
      // checking where it lands on screen after each frame (see the end of this method)
      D.zb = D.zb || 0
      const zoom = Math.max(15, Math.min(20, Math.log2(78271.517 * Math.cos(ref.lat * rad) / mpp) - D.zb))
      const pitch = top ? 0 : 58
      const bear = (ref.h - cam.yaw / rad + 360) % 360
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      const snap = !D.cam || reduce
      const kk = (rate) => (snap ? 1 : 1 - Math.exp(-dt * rate))
      const c = D.cam || { lat: ref.lat, lon: ref.lon, b: bear, z: zoom, p: pitch }
      const before = [c.lat, c.lon, c.b, c.z, c.p]
      c.lat += (ref.lat - c.lat) * kk(8); c.lon += (ref.lon - c.lon) * kk(8)
      // follow turns closely (the camera stays behind the car, over the road, not over the buildings beside it);
      // wiggles under 2 deg are ignored
      const db = ((bear - c.b + 540) % 360) - 180
      if (snap || Math.abs(db) > 2) c.b = (c.b + (db - Math.sign(db) * (snap ? 0 : 2)) * kk(5) + 360) % 360
      c.z += (zoom - c.z) * kk(3); c.p += (pitch - c.p) * kk(4)
      D.settled = Math.abs(c.lat - before[0]) < 1e-7 && Math.abs(c.lon - before[1]) < 1e-7 && c.b === before[2] &&
        Math.abs(c.z - before[3]) < 0.002 && Math.abs(c.p - before[4]) < 0.05
      D.cam = c
      // your car sits at 70 % down the free band (driver view: most of the screen shows the road ahead) or in its
      // middle (top view); MapLibre puts the centre in the middle of the padded area
      // a warning from behind moves your car up to the middle, so the road behind you is on screen too
      const wantR = top ? 0.5 : (fTb > 6 ? 0.52 : 0.7)
      D.carR = D.carR === undefined || snap ? wantR : D.carR + (wantR - D.carR) * kk(2)
      if (Math.abs(D.carR - wantR) > 0.002) D.settled = false
      const carY = fb.t + D.carR * (fb.b - fb.t)
      const padT = Math.max(0, Math.round(2 * carY - H)); const padB = Math.max(0, Math.round(H - 2 * carY))
      D.map.jumpTo({ center: [c.lon, c.lat], zoom: c.z, bearing: c.b, pitch: c.p, padding: { top: padT, bottom: padB, left: 0, right: 0 } })
      // every warning vehicle must be inside the free area: zoom out a little more while one is not, relax when all
      // are well inside (slowly, so the view does not pump)
      const W = el ? el.clientWidth : 800
      let out = false; let tight = false
      for (const id of threats) {
        const p = pos[id]; if (!p) continue
        const q = D.map.project([p.lon, p.lat])
        if (q.y > fb.b - 40 || q.y < fb.t + 30 || q.x < 40 || q.x > W - 40) out = true
        else if (q.y > fb.b - 110 || q.y < fb.t + 80) tight = true
      }
      const zb0 = D.zb
      if (out) D.zb = Math.min(1.5, D.zb + dt * 0.9)
      else if (!tight) D.zb = Math.max(0, D.zb - dt * 0.3)
      if (D.zb !== zb0) D.settled = false
    },
    // Edge markers: a vehicle outside the view (behind you, beside you or past the top of the screen) gets a small
    // marker at the edge of the free area, with an arrow pointing towards it, its name and distance. Its map label
    // is hidden meanwhile, so a vehicle you cannot see is never missing from the screen and never shown twice.
    dmEdge (pos, cls) {
      const D = this.$_dm; const box = this.$refs.edge; const el = this.$refs.dmap
      if (!D || !box || !el) return
      const W = el.clientWidth; const H = el.clientHeight
      const fb = this.dmFreeBand(H)
      const rad = Math.PI / 180
      const MARGIN = 12; const HALF_W = 62; const HALF_H = 16
      const top = this.camMode === 'top'
      // keep markers clear of the stats panel (left) and the button column (right); measured with the free band
      const now = performance.now()
      if (!D.eb || now - D.eb.at > 500) {
        const M = el.getBoundingClientRect(); let l = 0; let r = W
        const lp = this.$refs.root && this.$refs.root.querySelector('.dv-l'); const rp = this.$refs.root && this.$refs.root.querySelector('.dv-r')
        if (lp) { const b = lp.getBoundingClientRect(); if (b.width && b.right - M.left < W * 0.4) l = b.right - M.left }
        if (rp) { const b = rp.getBoundingClientRect(); if (b.width && b.left - M.left > W * 0.6) r = b.left - M.left }
        D.eb = { l, r, at: now }
      }
      const x0 = D.eb.l + MARGIN + HALF_W; const x1 = D.eb.r - MARGIN - HALF_W
      // the map attribution button sits at the bottom centre: markers stay above it
      const y0 = fb.t + MARGIN + HALF_H; const y1 = fb.b - MARGIN - HALF_H - 28
      const cx = W / 2; const cy = fb.t + (D.carR !== undefined ? D.carR : (top ? 0.5 : 0.7)) * (fb.b - fb.t)
      const ref = pos[String(this.myId)]
      const camB = D.map.getBearing()
      const want = {}; const placed = []; const hidden = []
      if (ref && x1 > x0 && y1 > y0) {
        for (const c of (this.p3.ok ? this.p3.cars : [])) {
          const p = pos[String(c.id)]
          if (!p || c.id === this.myId) continue
          // direction from your car to this one, relative to the screen (0 = straight up)
          const dx = (p.lon - ref.lon) * 111320 * Math.cos(ref.lat * rad); const dy = (p.lat - ref.lat) * 111320
          const a = ((Math.atan2(dx, dy) / rad - camB + 540) % 360) - 180
          const fwdCam = Math.hypot(dx, dy) * Math.cos(a * rad)
          const q = D.map.project([p.lon, p.lat])
          // on screen: inside the free area and not far behind the camera (points behind it do not project sensibly)
          // (a vehicle under the stats panel or the button column counts as hidden too)
          const seen = (top || fwdCam > -40) && q.x > D.eb.l + 24 && q.x < D.eb.r - 24 && q.y > fb.t + MARGIN && q.y < fb.b - MARGIN
          for (const s of ['a', 'b']) { const mk = D.marks['l' + c.id + s]; if (mk) mk.getElement().style.visibility = seen ? '' : 'hidden' }
          if (!seen) hidden.push({ c, a })
        }
        // your car and the visible car labels are taken: markers never cover them
        const qm = D.map.project([ref.lon, ref.lat]); placed.push({ x: qm.x, y: qm.y, w: 56, h: 56 })
        const M = el.getBoundingClientRect()
        for (const k of Object.keys(D.marks)) {
          const me2 = D.marks[k].getElement()
          if (me2.style.visibility === 'hidden') continue
          const r = me2.firstChild.getBoundingClientRect()
          if (r.width) placed.push({ x: (r.left + r.right) / 2 - M.left, y: (r.top + r.bottom) / 2 - M.top, w: r.width, h: r.height })
        }
        for (const { c, a } of hidden) {
          // where the ray from your car towards the vehicle leaves the free area
          const vx = Math.sin(a * rad); const vy = -Math.cos(a * rad)
          const tx = vx > 0 ? (x1 - cx) / vx : (vx < 0 ? (x0 - cx) / vx : Infinity)
          const ty = vy > 0 ? (y1 - cy) / vy : (vy < 0 ? (y0 - cy) / vy : Infinity)
          const t = Math.max(0, Math.min(tx, ty))
          let x = Math.min(x1, Math.max(x0, cx + vx * t)); let y = Math.min(y1, Math.max(y0, cy + vy * t))
          const key = 'e' + c.id; want[key] = true
          let m = D.edge[key]
          if (!m) {
            m = document.createElement('div'); m.innerHTML = '<i></i><span></span>'
            box.appendChild(m); D.edge[key] = m
          }
          const txt = (c.v.anon ? 'Nearby' : 'V' + c.id) + ' · ' + (c.d < 10 ? c.d.toFixed(1) : Math.round(c.d)) + ' m' + (Math.abs(a) > 120 ? ' behind' : '')
          const cl = 'dmx-edge l-' + (cls[c.id] || 'safe')
          if (m.className !== cl) m.className = cl
          const sp = m.lastChild; if (sp.textContent !== txt) sp.textContent = txt
          m.firstChild.style.transform = 'rotate(' + a.toFixed(0) + 'deg)'
          // two markers on the same spot: move the later one along the edge (sideways on the top and bottom edges)
          const w = m.offsetWidth || 2 * HALF_W; const h = m.offsetHeight || 2 * HALF_H
          const flat = y <= y0 + 1 || y >= y1 - 1
          const bx = x; const by = y
          const hit = () => placed.some((o) => Math.abs(o.x - x) < (o.w + w) / 2 + 6 && Math.abs(o.y - y) < (o.h + h) / 2 + 4)
          for (let n = 0; n < 4 && hit(); n++) {
            const step = (n % 2 ? -1 : 1) * Math.ceil((n + 1) / 2)
            if (flat) x = Math.min(x1, Math.max(x0, bx + step * (w + 8))); else y = Math.min(y1, Math.max(y0, by + step * (h + 6)))
          }
          // no room along the edge (narrow screens): stack towards the centre instead
          for (let n = 1; n < 5 && hit(); n++) {
            x = bx
            y = flat ? (by >= y1 - 1 ? by - n * (h + 6) : by + n * (h + 6)) : by
            if (!flat) x = bx < cx ? bx + n * 12 : bx - n * 12
          }
          placed.push({ x, y, w, h })
          m.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%, -50%)'
        }
      }
      for (const key of Object.keys(D.edge)) if (!want[key]) { D.edge[key].remove(); delete D.edge[key] }
    },
    // Vertical band of the view that the overlay panels leave free in the middle column (where your car is drawn):
    // below the alert card, above whatever panel sits at the bottom on narrow screens. Measured twice a second.
    dmFreeBand (H) {
      const D = this.$_dm
      const now = performance.now()
      if (D.fb && D.fb.h === H && now - D.fb.at < 500) return D.fb
      const el = this.$refs.dmap; const root = this.$refs.root
      let t = 0; let b = H
      if (el && root) {
        const M = el.getBoundingClientRect()
        const cx0 = M.left + M.width * 0.38; const cx1 = M.left + M.width * 0.62
        for (const o of root.querySelectorAll('.dv-tl, .dv-alert, .dv-l, .dv-bl, .dv-br')) {
          const r = o.getBoundingClientRect()
          if (!r.width || r.right < cx0 || r.left > cx1 || r.bottom < M.top || r.top > M.bottom) continue
          if ((r.top + r.bottom) / 2 - M.top < H / 2) t = Math.max(t, r.bottom - M.top + 8); else b = Math.min(b, r.top - M.top - 8)
        }
      }
      if (b - t < H * 0.4) { t = 0; b = H }
      D.fb = { t, b, h: H, at: now }
      return D.fb
    },

    // ---------------- Three.js (served locally from node_modules/three/build at /vendor/three/)
    loadThree () {
      if (window.V2V_THREE) return Promise.resolve(window.V2V_THREE)
      if (window.$v2vThree) return window.$v2vThree
      window.$v2vThree = new Promise((resolve, reject) => {
        const s = document.createElement('script')
        const fail = (why) => { window.removeEventListener('v2v-three', ok); clearTimeout(to); window.$v2vThree = null; s.remove(); reject(new Error(why)) }
        const ok = () => { window.removeEventListener('v2v-three', ok); clearTimeout(to); resolve(window.V2V_THREE) }
        const to = setTimeout(() => fail('timed out'), 15000)
        window.addEventListener('v2v-three', ok)
        s.type = 'module'
        s.onerror = () => fail('file not found')
        s.textContent = "import * as T from '/vendor/three/three.module.js'; window.V2V_THREE = T; window.dispatchEvent(new Event('v2v-three'))"
        document.head.appendChild(s)
      })
      return window.$v2vThree
    },
    async initScene () {
      let T
      try { T = await this.loadThree() } catch (e) { this.err3 = 'The 3D view could not be loaded (' + e.message + ')'; return }
      const el = this.$refs.stage
      if (!el || this.$_t3 || this.$_dead || this.dmState === 'ok') return
      let renderer
      try { renderer = new T.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }) } catch (e) { this.err3 = 'This browser cannot show 3D graphics (WebGL is turned off)'; return }
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.toneMapping = T.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.05
      el.appendChild(renderer.domElement)

      const BG = 0x0b0e13
      const scene = new T.Scene()
      scene.background = new T.Color(BG)
      scene.fog = new T.Fog(BG, 110, 290)
      const camera = new T.PerspectiveCamera(40, 1, 0.5, 700)
      scene.add(new T.HemisphereLight(0xdfe8f7, 0x0b0d11, 1.6))
      const sun = new T.DirectionalLight(0xffffff, 1.8); sun.position.set(-30, 60, 25); scene.add(sun)

      const t3 = {
        T, renderer, scene, camera, el, cars: new Map(), scroll: [], travel: 0, last: performance.now(),
        cam: Object.assign(this.$_cam, { el: this.camMode === 'top' ? 88 : 36, R: 40 }), zone: { c: 0, w: 0, bc: -1, bw: -1 }, flow: 0,
        v3: new T.Vector3(), ray: new T.Raycaster(), ndc: new T.Vector2(),
        reduce: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      }
      this.$_t3 = t3
      this.buildShared(t3)
      this.buildWorld(t3)
      t3.own = this.buildCar(t3, true)
      t3.own.traverse((o) => { o.userData.carId = 'own' })
      scene.add(t3.own)

      const fit = () => {
        const w = el.clientWidth || 1; const h = el.clientHeight || 1
        renderer.setSize(w, h)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
      }
      fit()
      t3.ro = new ResizeObserver(fit); t3.ro.observe(el)

      // drag = rotate around your car, wheel = zoom, click = select a car
      const cv = renderer.domElement
      let down = null
      cv.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, moved: false }; cv.setPointerCapture(e.pointerId) })
      cv.addEventListener('pointermove', (e) => {
        if (!down) return
        const dx = e.clientX - down.x
        if (Math.abs(dx) > 4 || Math.abs(e.clientY - down.y) > 4) down.moved = true
        if (down.moved) { t3.cam.yaw -= dx * 0.006; down.x = e.clientX; down.y = e.clientY }
      })
      cv.addEventListener('pointerup', (e) => { if (down && !down.moved) this.pickAt(e); down = null })
      cv.addEventListener('pointercancel', () => { down = null })
      cv.addEventListener('dblclick', () => this.resetCam())
      cv.addEventListener('wheel', (e) => { e.preventDefault(); t3.cam.zoom = Math.min(2.5, Math.max(0.4, t3.cam.zoom * Math.exp(e.deltaY * 0.001))) }, { passive: false })

      this.$_frame = () => this.frame()
      t3.raf = requestAnimationFrame(this.$_frame)
    },
    pickAt (e) {
      const t3 = this.$_t3
      const r = t3.renderer.domElement.getBoundingClientRect()
      t3.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
      t3.ray.setFromCamera(t3.ndc, t3.camera)
      const hit = t3.ray.intersectObjects([t3.own, ...t3.cars.values()], true).find((h) => h.object.userData.carId !== undefined && h.object.userData.pick)
      if (!hit) { this.sel = null; return }
      const id = hit.object.userData.carId === 'own' ? (this.mine ? this.mine.id : null) : hit.object.userData.carId
      this.select(id)
    },
    glowTexture (T, inner, outer) {
      const c = document.createElement('canvas'); c.width = c.height = 128
      const g = c.getContext('2d')
      const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64)
      gr.addColorStop(0, inner); gr.addColorStop(1, outer)
      g.fillStyle = gr; g.fillRect(0, 0, 128, 128)
      const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace
      return t
    },
    roadCanvas () {
      const S = this.S3; const pxm = 24
      const W = Math.round(S.LANE_W * S.LANES * pxm); const H = Math.round(S.TILE_M * pxm)
      const c = document.createElement('canvas'); c.width = W; c.height = H
      const g = c.getContext('2d')
      g.fillStyle = '#23272e'; g.fillRect(0, 0, W, H)
      for (let i = 0; i < 1400; i++) { g.fillStyle = 'rgba(255,255,255,' + (0.012 + 0.03 * Math.random()).toFixed(3) + ')'; g.fillRect(Math.random() * W, Math.random() * H, 1.5, 1.5) }
      const lw = 0.15 * pxm
      g.fillStyle = 'rgba(214,220,228,.85)'
      g.fillRect(0.35 * pxm, 0, lw, H); g.fillRect(W - 0.35 * pxm - lw, 0, lw, H)
      for (let i = 1; i < S.LANES; i++) g.fillRect(i * S.LANE_W * pxm - lw / 2, 0, lw, S.DASH_M * pxm)
      return c
    },
    chevronCanvas () {
      const c = document.createElement('canvas'); c.width = 64; c.height = 64
      const g = c.getContext('2d')
      g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 0, 64, 64)
      g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 7; g.lineCap = 'round'; g.lineJoin = 'round'
      g.beginPath(); g.moveTo(16, 40); g.lineTo(32, 24); g.lineTo(48, 40); g.stroke()
      return c
    },
    buildShared (t3) {
      const { T } = t3
      const W = 1.82
      const body = new T.Shape()
      body.moveTo(-2.05, 0.34); body.lineTo(2.02, 0.34); body.lineTo(2.1, 0.74)
      body.quadraticCurveTo(2.06, 0.97, 1.55, 1.0); body.lineTo(-1.8, 1.03)
      body.quadraticCurveTo(-2.12, 1.0, -2.1, 0.78); body.lineTo(-2.05, 0.34)
      const bg = new T.ExtrudeGeometry(body, { depth: W - 0.24, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 4, curveSegments: 10 })
      bg.translate(0, 0, -(W - 0.24) / 2); bg.rotateY(Math.PI / 2)
      const cab = new T.Shape()
      cab.moveTo(-1.6, 0.98); cab.lineTo(1.0, 0.98); cab.quadraticCurveTo(0.55, 1.5, 0.22, 1.53)
      cab.lineTo(-1.15, 1.53); cab.quadraticCurveTo(-1.48, 1.5, -1.6, 0.98)
      const cg = new T.ExtrudeGeometry(cab, { depth: W - 0.5, bevelEnabled: true, bevelThickness: 0.08, bevelSize: 0.06, bevelSegments: 3, curveSegments: 10 })
      cg.translate(0, 0, -(W - 0.5) / 2); cg.rotateY(Math.PI / 2)
      const wheel = new T.CylinderGeometry(0.34, 0.34, 0.26, 20); wheel.rotateZ(Math.PI / 2)
      const arrow = new T.Shape(); arrow.moveTo(-0.6, 0); arrow.lineTo(0, 1); arrow.lineTo(0.6, 0); arrow.lineTo(0, 0.35); arrow.lineTo(-0.6, 0)
      const ring = (a, b, n) => { const g = new T.RingGeometry(a, b, n); g.rotateX(-Math.PI / 2); return g }
      t3.geo = {
        body: bg, cab: cg, wheel, light: new T.BoxGeometry(0.5, 0.1, 0.06),
        blob: new T.PlaneGeometry(2.7, 5.4).rotateX(-Math.PI / 2), halo: new T.PlaneGeometry(4.6, 7.4).rotateX(-Math.PI / 2),
        arrow: new T.ShapeGeometry(arrow).rotateX(-Math.PI / 2), selRing: ring(3.0, 3.25, 64),
        roof: new T.BoxGeometry(W - 0.66, 0.05, 1.25)
      }
      t3.mat = {
        glass: new T.MeshStandardMaterial({ color: 0x26364a, roughness: 0.15, metalness: 0.5 }),
        wheel: new T.MeshStandardMaterial({ color: 0x0e1014, roughness: 0.8 }),
        head: new T.MeshBasicMaterial({ color: 0xf2f6ff }),
        tail: new T.MeshBasicMaterial({ color: 0xff3b3b }),
        blob: new T.MeshBasicMaterial({ map: this.glowTexture(T, 'rgba(0,0,0,.75)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }),
        sel: new T.MeshBasicMaterial({ color: 0xf5f7fa, transparent: true, opacity: 0.9, depthWrite: false })
      }
      t3.glowTex = this.glowTexture(T, 'rgba(255,255,255,1)', 'rgba(255,255,255,0)')
      // your own OBU vehicle is always green, every other vehicle always blue;
      // the glow under a car shows the OBU warning (amber / red)
      t3.col = {
        body: { own: 0x4fdcaa, oth: 0x55b4ff, off: 0x5d6572 },
        glow: { own: 0x35d49a, oth: 0x36a9ff, warn: 0xffb547, crit: 0xff4545, off: 0x5d6572 }
      }
    },
    buildWorld (t3) {
      const { T, scene, renderer } = t3
      const S = this.S3; const RW = S.LANE_W * S.LANES
      const ground = new T.Mesh(new T.PlaneGeometry(1400, 1400).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ color: 0x0f1216, roughness: 1 }))
      ground.position.y = -0.03; scene.add(ground)
      const tex = new T.CanvasTexture(this.roadCanvas())
      tex.colorSpace = T.SRGBColorSpace; tex.wrapT = T.RepeatWrapping; tex.repeat.set(1, S.ROAD_LEN_M / S.TILE_M)
      tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
      scene.add(new T.Mesh(new T.PlaneGeometry(RW, S.ROAD_LEN_M).rotateX(-Math.PI / 2), new T.MeshStandardMaterial({ map: tex, roughness: 0.92 })))
      t3.roadTex = tex
      const walkM = new T.MeshStandardMaterial({ color: 0x2c3138, roughness: 0.9 })
      const walkG = new T.BoxGeometry(3.2, 0.18, S.ROAD_LEN_M)
      for (const s of [-1, 1]) { const w = new T.Mesh(walkG, walkM); w.position.set(s * (RW / 2 + 1.6), 0.09, 0); scene.add(w) }
      // illustrative city blocks and street lamps; they scroll past at your real speed
      const hash = (n) => { const x = Math.sin(n * 127.1) * 43758.5453; return x - Math.floor(x) }
      const bldM = new T.MeshStandardMaterial({ color: 0x1a1f27, roughness: 0.85 })
      const winM = new T.MeshBasicMaterial({ color: 0x1e2531 })
      const poleG = new T.CylinderGeometry(0.07, 0.09, 6.5, 8); const poleM = new T.MeshStandardMaterial({ color: 0x3a414c, roughness: 0.6 })
      const lampG = new T.BoxGeometry(0.9, 0.12, 0.3); const lampM = new T.MeshBasicMaterial({ color: 0xd8ecff })
      for (const s of [-1, 1]) {
        for (let i = 0; i < 28; i++) {
          const h = 5 + 14 * hash(i * 7 + (s > 0 ? 3 : 11)); const dx = 9 + 8 * hash(i * 3 + s); const dz = 13 + 6 * hash(i * 5 + 2 * s)
          const b = new T.Group()
          const box = new T.Mesh(new T.BoxGeometry(dx, h, dz), bldM); box.position.y = h / 2; b.add(box)
          const face = new T.Mesh(new T.PlaneGeometry(dz * 0.8, h * 0.6), winM)
          face.rotation.y = -s * Math.PI / 2; face.position.set(-s * (dx / 2 + 0.02), h / 2, 0); b.add(face)
          b.position.set(s * (RW / 2 + 3.2 + 6 + dx / 2), 0, -S.SPAN_M + i * (2 * S.SPAN_M / 28))
          scene.add(b); t3.scroll.push(b)
        }
        for (let i = 0; i < 20; i++) {
          const p = new T.Group()
          const pole = new T.Mesh(poleG, poleM); pole.position.y = 3.25; p.add(pole)
          const lamp = new T.Mesh(lampG, lampM); lamp.position.set(-s * 0.4, 6.5, 0); p.add(lamp)
          p.position.set(s * (RW / 2 + 0.8), 0, -S.SPAN_M + i * (2 * S.SPAN_M / 20) + 7)
          scene.add(p); t3.scroll.push(p)
        }
      }
      // zones around your car (geometry rebuilt when the radius changes)
      const zm = (c, o) => new T.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false })
      t3.zones = { crit: new T.Mesh(new T.BufferGeometry(), zm(0xff4545, 0.08)), warn: new T.Mesh(new T.BufferGeometry(), zm(0xffb547, 0.045)), critL: new T.Mesh(new T.BufferGeometry(), zm(0xff4545, 0.75)), warnL: new T.Mesh(new T.BufferGeometry(), zm(0xffb547, 0.7)), safeL: new T.Mesh(new T.BufferGeometry(), zm(0x35d49a, 0.5)) }
      Object.values(t3.zones).forEach((z, i) => { z.position.y = 0.03 + i * 0.003; z.renderOrder = 1; scene.add(z) })
      // path strip ahead of your car
      const ct = new T.CanvasTexture(this.chevronCanvas()); ct.wrapT = T.RepeatWrapping; ct.colorSpace = T.SRGBColorSpace
      t3.path = new T.Mesh(new T.PlaneGeometry(2.3, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: ct, color: 0x35d49a, transparent: true, opacity: 0.55, depthWrite: false }))
      t3.path.position.y = 0.05; t3.path.renderOrder = 2; scene.add(t3.path)
    },
    buildCar (t3, own) {
      const { T, geo, mat } = t3
      const g = new T.Group()
      const bodyM = new T.MeshStandardMaterial({ color: own ? t3.col.body.own : t3.col.body.oth, roughness: 0.35, metalness: 0.2 })
      const haloM = new T.MeshBasicMaterial({ map: t3.glowTex, color: own ? t3.col.glow.own : t3.col.glow.oth, transparent: true, opacity: 0.5, depthWrite: false, blending: T.AdditiveBlending })
      const arrowM = new T.MeshBasicMaterial({ color: own ? t3.col.glow.own : t3.col.glow.oth, transparent: true, opacity: 0.85, depthWrite: false })
      const add = (geom, m, x, y, z, pick) => { const o = new T.Mesh(geom, m); o.position.set(x, y, z); o.userData.pick = !!pick; g.add(o); return o }
      add(geo.blob, mat.blob, 0, 0.02, 0)
      const halo = add(geo.halo, haloM, 0, 0.025, 0); halo.renderOrder = 3
      add(geo.body, bodyM, 0, 0, 0, true)
      add(geo.cab, mat.glass, 0, 0, 0, true)
      add(geo.roof, bodyM, 0, 1.6, 0.46, true)
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(geo.wheel, mat.wheel, sx * 0.83, 0.34, sz * 1.35)
      for (const sx of [-1, 1]) { add(geo.light, mat.head, sx * 0.55, 0.78, -2.17); add(geo.light, mat.tail, sx * 0.55, 0.82, 2.17) }
      const arrow = add(geo.arrow, arrowM, 0, 0.05, -2.6); arrow.renderOrder = 3
      const ring = add(geo.selRing, mat.sel, 0, 0.04, 0); ring.visible = false
      g.userData = { bodyM, haloM, arrowM, halo, arrow, ring, tx: 0, tz: 0, th: 0, cls: '' }
      return g
    },
    // kind: 'own' | 'oth' | 'off' (body + arrow colour); warning: 'safe' | 'warn' | 'crit' (glow colour)
    setStatus (car, kind, warning) {
      const u = car.userData
      const key = kind + '/' + warning
      if (u.cls === key) return
      u.cls = key
      const t3 = this.$_t3
      u.bodyM.color.setHex(t3.col.body[kind])
      u.arrowM.color.setHex(t3.col.glow[kind])
      u.haloM.color.setHex(warning === 'warn' || warning === 'crit' ? t3.col.glow[warning] : t3.col.glow[kind])
    },
    setArrow (car, speedMs) {
      const a = car.userData.arrow
      if (speedMs === null || speedMs < 0.3) { a.visible = false; return }
      a.visible = true
      a.scale.set(0.9, 1, Math.min(6, 1.4 + speedMs * 0.4))
    },
    setZones (t3, rc, rw) {
      const z = t3.zone
      if (Math.abs(rc - z.bc) < 0.2 && Math.abs(rw - z.bw) < 0.2) return
      z.bc = rc; z.bw = rw
      const { T } = t3
      const ring = (a, b) => new T.RingGeometry(a, b, 96).rotateX(-Math.PI / 2)
      const set = (m, g) => { m.geometry.dispose(); m.geometry = g }
      set(t3.zones.crit, new T.CircleGeometry(rc, 96).rotateX(-Math.PI / 2))
      set(t3.zones.warn, ring(rc, rw))
      set(t3.zones.critL, ring(Math.max(0, rc - 0.18), rc))
      set(t3.zones.warnL, ring(Math.max(0, rw - 0.18), rw))
      set(t3.zones.safeL, ring(rw + 0.6, rw + 0.8))
    },
    frame () {
      const t3 = this.$_t3
      if (!t3) return
      t3.raf = requestAnimationFrame(this.$_frame)
      const now = performance.now(); const dt = Math.min(0.1, (now - t3.last) / 1000); t3.last = now
      const k = t3.reduce ? 1 : 1 - Math.exp(-dt * 6)
      const S = this.S3; const p = this.p3; const me = this.mine
      const live = !!(this.online && me && me.online)
      const v = live && me.speed !== null && me.speed !== undefined ? me.speed / 3.6 : 0
      const rad = Math.PI / 180
      const tone = this.view.tone
      const toneHex = { green: 0x35d49a, amber: 0xffb547, red: 0xff4545, sos: 0xff4545, off: 0x5d6572 }[tone] || 0x5d6572
      const pulse = t3.reduce ? 1 : 0.6 + 0.4 * Math.sin(now / 90)

      // world scrolls past at your real speed (lane marks, buildings, lamps)
      if (!t3.reduce && v > 0) {
        t3.travel += v * dt
        t3.roadTex.offset.y = (t3.travel / S.TILE_M) % 1
        for (const o of t3.scroll) { o.position.z += v * dt; if (o.position.z > S.SPAN_M) o.position.z -= 2 * S.SPAN_M }
      }

      // your car: always in the centre
      const own = t3.own
      this.setStatus(own, live ? 'own' : 'off', tone === 'amber' ? 'warn' : (tone === 'red' || tone === 'sos' ? 'crit' : 'safe'))
      own.userData.haloM.opacity = (tone === 'red' || tone === 'sos') ? 0.45 + 0.35 * pulse : 0.55
      this.setArrow(own, live ? v : null)
      own.userData.ring.visible = live && this.sel === me.id

      // nearby vehicles: real GPS offset from you, real heading relative to yours
      const want = new Set()
      let fA = 0; let fB = 0; let fS = 0; let ahead = null
      for (const c of (p.ok ? p.cars : [])) {
        want.add(c.id)
        const f = c.d > S.RANGE_M ? S.RANGE_M / c.d : 1
        const tx = c.right * f; const tz = -c.fwd * f; const th = -c.relH * rad
        let car = t3.cars.get(c.id)
        if (!car) {
          car = this.buildCar(t3, false)
          car.traverse((o) => { o.userData.carId = c.id })
          car.position.set(tx, 0, tz); car.rotation.y = th
          t3.scene.add(car); t3.cars.set(c.id, car)
        }
        Object.assign(car.userData, { tx, tz, th })
        this.setStatus(car, 'oth', c.cls)
        this.setArrow(car, c.speedMs)
        car.userData.haloM.opacity = c.cls === 'crit' ? 0.4 + 0.45 * pulse : (c.cls === 'warn' ? 0.6 : 0.4)
        car.userData.ring.visible = this.sel === c.id
        fA = Math.max(fA, -tz); fB = Math.max(fB, tz); fS = Math.max(fS, Math.abs(tx))
        if (c.fwd > 0 && Math.abs(c.right) < S.LANE_W / 2 && (!ahead || c.fwd < ahead)) ahead = c.fwd
      }
      for (const [id, car] of t3.cars) {
        if (want.has(id)) continue
        car.userData.bodyM.dispose(); car.userData.haloM.dispose(); car.userData.arrowM.dispose()
        t3.scene.remove(car); t3.cars.delete(id)
      }
      for (const car of t3.cars.values()) {
        const u = car.userData
        car.position.x += (u.tx - car.position.x) * k
        car.position.z += (u.tz - car.position.z) * k
        const dh = Math.atan2(Math.sin(u.th - car.rotation.y), Math.cos(u.th - car.rotation.y))
        car.rotation.y += dh * k
      }

      // zones: distance you cover in TTC_CRITICAL_S / TTC_CAUTION_S at your current speed
      const zv = live && me.gpsValid
      Object.values(t3.zones).forEach((z) => { z.visible = zv })
      if (zv) {
        const rc = Math.max(S.ZONE_MIN_CRIT_M, v * this.cfg.TTC_CRITICAL_S)
        const rw = Math.max(rc + S.ZONE_MIN_GAP_M, v * this.cfg.TTC_CAUTION_S)
        t3.zone.c += (rc - t3.zone.c) * k; t3.zone.w += (rw - t3.zone.w) * k
        this.setZones(t3, t3.zone.c, t3.zone.w)
        t3.zones.crit.material.opacity = (tone === 'red' || tone === 'sos') ? 0.08 + 0.1 * pulse : 0.08
      }

      // path strip: up to the vehicle ahead in your lane, coloured by your safety level
      t3.path.visible = live
      if (live) {
        const len = Math.max(2, ahead !== null ? Math.min(S.RANGE_M, ahead) - 4.6 : S.PATH_DEFAULT_M)
        t3.path.scale.z = len; t3.path.position.z = -(2.4 + len / 2)
        t3.path.material.color.setHex(toneHex)
        t3.path.material.map.repeat.y = len / 3
        if (!t3.reduce && v > 0.3) { t3.flow -= dt * Math.max(0.8, v / 3); t3.path.material.map.offset.y = t3.flow % 1 }
      }

      // camera orbits your car (always the centre of the view) and zooms out to keep every vehicle visible
      const cam = t3.cam
      // keep every placed vehicle in frame. Tilted view: the road ahead is foreshortened, so vehicles
      // ahead need less zoom-out than vehicles behind. Top view: half the view height is about R * tan(20 deg).
      const top = this.camMode === 'top'
      const need = top ? (Math.max(fA, fB, fS * 0.7) + 10) * 2.2 : Math.max(fA * 1.15, fB * 2.4, fS * 2.2) + 18
      const R0 = Math.max(34, Math.min(260, need)) * cam.zoom
      cam.R += (R0 - cam.R) * (t3.reduce ? 1 : k * 0.6)
      cam.el += ((top ? 88 : 36) - cam.el) * k
      const el = cam.el * rad
      t3.camera.position.set(Math.sin(cam.yaw) * Math.cos(el) * cam.R, Math.sin(el) * cam.R, Math.cos(cam.yaw) * Math.cos(el) * cam.R)
      t3.camera.lookAt(0, 0, 0)

      t3.renderer.render(t3.scene, t3.camera)

      // label of the selected vehicle follows it on screen
      const lab = this.$refs.sel
      if (lab) {
        const sc = this.sel === null ? null : (me && this.sel === me.id ? own : t3.cars.get(this.sel))
        if (sc && this.selInfo) {
          const q = t3.v3.set(sc.position.x, 2.6, sc.position.z).project(t3.camera)
          if (q.z < 1) {
            lab.style.transform = 'translate(' + ((q.x * 0.5 + 0.5) * t3.el.clientWidth).toFixed(1) + 'px,' + ((-q.y * 0.5 + 0.5) * t3.el.clientHeight).toFixed(1) + 'px) translate(-50%, -100%)'
            lab.style.opacity = '1'
          } else lab.style.opacity = '0'
        } else lab.style.opacity = '0'
      }
    },
    disposeScene () {
      const t3 = this.$_t3
      if (!t3) return
      this.$_t3 = null
      cancelAnimationFrame(t3.raf)
      if (t3.ro) t3.ro.disconnect()
      t3.scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose()
        const ms = Array.isArray(o.material) ? o.material : (o.material ? [o.material] : [])
        ms.forEach((m) => { if (m.map) m.map.dispose(); m.dispose() })
      })
      t3.glowTex.dispose()
      t3.renderer.dispose()
      t3.renderer.forceContextLoss()
      t3.renderer.domElement.remove()
    }
  }
}
</script>

<style>
/* In-car display: always dark (like a real instrument cluster). Palette: #080A0F / #11151D, blue #36A9FF,
   safe #35D49A, warning #FFB547, danger #FF4545, text #F5F7FA. Colour is used only for state. */
.hud { --tc: #35d49a; --hb: #080a0f; --hp: #11151d; --hp2: #161b25; --hl: rgba(255, 255, 255, .08); --ht: #f5f7fa; --hm: #a3adbb; --hf: #8892a1; --ha: #36a9ff;
  --ok: #35d49a; --wa: #ffb547; --cr: #ff4545;
  position: relative; display: flex; flex-direction: column; gap: 14px; min-height: calc(100vh - 104px); padding: 14px; border-radius: 16px; color: var(--ht); font-family: var(--font);
  background: var(--hb); border: 1px solid var(--hl); font-feature-settings: "tnum"; }
.hud:fullscreen { border-radius: 0; min-height: 100vh; padding: 16px; overflow: auto; }
.hud.t-green { --tc: var(--ok); } .hud.t-amber { --tc: var(--wa); } .hud.t-red, .hud.t-sos { --tc: var(--cr); } .hud.t-off { --tc: #7f8a99; }
.hud button:focus-visible { outline: 2px solid var(--ha); outline-offset: 2px; }

/* ---- the 3D scene ---- */
.dv { position: relative; height: clamp(480px, calc(100vh - 150px), 900px); border-radius: 14px; overflow: hidden; background: #0b0e13; border: 1px solid var(--hl); }
.hud:fullscreen .dv { height: calc(100vh - 32px); }
/* full screen = driving mode: only the scene; vehicle details appear when a car is tapped */
.hud:fullscreen .hud-low { display: none; }
.dv-stage { position: absolute; inset: 0; cursor: grab; touch-action: none; }
.dv-map { position: absolute; inset: 0; cursor: grab; touch-action: none; }
.dv-map:active { cursor: grabbing; }
.dv-map .maplibregl-ctrl-bottom-right { right: 50%; transform: translateX(50%); }
.dv-map .maplibregl-ctrl-attrib { background: rgba(14, 18, 25, .7); color: var(--hf); font-size: 11px; }
.dv-map .maplibregl-ctrl-attrib a { color: var(--hm); }
.dmx-lbl { padding: 3px 9px; border-radius: 8px; font: 600 12px var(--font); white-space: nowrap; color: var(--ht); background: rgba(14, 18, 25, .86); border: 1px solid var(--hl); border-left: 3px solid var(--ha); pointer-events: none; }
.dv-edge { position: absolute; inset: 0; z-index: 2; pointer-events: none; overflow: hidden; }
.dmx-edge { position: absolute; left: 0; top: 0; display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px 4px 6px; border-radius: 999px; font: 600 12px var(--font); white-space: nowrap; color: var(--ht); background: rgba(14, 18, 25, .9); border: 1px solid var(--hl); box-shadow: 0 0 0 1px rgba(0, 0, 0, .25); }
.dmx-edge i { display: grid; place-items: center; width: 20px; height: 20px; border-radius: 50%; background: color-mix(in srgb, var(--ha) 22%, transparent); }
.dmx-edge i::before { content: ''; border: 5px solid transparent; border-bottom: 8px solid var(--ha); border-top-width: 0; margin-top: -2px; }
.dmx-edge.l-warn { border-color: var(--wa); } .dmx-edge.l-warn i { background: color-mix(in srgb, var(--wa) 22%, transparent); } .dmx-edge.l-warn i::before { border-bottom-color: var(--wa); }
.dmx-edge.l-crit { border-color: var(--cr); color: #ffd0d0; } .dmx-edge.l-crit i { background: color-mix(in srgb, var(--cr) 22%, transparent); } .dmx-edge.l-crit i::before { border-bottom-color: var(--cr); }
.dmx-lbl.l-warn { border-left-color: var(--wa); } .dmx-lbl.l-crit { border-left-color: var(--cr); color: #ffd0d0; }
.dv-stage:active { cursor: grabbing; }
.dv-stage canvas { display: block; }
.dv-glass { background: rgba(14, 18, 25, .74); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); border: 1px solid var(--hl); border-radius: 14px; }

.dv-tl { position: absolute; top: 16px; left: 16px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; max-width: calc(50% - 180px); }
.dv-speed { display: flex; align-items: stretch; border-radius: 14px; overflow: hidden; border: 1px solid var(--hl); background: rgba(14, 18, 25, .8); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); }
.dv-sv { padding: 6px 14px 6px 16px; font-size: 40px; font-weight: 600; line-height: 1.1; letter-spacing: -.02em; }
.dv-sv small { font-size: 13px; font-weight: 500; color: var(--hm); margin-left: 5px; letter-spacing: 0; }
.dv-lvl { display: grid; place-items: center; padding: 0 16px; background: var(--tc); color: #0a0f14; font-size: 15px; font-weight: 700; transition: background .25s; }
.dv-drv { display: inline-flex; align-items: center; gap: 8px; padding: 8px 14px; font-size: 13.5px; font-weight: 600; min-height: 44px; }
.dv-drv i, .dv-seg button i { width: 8px; height: 8px; border-radius: 50%; }
.dv-seg { padding: 4px; gap: 2px; }
.dv-seg button { border: 0; background: none; color: var(--hm); font: 600 13.5px var(--font); padding: 6px 12px; border-radius: 10px; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; min-height: 36px; transition: background .15s, color .15s; }
.dv-seg button:hover { color: var(--ht); }
.dv-seg button.on { background: rgba(255, 255, 255, .1); color: var(--ht); }

.dv-alert { position: absolute; z-index: 3; top: 16px; left: 50%; transform: translateX(-50%); display: flex; align-items: center; gap: 14px; padding: 12px 20px 12px 14px; min-width: 300px; max-width: min(520px, calc(100% - 32px)); border-top: 3px solid var(--tc); transition: border-color .25s; }
.dv-alert-ic { width: 46px; height: 46px; border-radius: 12px; display: grid; place-items: center; flex: none; color: var(--tc); background: color-mix(in srgb, var(--tc) 16%, transparent); }
.dv-word { font-size: clamp(22px, 2.4vw, 32px); font-weight: 700; line-height: 1.1; letter-spacing: -.02em; }
.dv-sub { font-size: 14px; color: var(--hm); margin-top: 2px; }
.hud.t-red .dv-alert, .hud.t-sos .dv-alert { animation: dv-pulse 1s ease-in-out infinite; }
@keyframes dv-pulse { 50% { background: rgba(80, 18, 20, .82); } }

.dv-l { position: absolute; left: 16px; top: 50%; transform: translateY(-50%); display: flex; flex-direction: column; gap: 4px; padding: 8px; }
.dv-stat { display: flex; align-items: center; gap: 12px; padding: 8px 10px; }
.dv-stat .v-icon { color: var(--hm); }
.dv-stat b { display: block; font-size: 24px; font-weight: 600; line-height: 1.1; letter-spacing: -.01em; }
.dv-stat b small { font-size: 12px; color: var(--hm); margin-left: 3px; font-weight: 500; }
.dv-stat b.warn { color: var(--wa); } .dv-stat b.crit { color: var(--cr); }
.dv-stat span { font-size: 12px; color: var(--hf); }

/* controls sit top-right so the legend (bottom-right) can never cover them */
.dv-r { position: absolute; z-index: 4; right: 16px; top: 16px; display: flex; flex-direction: column; gap: 10px; }
.dv-btn { width: 48px; height: 48px; border-radius: 14px; border: 1px solid var(--hl); background: rgba(14, 18, 25, .74); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); color: var(--hm); display: grid; place-items: center; cursor: pointer; transition: color .15s, border-color .15s, background .15s; }
.dv-btn:hover { color: var(--ht); background: rgba(30, 36, 47, .85); }
.dv-btn.on { color: var(--ha); border-color: rgba(54, 169, 255, .5); }

.dv-bl { position: absolute; left: 16px; bottom: 16px; display: flex; align-items: center; gap: 14px; padding: 10px 16px 10px 10px; }
.dv-comp { width: 52px; height: 52px; flex: none; }
.c-ring { fill: none; stroke: #313846; stroke-width: 2; }
.c-n { fill: var(--hm); font: 700 9px var(--font); text-anchor: middle; }
.c-arrow { fill: var(--ha); }
.c-rot { transition: transform .5s cubic-bezier(.2, 0, 0, 1); }
.dv-head { font-size: 16px; font-weight: 600; }
.dv-ind { display: flex; gap: 6px; margin-top: 6px; flex-wrap: wrap; }
.dv-ind > span { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 600; padding: 3px 8px; border-radius: 6px; background: rgba(255, 255, 255, .05); color: var(--hm); }
.dv-ind > span i { width: 6px; height: 6px; border-radius: 50%; background: var(--hf); }
.dv-ind > span.ok i { background: var(--ok); } .dv-ind > span.bad i { background: var(--cr); } .dv-ind > span.bad { color: #ffb0b0; }
.dv-ind > span.sim { color: var(--wa); background: rgba(255, 181, 71, .12); letter-spacing: .04em; }

.dv-br { position: absolute; right: 16px; bottom: 16px; padding: 10px 14px; max-width: 340px; }
.dv-more { display: inline-flex; align-items: center; gap: 6px; margin-top: 6px; padding: 4px 0; min-height: 32px; border: 0; background: none; color: var(--hm); font: 600 12px var(--font); cursor: pointer; }
.dv-more:hover { color: var(--ht); }
.dv-leg { display: flex; gap: 12px; flex-wrap: wrap; font-size: 12.5px; font-weight: 600; }
.dv-leg span { display: inline-flex; align-items: center; gap: 6px; }
.dv-leg i { width: 12px; height: 12px; border-radius: 50%; }
.z-crit { background: rgba(255, 69, 69, .35); box-shadow: inset 0 0 0 2px var(--cr); }
.z-warn { background: rgba(255, 181, 71, .25); box-shadow: inset 0 0 0 2px var(--wa); }
.z-safe { box-shadow: inset 0 0 0 2px var(--ok); }
.dv-leg2 { margin-top: 6px; }
.c-own { background: var(--ok); } .c-oth { background: var(--ha); }
.dv-note { font-size: 11.5px; color: var(--hf); margin-top: 6px; line-height: 1.4; }

.dv-tag { position: absolute; z-index: 2; left: 0; top: 0; opacity: 0; pointer-events: none; padding: 7px 12px; border-radius: 10px; background: rgba(14, 18, 25, .9); border: 1px solid var(--hl); border-left: 3px solid var(--ok); white-space: nowrap; transition: opacity .15s; will-change: transform; }
.dv-tag.own { border-left-color: var(--ok); } .dv-tag.oth { border-left-color: var(--ha); }
.dv-tag-n { font-size: 14px; font-weight: 700; }
.dv-tag-l { font-size: 12px; color: var(--hm); }

.dv-msg { position: absolute; left: 50%; top: 68%; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 10px; padding: 10px 16px; border-radius: 12px; background: rgba(14, 18, 25, .85); border: 1px solid var(--hl); color: var(--hm); font-size: 14px; max-width: calc(100% - 32px); text-align: center; pointer-events: none; }
.dv-msg.soft { top: auto; bottom: 96px; }

/* ---- below the scene ---- */
.hud-low { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 14px; }
.hud-panel { background: var(--hp); border: 1px solid var(--hl); border-radius: 14px; padding: 14px 16px; min-width: 0; display: flex; flex-direction: column; gap: 10px; }
.hud-ph { display: flex; align-items: center; gap: 8px; font-size: 11.5px; font-weight: 600; text-transform: uppercase; letter-spacing: .08em; color: var(--hf); }
.hud-ph-r { margin-left: auto; text-transform: none; letter-spacing: 0; font-weight: 500; }
.hud-empty { color: var(--hm); font-size: 14px; padding: 8px 0; }
.hud-rows { display: flex; flex-direction: column; gap: 8px; }
.hud-row { display: grid; grid-template-columns: 12px minmax(0, 1fr) auto; grid-template-areas: "dot n d" ". w1 w1" ". w2 w2"; column-gap: 10px; row-gap: 2px; align-items: center; text-align: left; font: inherit; color: var(--ht); background: var(--hp2); border: 1px solid var(--hl); border-radius: 12px; padding: 10px 14px; cursor: pointer; min-height: 44px; transition: border-color .15s, background .15s; }
.hud-row:hover { background: #1b212c; }
.hud-row.sel { border-color: rgba(255, 255, 255, .35); }
.hud-row.warn { border-color: rgba(255, 181, 71, .6); } .hud-row.crit { border-color: rgba(255, 69, 69, .7); }
.hud-row-dot { grid-area: dot; width: 10px; height: 10px; border-radius: 50%; background: var(--ok); }
.hud-row-dot.warn { background: var(--wa); } .hud-row-dot.crit { background: var(--cr); }
.hud-row-n { grid-area: n; font-weight: 600; font-size: 14px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hud-row-d { grid-area: d; font-weight: 600; font-size: 18px; }
.hud-row-w { font-size: 12.5px; color: var(--hm); }
.hud-row-w:nth-of-type(4) { grid-area: w1; } .hud-row-w:nth-of-type(5) { grid-area: w2; }
.hud-strip { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.hud-chip { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; padding: 6px 12px; border-radius: 8px; background: var(--hp2); border: 1px solid var(--hl); color: var(--hm); }
.hud-chip.ok .v-icon { color: var(--ok); }
.hud-chip.warn { color: #ffd08a; border-color: rgba(255, 181, 71, .4); background: rgba(255, 181, 71, .08); }
.hud-chip.crit { color: #ffb0b0; border-color: rgba(255, 69, 69, .45); background: rgba(255, 69, 69, .1); }
.hud-chip.info { color: #9fd3ff; }
.hud-th { font-size: 12.5px; color: var(--hm); }
.hud-note { font-size: 11.5px; color: var(--hf); margin-top: auto; }

@media (max-width: 1024px) { .dv-tl { max-width: none; right: 16px; } .dv-alert { top: 84px; } .dv-l { top: auto; bottom: 96px; transform: none; flex-direction: row; } .dv-stat b { font-size: 20px; } .dv-br { display: none; } .hud-low { grid-template-columns: 1fr; } }
@media (max-width: 640px) { .hud { padding: 8px; } .dv { height: clamp(460px, calc(100vh - 120px), 760px); } .dv-sv { font-size: 28px; padding: 6px 12px; } .dv-lvl { display: none; } .dv-speed { border-left: 4px solid var(--tc); } .dv-tl { flex-wrap: nowrap; left: 8px; right: 8px; top: 8px; gap: 6px; } .dv-seg button { padding: 6px 9px; } .dv-alert { top: 74px; } .dv-alert { min-width: 0; width: calc(100% - 32px); } .dv-l { left: 8px; right: 8px; justify-content: space-between; padding: 4px; } .dv-stat { padding: 6px; gap: 6px; } .dv-stat .v-icon { display: none; } .dv-bl { display: none; } .dv-r { right: 8px; top: 156px; } .dv-btn { width: 44px; height: 44px; } }
/* phones: the speed box keeps its full "km/h"; the vehicle picker buttons get narrower (still 44 px targets) */
@media (max-width: 420px) { .dv-speed { flex: none; } .dv-seg { min-width: 0; } .dv-seg button { padding: 6px 6px; gap: 5px; min-width: 44px; justify-content: center; } }
@media (prefers-reduced-motion: reduce) { .hud *, .hud .dv-alert { animation: none !important; transition: none !important; } }
</style>
