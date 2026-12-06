<template>
  <div class="vx twx">
    <!-- title bar: what, where, data source -->
    <div class="twx-bar">
      <div class="twx-bar-l"><v-icon icon="mdi-road-variant" size="20"></v-icon><b>V2V Digital Twin</b></div>
      <div class="twx-bar-c"><b>{{ placeParts.names }}</b><span v-if="placeParts.coord">{{ placeParts.coord }}</span></div>
      <div class="twx-bar-r">
        <div class="vx-seg" role="group" aria-label="Data source">
          <button :class="{ on: !simOn }" :aria-pressed="!simOn" @click="setSim(false)"><v-icon icon="mdi-access-point" size="16"></v-icon>Live</button>
          <button :class="{ on: simOn }" :aria-pressed="simOn" @click="setSim(true, simScenario)"><v-icon icon="mdi-flask-outline" size="16"></v-icon>Simulation</button>
        </div>
        <select v-if="simOn" class="vx-select twx-scn" aria-label="Simulation scenario" :value="simScenario" @change="setSim(true, $event.target.value)">
          <option v-for="s in scenarios" :key="s.k" :value="s.k">{{ s.t }}</option>
        </select>
        <span class="vx-badge" :class="srcBadge.cls">{{ srcBadge.text }}</span>
        <button class="vx-btn sm twx-win" title="Open a separate window with live gateway data" @click="openWindow(false)"><v-icon icon="mdi-open-in-new" size="16"></v-icon>Live window</button>
        <button class="vx-btn sm twx-win" title="Open a separate window running the simulation" @click="openWindow(true)"><v-icon icon="mdi-open-in-new" size="16"></v-icon>Simulation window</button>
      </div>
    </div>

    <!-- HERO: the digital twin scene with overlay panels -->
    <div class="twx-hero" :class="'w' + (link ? link.warn : 0)">
      <div ref="stage" class="twx-stage">
        <div v-show="view === 'aerial'" class="twx-aerial" inert :style="{ perspective: tilt.p + 'px' }" aria-hidden="true"><div ref="map" class="twx-tilt" :style="{ transform: 'rotateX(' + tilt.deg + 'deg)' }"></div></div>
        <!-- 3D twin: isometric city block drawn from the live/simulated model. Vehicles always sit in a lane of the
             road; the road follows the reference vehicle, so a real (curving) route is shown straightened. -->
        <!-- 3D twin on the real map: OpenStreetMap roads and buildings (MapLibre GL), vehicles at their GPS position -->
        <div v-show="mlState !== 'off'" ref="ml" class="twx-ml" :style="{ visibility: view === '3d' && mlState === 'ok' && scene ? 'visible' : 'hidden' }" inert aria-hidden="true"></div>
        <svg v-if="view === '3d' && mlState !== 'ok' && iso" class="twx-iso" aria-hidden="true">
          <defs>
            <radialGradient id="twx-glow" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="#1b2a38"></stop><stop offset="1" stop-color="#0a1118"></stop></radialGradient>
          </defs>
          <rect x="0" y="0" :width="iso.w" :height="iso.h" fill="url(#twx-glow)"></rect>
          <g class="iso-world" :style="{ transform: 'translate(' + iso.tx + 'px,' + iso.ty + 'px)' }">
            <path v-for="(d, i) in iso.blocks" :key="'bk' + i" :d="d" class="iso-block"></path>
            <path :d="iso.road" class="iso-road"></path>
            <path v-for="(d, i) in iso.cross" :key="'cr' + i" :d="d" class="iso-road"></path>
            <path v-for="(d, i) in iso.walks" :key="'sw' + i" :d="d" class="iso-walk"></path>
            <path v-for="(d, i) in iso.zebra" :key="'zb' + i" :d="d" class="iso-zebra"></path>
            <path v-for="(d, i) in iso.yellow" :key="'yl' + i" :d="d" class="iso-yellow"></path>
            <path v-for="(d, i) in iso.dashes" :key="'ds' + i" :d="d" class="iso-dash" :style="{ strokeDasharray: iso.dashPx }"></path>
            <path v-for="(d, i) in iso.arrowsPaint" :key="'ap' + i" :d="d" class="iso-paint"></path>
            <g v-for="b in iso.far" :key="b.key">
              <path :d="b.w" class="iso-bw"></path><path :d="b.s" class="iso-bs"></path><path :d="b.t" class="iso-bt"></path>
              <path :d="b.winS" class="iso-win" :style="{ strokeDasharray: iso.winPx }"></path><path :d="b.winW" class="iso-win dim" :style="{ strokeDasharray: iso.winPx }"></path>
            </g>
            <g v-for="t in iso.treesFar" :key="t.key"><path :d="t.trunk" class="iso-trunk"></path><ellipse :cx="t.x" :cy="t.y" :rx="t.r" :ry="t.r * 0.9" class="iso-tree"></ellipse></g>
            <g v-for="hz in iso.hazards" :key="'hz' + hz.name" :transform="'translate(' + hz.x + ',' + hz.y + ')'">
              <ellipse rx="12" ry="6" class="iso-hz-base"></ellipse><path d="M0 -22 L9 0 H-9 Z" class="tw-haz"></path><text y="-4" text-anchor="middle" class="tw-haz-t">!</text>
            </g>
            <path v-if="iso.link" :d="iso.link.d" class="iso-link"></path>
            <path v-if="iso.link" :d="iso.link.d" class="tw-pkt"></path>
            <g v-for="c in iso.cars" :key="'car' + c.id" class="iso-car" :style="{ transform: 'translate(' + c.sx + 'px,' + c.sy + 'px)' }">
              <path :d="c.path" class="iso-path" :class="'p-' + c.cls"></path>
              <path :d="c.head" class="iso-head" :class="'p-' + c.cls"></path>
              <ellipse v-if="c.sos" :rx="c.ringRx" :ry="c.ringRy" class="iso-sos"></ellipse>
              <ellipse v-if="c.sos" :rx="c.ringRx" :ry="c.ringRy" class="iso-sos iso-sos2"></ellipse>
              <path :d="c.shadow" class="iso-shadow"></path>
              <path v-for="(f, i) in c.faces" :key="i" :d="f.d" :fill="f.fill" class="iso-face"></path>
              <path v-if="c.brake" :d="c.tail" class="iso-tail"></path>
              <g :transform="'translate(0,' + c.ly + ')'">
                <rect :x="-c.lw / 2" y="-13" :width="c.lw" height="24" rx="4" class="iso-lbl" :class="'l-' + c.cls"></rect>
                <text y="4" text-anchor="middle" class="iso-lbl-t">{{ c.label }}</text>
              </g>
            </g>
            <g v-if="iso.gap" class="iso-car" :style="{ transform: 'translate(' + iso.gap.x + 'px,' + iso.gap.y + 'px)' }">
              <rect :x="-(iso.gap.text.length * 3.6 + 12)" y="-12" :width="iso.gap.text.length * 7.2 + 24" height="22" rx="11" class="iso-gap" :class="'l-' + iso.gap.cls"></rect>
              <text y="4" text-anchor="middle" class="iso-gap-t">{{ iso.gap.text }}</text>
            </g>
            <g v-for="b in iso.near" :key="b.key">
              <path :d="b.w" class="iso-bw"></path><path :d="b.s" class="iso-bs"></path><path :d="b.t" class="iso-bt"></path>
              <path :d="b.winS" class="iso-win" :style="{ strokeDasharray: iso.winPx }"></path>
            </g>
            <g v-for="t in iso.treesNear" :key="t.key"><path :d="t.trunk" class="iso-trunk"></path><ellipse :cx="t.x" :cy="t.y" :rx="t.r" :ry="t.r * 0.9" class="iso-tree"></ellipse></g>
          </g>
          <text v-if="iso.w >= 640" :x="iso.w - 14" :title="mlErr" :y="iso.h - 12" text-anchor="end" class="iso-note">{{ simOn ? 'Simulated traffic' : 'Live positions' }} · drawn road (real map {{ mlState === 'loading' ? 'loading' : 'unavailable' }}), straight along the direction of travel</text>
        </svg>
        <div class="twx-vignette"></div>
        <div v-if="!scene" class="twx-empty" role="status">
          <v-icon :icon="emptyState.icon" size="34"></v-icon>
          <b>{{ emptyState.title }}</b>
          <div>{{ emptyState.text }}</div>
          <button v-if="!simOn" class="vx-btn" @click="setSim(true, simScenario)"><v-icon icon="mdi-flask-outline" size="18"></v-icon>Start simulation</button>
        </div>
        <div v-else-if="view === 'aerial' && mapErr" class="twx-empty" role="status"><v-icon icon="mdi-map-marker-off" size="30"></v-icon>Aerial view unavailable: {{ mapErr }}</div>
      </div>

      <!-- left column: module diagram, plus the vehicle table when the hero is too narrow to centre it -->
      <div class="twx-lcol">
      <!-- overlay: V2V communication module -->
      <section ref="ovTl" class="twx-ov twx-ov-tl" aria-label="V2V communication module">
        <header><span>V2V Communication Module</span><em :class="'t-' + linkQ.cls">{{ gw ? 'ID: OBU-' + gw.id + ' GW' : 'No gateway' }}</em></header>
        <div class="twx-mod">
          <div class="twx-node" :class="nodeCls(vA)"><v-icon icon="mdi-car-side" size="26"></v-icon><b>{{ shortName(vA, 'No OBU') }}</b><small>OBU</small></div>
          <div class="twx-arrow" :class="{ live: linkLive }"><small>BSM</small><i></i><i class="rev"></i><small>Events</small></div>
          <div class="twx-node" :class="linkLive ? 'ok' : 'down'"><v-icon icon="mdi-access-point" size="26"></v-icon><b>SX1281</b><small>2.4 GHz LoRa</small></div>
          <div class="twx-arrow" :class="{ live: linkLive }"><small>BSM</small><i></i><i class="rev"></i><small>ACK</small></div>
          <div class="twx-node" :class="nodeCls(vB)"><v-icon icon="mdi-car-connected" size="26"></v-icon><b>{{ shortName(vB, 'No OBU') }}</b><small>{{ vB && vB.isGateway ? 'Gateway' : 'OBU' }}</small></div>
          <div class="twx-arrow" :class="{ live: online }"><small>Modbus</small><i></i></div>
          <div class="twx-node" :class="streamOk ? 'ok' : 'down'"><v-icon icon="mdi-server-network" size="26"></v-icon><b>SCADA</b><small>Node-RED</small></div>
        </div>
        <footer>V2V status: <b :class="'t-' + linkQ.cls">{{ linkQ.text }}</b><span>Latency: <b>{{ link && link.latency !== null ? fx(link.latency, 0, ' ms') : '—' }}</b></span><span>RF {{ cfg.RF_FREQ_MHZ }} MHz · SF{{ cfg.RF_SF }}</span></footer>
      </section>

      <!-- overlay: vehicle table -->
      <section ref="ovTc" class="twx-ov twx-ov-tc" aria-label="Vehicles">
        <table>
          <caption class="twx-sr">Vehicles in the twin{{ simOn ? ' (simulated)' : '' }}</caption>
          <thead><tr><th>Vehicle</th><th>Speed</th><th>Heading</th><th>State</th></tr></thead>
          <tbody>
            <tr v-for="v in vs" :key="'vt' + v.id">
              <td><span class="vx-dot" :style="{ background: vHex(v.id) }"></span>{{ shortName(v) }}</td>
              <td class="vx-num">{{ fx(v.speed, 0) }} <small>km/h</small></td>
              <td>{{ v.gpsValid ? v.dir : 'No fix' }}</td>
              <td><b :class="'t-' + vState(v).cls">{{ vState(v).text }}</b></td>
            </tr>
            <tr v-if="!vs.length"><td colspan="4" class="vx-faint">No vehicles reporting</td></tr>
          </tbody>
        </table>
      </section>
      </div>

      <!-- overlay: collision risk dashboard -->
      <section ref="ovTr" class="twx-ov twx-ov-tr" :class="'sf-' + safety.state.toLowerCase()" aria-label="Collision risk dashboard">
        <header><span>Collision Risk Control</span></header>
        <div class="twx-cells">
          <div><small>Time to collision</small><b class="vx-num"><v-icon icon="mdi-timer-outline" size="15"></v-icon>{{ link && link.ttc !== null ? fx(link.ttc, 1) + ' s' : '—' }}</b></div>
          <div><small>Current state</small><b class="twx-sc" role="status" aria-live="polite">{{ stateText }}</b></div>
          <div><small>Gap</small><b class="vx-num">{{ link ? fx(link.distance, 1) + ' m' : '—' }}</b></div>
        </div>
        <div class="twx-graph">
          <div class="twx-graph-h"><span>Last 2 minutes</span><span class="twx-gk"><span><i class="k-gap"></i>Gap</span><span><i class="k-pdr"></i>Delivery {{ link ? fx(link.pdr, 0, '%') : '—' }}</span></span></div>
          <svg viewBox="0 0 300 90" preserveAspectRatio="none">
            <line v-for="g in [0.5, 30, 60, 89.5]" :key="'g' + g" x1="0" x2="300" :y1="g" :y2="g" class="twx-gl"></line>
            <rect v-if="warnBand" :x="warnBand.x" :width="warnBand.w" y="0" height="90" class="twx-band"></rect>
            <path v-if="distSeries.length > 1" :d="spark(distSeries, 300, 84, 0, distMax) + 'L300 90 L0 90 Z'" transform="translate(0,3)" class="twx-area"></path>
            <path v-if="distSeries.length > 1" :d="spark(distSeries, 300, 84, 0, distMax)" transform="translate(0,3)" class="twx-line"></path>
            <path v-if="pdrSeries.length > 1" :d="spark(pdrSeries, 300, 84, 0, 100)" transform="translate(0,3)" class="twx-line2"></path>
          </svg>
          <div class="twx-graph-f"><span>Gap 0 – {{ Math.round(distMax) }} m</span><span>Delivery 0 – 100 %</span></div>
        </div>
        <div class="twx-cells two">
          <div><small>Closing speed</small><b class="vx-num"><v-icon icon="mdi-trending-up" size="15"></v-icon>{{ closing === null ? '—' : fx(closing, 0) + ' km/h' }}</b></div>
          <div><small>Active alerts</small><b class="vx-num" :class="m && m.alarms.critical ? 't-crit' : ''"><v-icon icon="mdi-alert" size="15"></v-icon>{{ m ? m.alarms.active : '—' }}</b></div>
        </div>
      </section>

      <!-- overlay: digital twin status -->
      <div ref="ovBc" class="twx-ov twx-ov-bc">
        <span><small>Digital Twin</small><b>{{ vA && vB ? 'ID: V2V-' + vA.id + vB.id : (vA ? 'ID: V2V-' + vA.id : '—') }}</b></span>
        <span><small>Data</small><b :class="'t-' + dataSrc.cls">{{ dataSrc.text }}</b></span>
        <span><small>V2V status</small><b :class="'t-' + linkQ.cls">{{ linkQ.text }}</b></span>
        <span><small>Latency</small><b class="vx-num">{{ link && link.latency !== null ? fx(link.latency, 0, ' ms') : '—' }}</b></span>
        <span><small>Signal</small><b class="vx-num">{{ link ? link.rssi + ' dBm' : '—' }}</b></span>
      </div>

      <div ref="ovBl" class="twx-ov twx-ov-bl vx-seg" role="group" aria-label="Scene view">
        <button :class="{ on: view === '3d' }" :aria-pressed="view === '3d'" @click="setView('3d')">3D Twin</button>
        <button :class="{ on: view === 'aerial' }" :aria-pressed="view === 'aerial'" @click="setView('aerial')">Satellite</button>
      </div>
    </div>

    <!-- bottom row -->
    <div class="twx-low">
      <!-- sensor network overlay -->
      <section class="twx-panel twx-sensors" aria-label="Sensor network">
        <header><span>Sensor Network Overlay</span></header>
        <div class="twx-sens">
          <ul class="twx-sens-l">
            <li v-for="s in sensorSummary" :key="s.k"><i :class="'d-' + s.cls"></i><div><b>{{ s.k }}</b><small>Status: {{ s.text }}<br>Coverage: {{ s.cov }}</small></div></li>
          </ul>
          <svg class="twx-plan" viewBox="0 0 220 170" role="img" :aria-label="'Plan of ' + vs.length + ' vehicles with sensor status'">
            <rect x="0" y="0" width="220" height="170" class="pl-bg"></rect>
            <g class="pl-st"><path v-for="i in 5" :key="'h' + i" :d="'M0 ' + (i * 32 - 8) + ' H220'"></path><path v-for="i in 6" :key="'v' + i" :d="'M' + (i * 38 - 14) + ' 0 V170'"></path></g>
            <path class="pl-road" d="M0 85 H220"></path>
            <text v-if="!plan.length" x="110" y="128" text-anchor="middle" class="pl-t pl-none">No vehicle placed</text>
            <line v-if="plan.length > 1" :x1="plan[0].x" :y1="plan[0].y" :x2="plan[1].x" :y2="plan[1].y" class="pl-link"></line>
            <g v-for="p in plan" :key="'pl' + p.id" :transform="'translate(' + p.x + ',' + p.y + ') scale(' + p.s + ')'">
              <circle r="26" class="pl-range"></circle>
              <circle v-for="(s, j) in p.dots" :key="j" :cx="[-9, 9, -9, 9][j]" :cy="[-9, -9, 9, 9][j]" r="5" :class="'pd-' + s"></circle>
              <text y="-32" text-anchor="middle" class="pl-t" :style="{ fontSize: (13 / p.s).toFixed(1) + 'px' }">{{ p.name }}</text>
            </g>
          </svg>
        </div>
      </section>

      <!-- analytics -->
      <section class="twx-panel twx-ana" aria-label="V2V data analytics">
        <header><span>V2V Data Analytics</span></header>
        <div class="twx-ana-g">
          <div class="twx-sub">
            <div class="twx-sub-h"><span>Real-time message rate</span><em>msg/s</em></div>
            <svg viewBox="0 0 260 120" class="twx-bars" preserveAspectRatio="none" role="img" :aria-label="'Messages per second, received ' + fx(lastRx, 1)">
              <line v-for="g in [10, 45, 80, 115]" :key="'bg' + g" x1="24" x2="260" :y1="g" :y2="g" class="twx-gl"></line>
              <text v-for="(g, i) in [10, 45, 80, 115]" :key="'bt' + g" x="0" :y="g + 4" class="twx-ax">{{ Math.round(rateMax * (3 - i) / 3) }}</text>
              <g v-for="(b, i) in rateBars" :key="'rb' + i" :transform="'translate(' + (30 + i * 29) + ',0)'">
                <rect x="0" :width="11" :y="rateY(b.tx)" :height="115 - rateY(b.tx)" class="bar-tx"></rect>
                <rect x="13" :width="11" :y="rateY(b.rx)" :height="115 - rateY(b.rx)" class="bar-rx" :class="{ low: b.rx < bsmHz * 0.7 }"></rect>
              </g>
            </svg>
            <div class="twx-key"><span><i class="k-tx"></i>Sent</span><span><i class="k-rx"></i>Received</span><span>Expected {{ bsmHz }}/s</span></div>
          </div>
          <div class="twx-sub">
            <div class="twx-sub-h"><span>Speed by vehicle</span><em>{{ avgSpeedAll === null ? '—' : fx(avgSpeedAll, 0) + ' km/h avg' }}</em></div>
            <div class="twx-hbars">
              <div v-for="b in speedBars" :key="'sb' + b.id" class="twx-hbar">
                <span>{{ b.name }}</span>
                <div><i class="now" :style="{ width: b.now + '%', background: b.color }"></i><i class="avg" :style="{ width: b.avg + '%' }"></i></div>
                <b class="vx-num">{{ fx(b.speed, 0) }}</b>
              </div>
              <div v-if="!speedBars.length" class="vx-faint">No speed data</div>
            </div>
            <div class="twx-key"><span><i class="k-now"></i>Now</span><span><i class="k-avg"></i>2-min average</span></div>
          </div>
          <div class="twx-sub twx-gauge-w">
            <div class="twx-sub-h"><span>Link Quality Index</span></div>
            <div class="twx-gauge" :class="'g-' + lqi.cls">
              <svg viewBox="0 0 200 112" aria-hidden="true">
                <path d="M18 102 A82 82 0 0 1 182 102" pathLength="100" class="twx-g-bg"></path>
                <path v-if="lqi.score !== null" d="M18 102 A82 82 0 0 1 182 102" pathLength="100" class="twx-g-fg" :stroke-dasharray="lqi.score + ' 100'"></path>
              </svg>
              <div class="twx-g-v"><b class="vx-num">{{ lqi.score === null ? '—' : lqi.score }}</b><span>/100</span></div>
            </div>
            <div class="twx-g-t">{{ lqi.text }}</div>
          </div>
          <div class="twx-sub">
            <div class="twx-sub-h"><span>Anomaly Detection</span><button class="vx-link twx-more" aria-label="All alarms and events" @click="go('/alarms')">All</button></div>
            <ul class="twx-anom" aria-live="polite">
              <li v-for="(e, i) in anomalies" :key="e.ts + '-' + i" :class="'a-' + sevCls(e.sev)">
                <v-icon :icon="sevCls(e.sev) === 'crit' ? 'mdi-alert-octagon' : 'mdi-alert'" size="16"></v-icon>
                <span><b>{{ e.sev === 'CRITICAL' ? 'Alert' : 'Warning' }}:</b> {{ e.title }} <small>{{ e.who }} · {{ clock(e.ts) }}</small></span>
              </li>
              <li v-if="!anomalies.length" class="a-ok"><v-icon icon="mdi-check-circle-outline" size="16"></v-icon><span>No active anomalies<small v-if="m && m.events.length">Last event: {{ m.events[0].title }} · {{ clock(m.events[0].ts) }}</small></span></li>
            </ul>
          </div>
        </div>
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
      view: ({ aerial: 'aerial', '3d': '3d' })[localStorage.getItem('v2v-twin-view')] || '3d',
      odo: 0,
      // 3D map state: loading | ok | off (no library, no WebGL or no internet: the drawn scene is shown instead)
      mlState: 'loading', mlErr: '',
      // aerial camera tilt; the same numbers drive the CSS 3D transform and the camera maths in twinFollow
      tilt: { p: 1300, deg: 42 },
      // free area of the hero (px, relative to the scene) that no overlay panel covers; see measureFrame
      fr: null,
      scenarios: [
        { k: 'normal', t: 'Normal driving' }, { k: 'closing', t: 'Closing in' },
        { k: 'brake', t: 'Hard braking ahead' }, { k: 'hazard', t: 'Road hazard' }, { k: 'crash', t: 'Crash and SOS' }
      ]
    }
  },
  mounted () {
    document.documentElement.classList.add('v2v-twin')
    this.mapInit(this.$refs.map).then(() => this.twinMapSetup())
    this.$_rm = window.matchMedia('(prefers-reduced-motion: reduce)')
    this.mlInit()
    // overlays and the scene change size with the window and the sidebar: re-measure the free area
    this.$_fro = new ResizeObserver(() => { this.measureFrame(); this.twinFollow() })
    this.$_fro.observe(this.$el)
    this.$nextTick(() => this.measureFrame())
  },
  unmounted () {
    this.$_dead = true
    this.mlDestroy()
    if (this.$_fro) { this.$_fro.disconnect(); this.$_fro = null }
    document.documentElement.classList.remove('v2v-twin')
  },
  watch: {
    m (nv) {
      // odometer of the reference vehicle: moves the 3D city past the vehicles at their real speed
      const now = Date.now()
      const ref = this.vs.find((v) => v.mine) || this.vs.find((v) => v.isGateway) || this.vs[0]
      if (this.$_odoT && ref && ref.speed) this.odo += ref.speed / 3.6 * Math.min(1, (now - this.$_odoT) / 1000)
      this.$_odoT = now
      this.measureFrame(); this.mapUpdate(); this.twinLabels(); this.twinFollow(); this.mlTarget()
    }
  },
  computed: {
    gw () { return this.m && this.m.gateway },
    link () { return this.m && this.m.link },
    linkQ () { return this.m ? this.m.linkQuality : { cls: 'unk', text: 'Unknown' } },
    linkLive () { return !!(this.link && this.online && this.link.ageMs < 2000) },
    bsmHz () { return Math.round(1000 / this.cfg.BSM_PERIOD_MS) },
    vA () { return this.vs.find((v) => v.mine) || this.vs.find((v) => v.isGateway) || this.vs[0] || null },
    vB () { return this.vs.find((v) => this.vA && v.id !== this.vA.id) || null },
    placeParts () {
      const p = this.vs.filter((v) => v.gpsValid)
      if (!p.length) return { names: this.isOwner ? 'My drive' : (this.vs.length ? this.vs.map((v) => this.shortName(v)).join(' ↔ ') : 'No vehicles reporting'), coord: '' }
      const lat = p.reduce((a, v) => a + v.lat, 0) / p.length; const lon = p.reduce((a, v) => a + v.lon, 0) / p.length
      return { names: this.isOwner ? 'My drive' : (p.length > 2 ? p.length + ' vehicles in radio range' : p.map((v) => this.shortName(v)).join(' ↔ ')), coord: lat.toFixed(5) + ' N, ' + lon.toFixed(5) + ' E' }
    },
    srcBadge () {
      if (this.simOn) return { cls: 's-warn', text: 'SIM · browser' }
      if (!this.m) return { cls: 's-unk', text: 'Connecting' }
      if (!this.streamOk) return { cls: 's-crit', text: 'SCADA offline' }
      if (!this.online) return { cls: 's-crit', text: 'Gateway offline' }
      return this.m.source.kind === 'live' ? { cls: 's-ok', text: 'LIVE · ' + this.m.source.port } : { cls: 's-warn', text: 'Firmware SIM_MODE' }
    },
    safety () {
      const s = this.m ? this.m.safety : { state: 'UNKNOWN', title: 'Waiting for data', detail: '', items: [] }
      return this.streamOk ? s : { state: 'UNKNOWN', title: 'No live data', detail: '', items: [] }
    },
    // hero source label: the scene itself says whether it shows simulated or live data
    dataSrc () {
      if (this.simOn) return { cls: 'warn', text: 'Simulated' }
      if (!this.streamOk) return { cls: 'unk', text: 'No feed' }
      if (!this.online) return { cls: 'crit', text: 'Gateway offline' }
      return this.m.source.kind === 'live' ? { cls: 'ok', text: 'Live' } : { cls: 'warn', text: 'Firmware SIM' }
    },
    emptyState () {
      if (!this.m) {
        return this.simOn
          ? { icon: 'mdi-timer-sand', title: 'Starting the simulation…', text: 'The browser simulation is preparing the first frame.' }
          : { icon: 'mdi-timer-sand', title: 'Waiting for data…', text: 'No model from SCADA yet. Check that Node-RED is running and the gateway is plugged in.' }
      }
      if (!this.streamOk) return { icon: 'mdi-lan-disconnect', title: 'SCADA feed lost', text: 'No update for more than 5 seconds. The twin shows nothing rather than stale positions.' }
      if (!this.online) return { icon: 'mdi-access-point-off', title: 'Gateway offline', text: 'SCADA is running but the OBU #2 gateway is not answering on the serial port.' }
      return { icon: 'mdi-crosshairs-question', title: 'No GPS fix yet', text: 'No vehicle has a GPS fix, so the twin cannot place them. GPS needs a clear view of the sky.' }
    },
    stateText () { return { SAFE: 'Safe', WARNING: 'Warning', CRITICAL: 'Critical', UNKNOWN: 'Unknown' }[this.safety.state] || 'Unknown' },
    closing () {
      const sc = this.scene
      if (!sc || sc.cars.length < 2) return null
      // the two vehicles of the V2V link (the gap and TTC shown beside it belong to that pair), else the first two
      const lk = this.link
      const pair = lk ? sc.cars.filter((c) => c.id === lk.a || c.id === lk.b) : []
      const [back, front] = (pair.length === 2 ? pair : sc.cars).slice().sort((a, b) => a.x - b.x)
      if (back.speed === null || front.speed === null) return null
      return Math.max(0, back.speed - front.speed)
    },
    distSeries () { return this.h && this.h.dist ? this.h.dist.slice(-60) : [] },
    pdrSeries () { return this.h && this.h.pdr ? this.h.pdr.slice(-60) : [] },
    distMax () { const v = this.distSeries.filter((x) => x !== null); return Math.max(20, ...v) * 1.1 },
    // shaded band on the gap chart: the newest stretch where a collision warning is active
    warnBand () { return this.link && this.link.warn ? { x: 250, w: 50 } : null },
    rateBars () {
      if (!this.h || !this.h.rxr) return []
      const tx = this.h.txr.slice(-8); const rx = this.h.rxr.slice(-8)
      return rx.map((r, i) => ({ tx: tx[i] || 0, rx: r || 0 }))
    },
    rateMax () { return Math.max(this.bsmHz * 1.5, ...this.rateBars.map((b) => Math.max(b.tx, b.rx))) },
    lastRx () { const b = this.rateBars; return b.length ? b[b.length - 1].rx : null },
    speedBars () {
      const mx = Math.max(60, ...this.vs.map((v) => v.speed || 0)) * 1.1
      return this.vs.map((v) => {
        const hv = this.h && this.h.v && this.h.v[v.id]
        const a = hv ? this.avg(hv.spd.slice(-60)) : null
        return { id: v.id, name: this.shortName(v), speed: v.speed, color: this.vHex(v.id), now: Math.min(100, (v.speed || 0) / mx * 100), avg: a === null ? 0 : Math.min(100, a / mx * 100) }
      })
    },
    avgSpeedAll () { const v = this.vs.map((x) => x.speed).filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null },
    // active alarms only: an anomaly leaves the list as soon as its condition clears
    anomalies () { return this.m && this.streamOk ? this.m.alarms.list.filter((a) => !a.cleared).slice(0, 4) : [] },
    lqi () {
      const l = this.link
      if (!l || !this.streamOk) return { score: null, cls: 'unk', text: 'No link to rate' }
      const rs = Math.max(0, Math.min(100, (l.rssi + 100) / 60 * 100))
      const fr = l.ageMs < 500 ? 100 : (l.ageMs < 2000 ? 60 : 0)
      const score = Math.round(0.6 * (l.pdr || 0) + 0.25 * rs + 0.15 * fr)
      if (score >= 80) return { score, cls: 'ok', text: 'Good: messages arrive reliably' }
      if (score >= 60) return { score, cls: 'warn', text: 'Fair: some messages lost' }
      return { score, cls: 'crit', text: 'Poor: warnings may arrive late' }
    },
    sensorSummary () {
      const own = this.vs.filter((v) => !v.anon)
      const n = this.vs.length
      const live = (v) => v.online && this.online
      const gps = this.vs.filter((v) => v.gpsValid).length
      const radio = this.vs.filter(live).length
      const imuOk = this.gw ? this.gw.imuOk : null
      const lowBat = own.filter((v) => v.lowBattery).length
      return [
        { k: 'GPS', cls: !n ? 'unk' : (gps === n ? 'ok' : 'warn'), text: !n ? 'Unknown' : (gps === n ? 'Fix' : 'Fix missing'), cov: gps + ' of ' + n + ' vehicles' },
        { k: 'IMU', cls: imuOk === null ? 'unk' : (imuOk ? 'ok' : 'crit'), text: imuOk === null ? 'Unknown' : (imuOk ? 'OK' : 'Fault'), cov: 'gateway reports health' },
        { k: 'V2V Radio', cls: !n ? 'unk' : (radio === n ? 'ok' : 'crit'), text: !n ? 'Unknown' : (radio === n ? 'Active' : 'Not heard'), cov: radio + ' of ' + n + ' heard' },
        { k: 'Battery', cls: !own.length ? 'unk' : (lowBat ? 'crit' : 'ok'), text: !own.length ? 'Unknown' : (lowBat ? 'Low' : 'OK'), cov: own.map((v) => v.battery + ' %').join(', ') || '—' }
      ]
    },
    // mini plan: vehicles placed by the road-view projection, scaled into the small panel
    plan () {
      const sc = this.scene
      if (!sc) return []
      // vehicles in road order, evenly spaced (a long convoy would not fit to scale); smaller with more vehicles
      const cars = sc.cars.slice().sort((a, b) => a.x - b.x)
      const n = cars.length; const sc2 = n > 2 ? 0.72 : 1
      return cars.map((c, i) => {
        const v = this.vs.find((x) => x.id === c.id)
        const st = (ok, bad) => (ok === null ? 'unk' : (ok ? 'ok' : bad))
        const live = v.online && this.online
        return {
          id: c.id, name: n > 2 ? this.shortName(v).replace('Vehicle ', 'V') : this.shortName(v), s: sc2,
          x: n > 1 ? Math.round((n > 2 ? 30 : 50) + i * ((n > 2 ? 160 : 120) / (n - 1))) : 110, y: 85,
          dots: [st(v.gpsValid, 'warn'), st(v.anon ? null : (v.isGateway && this.gw ? this.gw.imuOk : live), 'crit'), st(live, 'crit'), st(v.anon || v.battery === null ? null : !v.lowBattery, 'crit')]
        }
      })
    },
    // 3D twin (isometric). World metres: x = along the road in the direction of travel, y = left of it,
    // z = up. Indian roads keep left, so the vehicles travel in the lanes on the +y side. The city (blocks,
    // cross streets every 140 m, buildings, trees) is generated from the block number, so it is stable.
    iso () {
      const placed = this.vs.filter((v) => v.gpsValid && !(v.lat === 0 && v.lon === 0))
      if (!placed.length) return null
      const ref = placed.find((v) => v.mine) || placed.find((v) => v.isGateway) || placed[0]
      const hr = (ref.heading || 0) * Math.PI / 180
      const mpd = 111320 * Math.cos(ref.lat * Math.PI / 180)
      const along = (lat, lon) => { const dx = (lon - ref.lon) * mpd; const dy = (lat - ref.lat) * 111320; return { a: dx * Math.sin(hr) + dy * Math.cos(hr), l: dx * Math.cos(hr) - dy * Math.sin(hr) } }
      const pts = placed.map((v) => Object.assign({ v }, along(v.lat, v.lon)))
      const F = this.fr || { w: 960, h: 540, zones: [{ l: 10, t: 10, r: 950, b: 530 }] }
      const Z = this.pickZone(F, 420, 240)
      const C = 0.866; const S = 0.5; const KZ = 0.92
      // zoom fits the vehicles within 160 m of the reference; farther ones (a long convoy) may sit off-screen
      const as = pts.map((p) => p.a).filter((a) => Math.abs(a) <= 160); const lo = Math.min(...as); const hi = Math.max(...as)
      // zoom so the vehicle group fits the free zone in both screen axes (labels need ~120 px across, ~110 px up)
      const span = Math.max(16, hi - lo)
      const k = Math.max(1.6, Math.min(10, (Z.r - Z.l - 200) / (span * C * 1.1), (Z.b - Z.t - 110) / (span * S * 1.1)))
      const P = (x, y, z) => [Math.round((x - y) * C * k * 10) / 10, Math.round((-(x + y) * S * k - (z || 0) * KZ * k) * 10) / 10]
      const poly = (arr) => 'M' + arr.map((q) => P(q[0], q[1], q[2]).join(' ')).join(' L') + ' Z'
      const line = (x1, y1, x2, y2, z) => 'M' + P(x1, y1, z).join(' ') + ' L' + P(x2, y2, z).join(' ')
      const LANE = 5.25; const HALF = 7; const WALK = 3; const L = 140; const XH = 6
      const camX = this.odo + (lo + hi) / 2
      const cam = P(camX, LANE, 0)
      const ox = (Z.l + Z.r) / 2; const oy = (Z.t + Z.b) / 2 + 30
      const R = (F.w / (C * k) + F.h / (S * k)) * 0.7 + 30
      const x0 = camX - R; const x1 = camX + R
      const hsh = (n, j) => { const q = Math.sin(n * 127.1 + j * 311.7) * 43758.5453; return q - Math.floor(q) }
      const out = { w: F.w, h: F.h, tx: Math.round(ox - cam[0]), ty: Math.round(oy - cam[1]), blocks: [], cross: [], walks: [], zebra: [], yellow: [], dashes: [], arrowsPaint: [], far: [], near: [], treesFar: [], treesNear: [], cars: [], hazards: [], link: null, gap: null }
      out.dashPx = (3 * k).toFixed(1) + ' ' + (6 * k).toFixed(1)
      out.winPx = (1.6 * k).toFixed(1) + ' ' + (1.1 * k).toFixed(1)
      out.road = poly([[x0, -HALF], [x1, -HALF], [x1, HALF], [x0, HALF]])
      out.walks.push(poly([[x0, HALF], [x1, HALF], [x1, HALF + WALK], [x0, HALF + WALK]]), poly([[x0, -HALF - WALK], [x1, -HALF - WALK], [x1, -HALF], [x0, -HALF]]))
      const box = (bx1, by1, bx2, by2, h, key, near) => {
        const b = {
          key, t: poly([[bx1, by1, h], [bx2, by1, h], [bx2, by2, h], [bx1, by2, h]]),
          s: poly([[bx1, by1, 0], [bx2, by1, 0], [bx2, by1, h], [bx1, by1, h]]),
          w: poly([[bx1, by1, 0], [bx1, by2, 0], [bx1, by2, h], [bx1, by1, h]]), winS: '', winW: '', d: bx1 + by1
        }
        for (let z = 2.2; z < h - 1; z += 3.4) { b.winS += line(bx1 + 1, by1, bx2 - 1, by1, z) + ' '; if (!near) b.winW += line(bx1, by1 + 1, bx1, by2 - 1, z) + ' ' }
        return b
      }
      const tree = (tx, ty, key) => { const base = P(tx, ty, 0); const top = P(tx, ty, 4.2); return { key, trunk: 'M' + base.join(' ') + ' L' + top.join(' '), x: top[0], y: top[1], r: 2.3 * k } }
      for (let n = Math.floor(x0 / L) - 1; n <= Math.ceil(x1 / L) + 1; n++) {
        const c0 = n * L
        // cross street, its pavements and zebra crossings over the main road and over the cross street
        out.cross.push(poly([[c0 - XH, -R], [c0 + XH, -R], [c0 + XH, R], [c0 - XH, R]]))
        for (const sx of [-1, 1]) out.walks.push(poly([[c0 + sx * XH, HALF + WALK], [c0 + sx * (XH + WALK), HALF + WALK], [c0 + sx * (XH + WALK), R], [c0 + sx * XH, R]]), poly([[c0 + sx * XH, -R], [c0 + sx * (XH + WALK), -R], [c0 + sx * (XH + WALK), -HALF - WALK], [c0 + sx * XH, -HALF - WALK]]))
        for (const side of [-1, 1]) {
          const zx = c0 + side * (XH + 2.2)
          for (let yy = -HALF + 0.4; yy < HALF - 0.4; yy += 1.3) out.zebra.push(poly([[zx - 1.6, yy], [zx + 1.6, yy], [zx + 1.6, yy + 0.65], [zx - 1.6, yy + 0.65]]))
          const zy = side * (HALF + WALK + 2.2)
          for (let xx = c0 - XH + 0.4; xx < c0 + XH - 0.4; xx += 1.3) out.zebra.push(poly([[xx, zy - 1.6], [xx + 0.65, zy - 1.6], [xx + 0.65, zy + 1.6], [xx, zy + 1.6]]))
        }
        // lane markings between this crossing and the next
        const ma = c0 + XH + 5; const mb = c0 + L - XH - 5
        out.yellow.push(line(ma, 0.18, mb, 0.18), line(ma, -0.18, mb, -0.18))
        out.dashes.push(line(ma, 3.5, mb, 3.5), line(ma, -3.5, mb, -3.5))
        for (const ax of [ma + 6, mb - 14]) {
          out.arrowsPaint.push(poly([[ax, LANE - 0.25], [ax + 4, LANE - 0.25], [ax + 4, LANE - 0.8], [ax + 6, LANE], [ax + 4, LANE + 0.8], [ax + 4, LANE + 0.25], [ax, LANE + 0.25]]))
          out.arrowsPaint.push(poly([[ax + 8, -LANE - 0.25], [ax + 4, -LANE - 0.25], [ax + 4, -LANE - 0.8], [ax + 2, -LANE], [ax + 4, -LANE + 0.8], [ax + 4, -LANE + 0.25], [ax + 8, -LANE + 0.25]]))
        }
        // blocks: far side (left of travel) gets tall buildings, near side low ones so they never hide the road
        const bxa = c0 + XH + WALK + 2; const bxb = c0 + L - XH - WALK - 2
        out.blocks.push(poly([[bxa, HALF + WALK + 1], [bxb, HALF + WALK + 1], [bxb, R], [bxa, R]]), poly([[bxa, -R], [bxb, -R], [bxb, -HALF - WALK - 1], [bxa, -HALF - WALK - 1]]))
        let bx = bxa
        for (let j = 0; bx < bxb - 8; j++) {
          const wdt = Math.min(bxb - bx, 22 + hsh(n, j) * 22)
          const dep = 16 + hsh(n, j + 7) * 20
          out.far.push(box(bx, HALF + WALK + 4, bx + wdt - 3, HALF + WALK + 4 + dep, 12 + hsh(n, j + 3) * 22, 'f' + n + '-' + j, false))
          out.far.push(box(bx + 2, HALF + WALK + 10 + dep, bx + wdt - 5, HALF + WALK + 26 + dep, 18 + hsh(n, j + 5) * 30, 'g' + n + '-' + j, false))
          out.near.push(box(bx + 1, -HALF - WALK - 4 - (12 + hsh(n, j + 9) * 10), bx + wdt - 4, -HALF - WALK - 4, 3 + hsh(n, j + 11) * 4, 'n' + n + '-' + j, true))
          bx += wdt
        }
        for (let tx = bxa + 6; tx < bxb - 3; tx += 18) { out.treesFar.push(tree(tx, HALF + WALK - 0.8, 'tf' + n + '-' + tx)); out.treesNear.push(tree(tx + 9, -HALF - WALK + 0.8, 'tn' + n + '-' + tx)) }
      }
      out.far.sort((p, q) => q.d - p.d)
      out.near.sort((p, q) => q.d - p.d)
      // vehicles: in the lane, travelling +x; others that are clearly beside the reference go to the inner lane
      const shade = (hex, f) => { const c = parseInt(hex.slice(1), 16); const ch = (sh) => Math.max(0, Math.min(255, Math.round(((c >> sh) & 255) * f))); return 'rgb(' + ch(16) + ',' + ch(8) + ',' + ch(0) + ')' }
      const lk = this.link
      const carBox = (cx1, cy1, cx2, cy2, z1, z2, col) => [
        { d: poly([[cx1, cy1, z1], [cx1, cy2, z1], [cx1, cy2, z2], [cx1, cy1, z2]]), fill: shade(col, 0.55) },
        { d: poly([[cx1, cy1, z1], [cx2, cy1, z1], [cx2, cy1, z2], [cx1, cy1, z2]]), fill: shade(col, 0.78) },
        { d: poly([[cx1, cy1, z2], [cx2, cy1, z2], [cx2, cy2, z2], [cx1, cy2, z2]]), fill: shade(col, 1.12) }
      ]
      const sorted = pts.slice().sort((p, q) => p.a - q.a)
      sorted.forEach((p, i) => {
        const v = p.v
        const st = this.vState(v)
        // keep left: oncoming traffic drives in the other carriageway and its path arrow points the other way
        const dz = Math.abs(((v.heading - ref.heading + 540) % 360) - 180) > 90 ? -1 : 1
        const wx = this.odo + p.a; const wy = dz * LANE
        const pos = P(wx, wy, 0)
        const col = this.vHex(v.id)
        const len = Math.max(6, Math.min(36, (v.speed || 0) / 3.6 * 2.5))
        // vehicle drawn 1.3x real size so it reads at a glance
        const faces = [].concat(carBox(-3, -1.25, 3, 1.25, 0.35, 1.5, col), carBox(-1.7, -1.05, 1.25, 1.05, 1.5, 2.35, '#1d2a36'))
        const label = this.shortName(v).replace('Vehicle ', 'V') + ' · ' + Math.round(v.speed || 0) + ' km/h'
        out.cars.push({
          id: v.id, sx: pos[0], sy: pos[1], cls: st.cls, faces, brake: !!v.hardBrake, sos: !!(v.crash || v.rollover),
          path: poly([[dz * 3.3, -0.8], [dz * (3.3 + len), -0.8], [dz * (3.3 + len), 0.8], [dz * 3.3, 0.8]]),
          head: poly([[dz * (3.3 + len), -1.7], [dz * (3.3 + len + 3.6), 0], [dz * (3.3 + len), 1.7]]),
          shadow: poly([[-3.4, -1.6], [3.6, -1.6], [3.6, 1.6], [-3.4, 1.6]]),
          tail: poly([[-dz * 3.01, -1.05, 0.7], [-dz * 3.01, -0.4, 0.7], [-dz * 3.01, -0.4, 1.15], [-dz * 3.01, -1.05, 1.15]]) + ' ' + poly([[-dz * 3.01, 0.4, 0.7], [-dz * 3.01, 1.05, 0.7], [-dz * 3.01, 1.05, 1.15], [-dz * 3.01, 0.4, 1.15]]),
          ringRx: 1.22 * 4 * k, ringRy: 0.707 * 4 * k,
          label, lw: label.length * 7.3 + 18, ly: P(0, 0, 7 + (i % 2) * 5)[1]
        })
      })
      const ca = lk && out.cars.find((c) => c.id === lk.a); const cb = lk && out.cars.find((c) => c.id === lk.b)
      if (ca && cb) {
        const za = P(0, 0, 2.6)[1]
        out.link = { d: 'M' + ca.sx + ' ' + (ca.sy + za) + ' L' + cb.sx + ' ' + (cb.sy + za) }
        out.gap = { x: Math.round((ca.sx + cb.sx) / 2), y: Math.round((ca.sy + cb.sy) / 2 + 30), text: this.fx(lk.distance, 1, ' m') + (lk.ttc !== null && lk.warn ? ' · ' + this.fx(lk.ttc, 1, ' s') : ''), cls: lk.warn === 2 ? 'crit' : (lk.warn === 1 ? 'warn' : 'ok') }
      }
      for (const hz of ((this.m && this.m.hazards) || [])) {
        const q = along(hz.lat, hz.lon)
        if (Math.abs(q.l) > 25 || Math.abs(q.a + this.odo - camX) > R) continue
        const hp = P(this.odo + q.a, LANE, 0)
        out.hazards.push({ name: hz.name, x: hp[0], y: hp[1] })
      }
      return out
    },
    // schematic road view: vehicles projected onto the reference vehicle's heading (metres), scaled to fit.
    // Drawn in screen pixels so the road runs through the part of the hero that no overlay panel covers.
    scene () {
      const placed = this.vs.filter((v) => v.gpsValid && !(v.lat === 0 && v.lon === 0))
      if (!placed.length) return null
      const ref = placed.find((v) => v.mine) || placed.find((v) => v.isGateway) || placed[0]
      const hr = (ref.heading || 0) * Math.PI / 180
      const mpd = 111320 * Math.cos(ref.lat * Math.PI / 180)
      const pts = placed.map((v) => {
        const dx = (v.lon - ref.lon) * mpd; const dy = (v.lat - ref.lat) * 111320
        return { v, a: dx * Math.sin(hr) + dy * Math.cos(hr), l: dx * Math.cos(hr) - dy * Math.sin(hr) }
      })
      const F = this.fr || { w: 640, h: 320, zones: [{ l: 10, t: 10, r: 630, b: 310 }] }
      // the road is horizontal: prefer a wide zone that is tall enough for two lanes and the labels
      const Z = this.pickZone(F, 380, 170)
      const u = Math.max(0.7, Math.min(1.3, (Z.b - Z.t) / 180))
      const cy = Math.round((Z.t + Z.b) / 2 + 12 * u)          // near carriageway centre (lane line)
      const as = pts.map((p) => p.a)
      const lo = Math.min(...as); const hi = Math.max(...as)
      const span = Math.max(60, Z.r - Z.l - 150 * u)
      const scale = Math.max(1.5, Math.min(10, span / Math.max(10, hi - lo)))
      const mid = (lo + hi) / 2
      const X = (a) => (Z.l + Z.r) / 2 + (a - mid) * scale
      const cars = pts.map((p, i) => {
        const v = p.v
        const label = this.shortName(v) + '  ' + Math.round(v.speed || 0) + ' km/h'
        return {
          id: v.id, x: Math.round(X(p.a) * 10) / 10, y: Math.round(v.id === ref.id || p.l < 1.8 ? cy - 25 * u : cy + 25 * u), color: this.vHex(v.id), name: this.vName(v),
          label, lw: label.length * 7.6 + 18, speed: v.speed, brake: !!v.hardBrake, sos: !!(v.crash || v.rollover), labelBelow: i % 2 === 1
        }
      })
      let link = null
      const lk = this.link
      const ca = lk && cars.find((c) => c.id === lk.a); const cb = lk && cars.find((c) => c.id === lk.b)
      if (ca && cb) {
        const [p, q] = ca.x <= cb.x ? [ca, cb] : [cb, ca]
        const x1 = p.x + 30 * u; const x2 = q.x - 30 * u
        link = { x1, x2, mx: (p.x + q.x) / 2, d: 'M' + x1 + ' ' + p.y + ' L' + Math.max(x1, x2) + ' ' + q.y }
      }
      const hazards = ((this.m && this.m.hazards) || []).map((hz) => {
        const dx = (hz.lon - ref.lon) * mpd; const dy = (hz.lat - ref.lat) * 111320
        return { name: hz.name, x: X(dx * Math.sin(hr) + dy * Math.cos(hr)), y: cy - 25 * u }
      }).filter((hz) => hz.x > 10 && hz.x < F.w - 10)
      return { cars, link, hazards, scale, refSpeed: ref.speed || 0, g: { w: F.w, h: F.h, u, cy } }
    }
  },
  methods: {
    shortName (v, dflt) { return !v ? (dflt || '—') : (v.mine ? 'My vehicle' : (v.anon ? 'Nearby' : 'Vehicle ' + v.id)) },
    nodeCls (v) { return v && v.online && this.online ? 'ok' : 'down' },
    vState (v) {
      if (!(v.online && this.online)) return { cls: 'unk', text: 'Offline' }
      if (v.crash || v.rollover) return { cls: 'crit', text: 'SOS' }
      if (v.warn === 2) return { cls: 'crit', text: 'Critical' }
      if (v.hardBrake) return { cls: 'warn', text: 'Braking' }
      if (v.warn === 1) return { cls: 'warn', text: 'Caution' }
      if (v.hazard) return { cls: 'warn', text: 'Hazard' }
      return { cls: 'ok', text: 'Safe' }
    },
    rateY (x) { return 115 - (Math.min(x, this.rateMax) / this.rateMax) * 105 },
    avg (arr) { const v = (arr || []).filter((x) => x !== null && x !== undefined); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null },
    // ---------------- 3D twin on the real map. MapLibre GL is served locally (/vendor/maplibre/, npm package
    // maplibre-gl); roads, water, parks and building heights come from OpenStreetMap vector tiles (OpenFreeMap).
    // Vehicles are extruded 3D boxes at their real GPS position and heading, so they drive on the real roads.
    // loadML() and mlStyle() live in shared.js (also used by the Driver View)
    mlInit () {
      const el = this.$refs.ml
      if (!el || this.$_ml) return
      this.mlState = 'loading'
      const to = setTimeout(() => { if (this.mlState === 'loading') this.mlFail('the map did not load within 15 s' + (this.$_ml && this.$_ml.why ? ': ' + this.$_ml.why : ' (no internet?)')) }, 15000)
      this.loadML().then((ml) => {
        if (this.$_dead || this.mlState === 'off') return
        let map
        try {
          map = new ml.Map({ container: el, style: this.mlStyle(), center: [78.4867, 17.385], zoom: 17, pitch: 58, maxPitch: 70, interactive: false, attributionControl: { compact: true }, fadeDuration: 0 })
        } catch (e) { clearTimeout(to); this.mlFail('the 3D map needs WebGL (' + e.message + ')'); return }
        const S = { map, ml, marks: {}, anim: {}, cam: null, bad: 0, good: 0, last: performance.now(), dirty: true, settled: false }
        this.$_ml = S
        map.on('data', (e) => { if (e.dataType === 'source' && e.sourceId === 'omt' && e.tile) S.good += 1 })   // map tiles only, not the vehicle layers
        // a failing tile service still lets the map "load" (empty): no tile within 6 s of an error -> drawn scene
        map.on('error', (e) => {
          S.bad += 1; S.why = (e && e.error && e.error.message) || S.why
          if (!S.good && !S.chk) S.chk = setTimeout(() => { if (!S.good && this.$_ml === S) this.mlFail('map tiles unavailable (' + (S.why || 'no internet?') + ')') }, 6000)
        })
        map.on('load', () => {
          clearTimeout(to)
          if (this.mlState === 'off') return
          this.mlLayers()
          // compact attribution starts folded (the "i" button opens it), so it does not cover the scene
          el.querySelectorAll('.maplibregl-compact-show').forEach((x) => x.classList.remove('maplibregl-compact-show'))
          this.mlState = 'ok'
          this.$nextTick(() => { map.resize(); this.mlTarget() })
        })
        S.ro = new ResizeObserver(() => { map.resize(); S.dirty = true }); S.ro.observe(el)
        const loop = () => { this.mlFrame(); S.raf = requestAnimationFrame(loop) }
        S.raf = requestAnimationFrame(loop)
      }).catch((e) => { clearTimeout(to); this.mlFail(e.message) })
    },
    mlFail (why) {
      this.mlErr = why
      this.mlState = 'off'
      this.mlDestroy()
    },
    mlDestroy () {
      const S = this.$_ml
      if (!S) return
      cancelAnimationFrame(S.raf); clearTimeout(S.chk)
      if (S.ro) S.ro.disconnect()
      for (const k of Object.keys(S.marks)) S.marks[k].remove()
      try { S.map.remove() } catch (e) { /* already gone */ }
      this.$_ml = null
    },
    mlLayers () {
      const map = this.$_ml.map
      const empty = { type: 'FeatureCollection', features: [] }
      map.addSource('veh', { type: 'geojson', data: empty })
      map.addSource('vlink', { type: 'geojson', data: empty })
      // ground layers go under the buildings, the cars above them
      map.addLayer({ id: 'v-shadow', type: 'fill', source: 'veh', filter: ['==', ['get', 'k'], 'shadow'], paint: { 'fill-color': '#000000', 'fill-opacity': 0.45 } }, 'building')
      map.addLayer({ id: 'v-path', type: 'fill', source: 'veh', filter: ['==', ['get', 'k'], 'path'], paint: { 'fill-color': ['get', 'c'], 'fill-opacity': 0.62 } }, 'building')
      map.addLayer({ id: 'v-link', type: 'line', source: 'vlink', paint: { 'line-color': ['get', 'c'], 'line-width': 3, 'line-dasharray': [2, 1.5] } }, 'building')
      map.addLayer({ id: 'v-body', type: 'fill-extrusion', source: 'veh', filter: ['==', ['get', 'k'], 'box'], paint: { 'fill-extrusion-color': ['get', 'c'], 'fill-extrusion-height': ['get', 'h'], 'fill-extrusion-base': ['get', 'b'] } })
    },
    // new model: every vehicle starts a short glide from where it is drawn now to its new GPS position
    mlTarget () {
      const S = this.$_ml
      if (!S || this.mlState !== 'ok') return
      const now = performance.now()
      const seen = new Set()
      for (const v of this.vs) {
        if (!v.gpsValid || (v.lat === 0 && v.lon === 0)) continue
        seen.add(String(v.id))
        const to = { lat: v.lat, lon: v.lon, h: v.heading || 0 }
        const a = S.anim[v.id]
        S.anim[v.id] = { from: a ? this.mlPos(a, now) : to, to, t0: now, v }
      }
      for (const id of Object.keys(S.anim)) if (!seen.has(id)) delete S.anim[id]
      S.dirty = true
    },
    mlPos (a, now) {
      const ML_GLIDE_MS = 280   // glide from the drawn position to the new GPS fix (data every 250 ms)
      const u = this.$_rm && this.$_rm.matches ? 1 : Math.min(1, (now - a.t0) / ML_GLIDE_MS)
      const dh = ((a.to.h - a.from.h + 540) % 360) - 180
      return { lat: a.from.lat + (a.to.lat - a.from.lat) * u, lon: a.from.lon + (a.to.lon - a.from.lon) * u, h: (a.from.h + dh * u + 360) % 360 }
    },
    mlFrame () {
      const S = this.$_ml
      if (!S || this.mlState !== 'ok' || this.view !== '3d') return
      const map = S.map
      // Work only when something changes, at most 30 times a second: data arrives at 4 Hz and the glide
      // between updates is smooth at 30 fps. Idle (no glide, camera settled, no new data): nothing to do.
      const ML_FRAME_MS = 1000 / 30; const ML_GLIDE_MS = 280
      const now = performance.now()
      if (now - S.last < ML_FRAME_MS) return
      const ids = Object.keys(S.anim)
      const gliding = ids.some((id) => now - S.anim[id].t0 < ML_GLIDE_MS)
      if (!gliding && !S.dirty && S.settled) return
      S.dirty = false
      const dt = Math.min(0.1, (now - S.last) / 1000); S.last = now
      const COL = { ok: '#39d98a', warn: '#f5b841', crit: '#ff5d52', unk: '#7b8fa4' }
      const feats = []
      const pos = {}
      const rad = Math.PI / 180
      ids.forEach((id) => {
        const a = S.anim[id]; const v = a.v; const p = this.mlPos(a, now); pos[id] = p
        const h = p.h * rad; const mx = 111320 * Math.cos(p.lat * rad)
        // car frame: f metres forward, r metres to the right
        const ll = (f, r) => [p.lon + (f * Math.sin(h) + r * Math.cos(h)) / mx, p.lat + (f * Math.cos(h) - r * Math.sin(h)) / 111320]
        const ring = (pts) => ({ type: 'Polygon', coordinates: [pts.map((q) => ll(q[0], q[1])).concat([ll(pts[0][0], pts[0][1])])] })
        const rect = (f1, r1, f2, r2) => ring([[f1, r1], [f2, r1], [f2, r2], [f1, r2]])
        const F = (k, g, pr) => feats.push({ type: 'Feature', geometry: g, properties: Object.assign({ k }, pr) })
        const st = this.vState(v)
        const len = Math.max(6, Math.min(36, (v.speed || 0) / 3.6 * 2.5))
        F('shadow', rect(-3.4, -1.6, 3.6, 1.6))
        F('path', ring([[3.3, -0.8], [3.3 + len, -0.8], [3.3 + len, -1.7], [3.3 + len + 3.6, 0], [3.3 + len, 1.7], [3.3 + len, 0.8], [3.3, 0.8]]), { c: COL[st.cls] })
        // vehicle drawn 1.3x real size so it reads at a glance
        F('box', rect(-3, -1.25, 3, 1.25), { c: this.vHex(v.id), b: 0.35, h: 1.5 })
        F('box', rect(-1.7, -1.05, 1.25, 1.05), { c: '#1d2a36', b: 1.5, h: 2.35 })
        if (v.hardBrake) { F('box', rect(-3.08, -1.05, -2.98, -0.4), { c: '#ff4b3e', b: 0.7, h: 1.15 }); F('box', rect(-3.08, 0.4, -2.98, 1.05), { c: '#ff4b3e', b: 0.7, h: 1.15 }) }
      })
      map.getSource('veh').setData({ type: 'FeatureCollection', features: feats })
      const lk = this.link
      const pa = lk && pos[lk.a]; const pb = lk && pos[lk.b]
      map.getSource('vlink').setData({ type: 'FeatureCollection', features: pa && pb ? [{ type: 'Feature', geometry: { type: 'LineString', coordinates: [[pa.lon, pa.lat], [pb.lon, pb.lat]] }, properties: { c: lk.warn === 2 ? '#ff5d52' : (lk.warn === 1 ? '#f5b841' : '#3fb6e8') } }] : [] })
      // camera first, so the labels are laid out against the view that is drawn in this frame
      this.mlCamera(pos, dt)
      this.mlMarks(pos, pa && pb ? { lon: (pa.lon + pb.lon) / 2, lat: (pa.lat + pb.lat) / 2 } : null)
    },
    // HTML labels that stay upright: speed per vehicle, gap pill on the link, SOS rings, hazards
    mlMarks (pos, mid) {
      const S = this.$_ml
      const want = {}
      const put = (key, lngLat, make, update) => {
        want[key] = true
        let mk = S.marks[key]
        if (!mk) { const el = make(); mk = new S.ml.Marker({ element: el, anchor: el.dataset.anchor || 'center', offset: JSON.parse(el.dataset.off || '[0,0]'), pitchAlignment: 'viewport', rotationAlignment: 'viewport' }).setLngLat(lngLat).addTo(S.map); S.marks[key] = mk }
        else mk.setLngLat(lngLat)
        update(mk.getElement().firstChild)
      }
      // the marker element belongs to MapLibre (it sets its classes and position); our styled box is its child
      const div = (cls, anchor, off) => () => { const el = document.createElement('div'); el.dataset.anchor = anchor; el.dataset.off = JSON.stringify(off); const b = document.createElement('div'); b.className = cls; el.appendChild(b); return el }
      // speed labels and the gap pill are centre-anchored; mlLayout moves them so none covers another or a car
      const ids = Object.keys(pos)
      ids.forEach((id) => {
        const v = S.anim[id].v; const p = pos[id]
        const txt = this.shortName(v).replace('Vehicle ', 'V') + ' · ' + Math.round(v.speed || 0) + ' km/h'
        const cls = 'mlx-lbl l-' + this.vState(v).cls
        put('l' + id, [p.lon, p.lat], div(cls, 'center', [0, -40]), (el) => { if (el.textContent !== txt) el.textContent = txt; if (el.className !== cls) el.className = cls })
        if (v.crash || v.rollover) put('s' + id, [p.lon, p.lat], div('mlx-sos', 'center', [0, 0]), () => {})
      })
      const lk = this.link
      if (mid && lk) {
        const txt = this.fx(lk.distance, 1, ' m') + (lk.ttc !== null && lk.warn ? ' · ' + this.fx(lk.ttc, 1, ' s') : '')
        const cls = 'mlx-gap l-' + (lk.warn === 2 ? 'crit' : (lk.warn === 1 ? 'warn' : 'ok'))
        put('gap', [mid.lon, mid.lat], div(cls, 'center', [0, 24]), (el) => { if (el.textContent !== txt) el.textContent = txt; if (el.className !== cls) el.className = cls })
      }
      for (const hz of ((this.m && this.m.hazards) || [])) put('h' + hz.name, [hz.lon, hz.lat], div('mlx-haz', 'bottom', [0, 0]), (el) => { el.textContent = '!' })
      for (const k of Object.keys(S.marks)) if (!want[k]) { S.marks[k].remove(); delete S.marks[k] }
      this.mlLayout(pos, mid)
    },
    // Screen-space label layout: each speed label goes above its car (higher, or below the car, when that spot is
    // taken); the gap pill goes beside the link line, on the side where it covers no label and no car.
    mlLayout (pos, mid) {
      const S = this.$_ml
      const map = S.map
      const CAR_PX = 16      // half size of the keep-out box around a drawn car
      const GAP = 6          // px between labels
      const placed = []
      const hit = (r) => placed.reduce((a, q) => a + Math.max(0, Math.min(r.r, q.r) - Math.max(r.l, q.l) + GAP) * Math.max(0, Math.min(r.b, q.b) - Math.max(r.t, q.t) + GAP), 0)
      const rect = (x, y, w, h) => ({ l: x - w / 2, r: x + w / 2, t: y - h / 2, b: y + h / 2 })
      const size = (mk) => { const e = mk.getElement().firstChild; return { w: e.offsetWidth || 90, h: e.offsetHeight || 22 } }
      // labelSpot (shared.js): preferred free spot, with a short settle time so labels do not flicker between spots
      const choose = (mk, cands, q, s) => {
        const at = (c) => rect(q.x + c.dx, q.y + c.dy, s.w, s.h)
        const c = cands[this.labelSpot(mk, cands.length, (i) => hit(at(cands[i])))]
        return { c, r: at(c) }
      }
      // overlay panels and the space outside the scene count as taken
      const W = this.fr ? this.fr.w : 0; const H = this.fr ? this.fr.h : 0
      for (const o of (this.$_ovr || [])) placed.push({ l: o.l, t: o.t, r: o.r, b: o.b })
      if (W && H) placed.push({ l: -1e4, t: -1e4, r: W + 1e4, b: 0 }, { l: -1e4, t: H, r: W + 1e4, b: H + 1e4 }, { l: -1e4, t: 0, r: 0, b: H }, { l: W, t: 0, r: W + 1e4, b: H })
      const scr = {}
      for (const id of Object.keys(pos)) { const q = map.project([pos[id].lon, pos[id].lat]); scr[id] = q; placed.push(rect(q.x, q.y, CAR_PX * 2, CAR_PX * 2)) }
      // nearest car (lowest on screen) first: it gets the spot right above it
      for (const id of Object.keys(scr).sort((a, b) => scr[b].y - scr[a].y)) {
        const mk = S.marks['l' + id]
        if (!mk) continue
        const s = size(mk); const q = scr[id]
        const cands = [-(CAR_PX + 8 + s.h / 2), -(CAR_PX + 8 + s.h * 1.5 + GAP), -(CAR_PX + 8 + s.h * 2.5 + GAP * 2), CAR_PX + 8 + s.h / 2]
          .map((dy) => ({ dx: 0, dy })).concat([{ dx: CAR_PX + 10 + s.w / 2, dy: 0 }, { dx: -(CAR_PX + 10 + s.w / 2), dy: 0 }])
        const best = choose(mk, cands, q, s)
        placed.push(best.r)
        mk.setOffset([Math.round(best.c.dx), Math.round(best.c.dy)])
      }
      const gm = S.marks.gap
      if (gm && mid) {
        const s = size(gm); const q = map.project([mid.lon, mid.lat])
        const side = s.w / 2 + 16; const down = s.h / 2 + 14
        const cands = [{ dx: side, dy: 0 }, { dx: -side, dy: 0 }, { dx: 0, dy: down }, { dx: 0, dy: -down }, { dx: side, dy: down }, { dx: -side, dy: down }, { dx: side * 1.8, dy: 0 }, { dx: -side * 1.8, dy: 0 }]
        const best = choose(gm, cands, q, s)
        gm.setOffset([Math.round(best.c.dx), Math.round(best.c.dy)])
      }
    },
    // camera: behind the reference vehicle looking along its heading, zoomed to fit the vehicles within TWIN_FRAME_M,
    // kept inside the part of the scene that no overlay panel covers
    mlCamera (pos, dt) {
      const S = this.$_ml
      const ids = Object.keys(pos)
      if (!ids.length) { S.settled = true; return }
      const vr = this.vs.find((v) => v.mine) || this.vs.find((v) => v.isGateway) || this.vs[0]
      const ref = (vr && pos[vr.id]) || pos[ids[0]]
      const rad = Math.PI / 180; const h = ref.h * rad; const mx = 111320 * Math.cos(ref.lat * rad)
      // the whole convoy stays in view (4 vehicles spread over up to ~170 m); a vehicle farther than this is left out
      const TWIN_FRAME_M = 200
      const near = ids.map((id) => pos[id]).map((p) => {
        const e = (p.lon - ref.lon) * mx; const n = (p.lat - ref.lat) * 111320
        return { p, f: e * Math.sin(h) + n * Math.cos(h), r: e * Math.cos(h) - n * Math.sin(h) }
      }).filter((q) => Math.abs(q.f) <= TWIN_FRAME_M && Math.abs(q.r) <= TWIN_FRAME_M)
      const lat = near.reduce((s, q) => s + q.p.lat, 0) / near.length; const lon = near.reduce((s, q) => s + q.p.lon, 0) / near.length
      const F = this.fr || { w: 960, h: 540, zones: [{ l: 10, t: 10, r: 950, b: 530 }] }
      // Screen box of the vehicles as drawn now, with room for the speed labels above the cars. The camera looks along
      // the direction of travel, so the group is usually tall and narrow: the free zone is chosen for that shape.
      const LBL_UP = 62; const LBL_SIDE = 62; const CAR_DOWN = 30   // px around the cars for labels and the car itself
      let bx = null
      if (S.cam && near.length) {
        const pr = near.map((q) => S.map.project([q.p.lon, q.p.lat]))
        bx = { x0: Math.min(...pr.map((a) => a.x)) - LBL_SIDE, x1: Math.max(...pr.map((a) => a.x)) + LBL_SIDE, y0: Math.min(...pr.map((a) => a.y)) - LBL_UP, y1: Math.max(...pr.map((a) => a.y)) + CAR_DOWN }
      }
      let Z = bx ? this.pickZone(F, bx.x1 - bx.x0, bx.y1 - bx.y0) : this.pickZone(F, 200, 360)
      // keep the zone of the last frame unless the new one is clearly (15 %) better: no jumping between zones
      const old = S.zone && F.zones.find((z) => z.l === S.zone.l && z.t === S.zone.t && z.r === S.zone.r && z.b === S.zone.b)
      if (old && old !== Z && bx) {
        const fit = (z) => Math.min((z.r - z.l) / (bx.x1 - bx.x0), (z.b - z.t) / (bx.y1 - bx.y0))
        if (fit(Z) < fit(old) * 1.15) Z = old
      }
      S.zone = Z
      const zw = Math.max(120, Z.r - Z.l); const zh = Math.max(100, Z.b - Z.t)
      const fs = Math.max(...near.map((q) => q.f)) - Math.min(...near.map((q) => q.f))
      const rs = Math.max(...near.map((q) => q.r)) - Math.min(...near.map((q) => q.r))
      const pitch = 58
      const mpp = Math.max((rs + 30) / zw, (fs + 24) * Math.cos(pitch * rad) / zh)
      const ZMIN = 15.5; const ZMAX = 19.6
      let zoom = Math.max(ZMIN, Math.min(ZMAX, Math.log2(78271.517 * Math.cos(lat * rad) / mpp)))
      let tLat = lat; let tLon = lon
      // Measured framing: the estimate above ignores perspective (near cars look bigger than far ones) and the labels.
      // Project the vehicles with the camera drawn now, add room for the speed labels above the cars, and steer
      // centre and zoom so that box sits in the middle of the free zone and fills it.
      if (bx) {
        const { x0, x1, y0, y1 } = bx
        const sc = Math.min(zw / (x1 - x0), zh / (y1 - y0))
        // dead band: a few per cent of slack does not change the zoom, so the view does not pump while gaps change
        const dz = Math.abs(Math.log2(sc)) < 0.1 ? 0 : Math.log2(sc) * 0.8
        zoom = Math.max(ZMIN, Math.min(ZMAX, S.cam.z + dz))
        const cc = S.map.project([S.cam.lon, S.cam.lat])
        const t = S.map.unproject([cc.x - ((Z.l + Z.r) / 2 - (x0 + x1) / 2), cc.y - ((Z.t + Z.b) / 2 - (y0 + y1) / 2)])
        tLat = t.lat; tLon = t.lng
      }
      const snap = !S.cam || (this.$_rm && this.$_rm.matches)
      const k = (rate) => (snap ? 1 : 1 - Math.exp(-dt * rate))
      const c = S.cam || { lat, lon, b: ref.h, z: zoom }
      const before = [c.lat, c.lon, c.b]
      c.lat += (tLat - c.lat) * k(6); c.lon += (tLon - c.lon) * k(6)
      // the map turns slowly and ignores small wiggles, so the view stays calm through bends and junctions
      const db = (((ref.h - c.b) + 540) % 360) - 180
      if (snap || Math.abs(db) > 4) c.b = (c.b + (db - Math.sign(db) * (snap ? 0 : 4)) * k(1.1) + 360) % 360
      // zoom out quickly (a vehicle is leaving the view), zoom in calmly
      c.z += (zoom - c.z) * k(zoom < c.z ? 3 : 1.5)
      // settled: the camera no longer moves visibly (lets mlFrame skip idle frames)
      S.settled = Math.abs(c.lat - before[0]) < 1e-7 && Math.abs(c.lon - before[1]) < 1e-7 && c.b === before[2] && Math.abs(zoom - c.z) < 0.002 &&
        Math.abs(tLat - c.lat) < 2e-7 && Math.abs(tLon - c.lon) < 2e-7
      S.cam = c
      S.map.jumpTo({ center: [c.lon, c.lat], zoom: c.z, bearing: c.b, pitch, padding: { left: Z.l, top: Z.t, right: Math.max(0, F.w - Z.r), bottom: Math.max(0, F.h - Z.b) } })
    },
    // persist = false for the automatic offline fallback, so the next visit with internet shows imagery again
    setView (v, persist = true) {
      this.view = v
      if (persist) localStorage.setItem('v2v-twin-view', v)
      if (v === 'aerial') this.$nextTick(() => { if (this.$_lf) { this.$_lf.map.invalidateSize(); this.twinFollow() } })
      if (v === '3d') this.$nextTick(() => { if (this.$_ml) { this.$_ml.map.resize(); this.$_ml.cam = null; this.$_ml.dirty = true } })
    },
    // Free area of the scene: two candidate rectangles (px, relative to the scene) that no overlay covers:
    // the column between the left and right panels, and the band below all top panels. Overlays that sit
    // below the scene (narrow layouts) do not intersect it and are ignored.
    measureFrame () {
      const st = this.$refs.stage
      if (!st) return
      const S = st.getBoundingClientRect()
      if (!S.width || !S.height) return
      const W = Math.round(S.width); const H = Math.round(S.height)
      const box = (el) => {
        if (!el) return null
        const r = el.getBoundingClientRect()
        if (!r.width || r.top - S.top >= H || r.bottom - S.top <= 0) return null
        return { l: r.left - S.left, t: r.top - S.top, r: r.right - S.left, b: r.bottom - S.top }
      }
      const tl = box(this.$refs.ovTl); const tc = box(this.$refs.ovTc); const tr = box(this.$refs.ovTr)
      const bc = box(this.$refs.ovBc); const bl = box(this.$refs.ovBl)
      const g = 10
      const left = [tl, tc].filter((o) => o && o.l < W * 0.3)
      const top = [tc].filter((o) => o && o.l >= W * 0.3)
      const L = Math.max(0, ...left.map((o) => o.r)); const R = Math.min(W, ...[tr].filter(Boolean).map((o) => o.l))
      const T = Math.max(0, ...top.map((o) => o.b))
      const B = Math.min(H, ...[bc, bl].filter((o) => o && o.r > L && o.l < R).map((o) => o.t))
      const T2 = Math.max(0, ...[tl, tc, tr].filter(Boolean).map((o) => o.b))
      const B2 = Math.min(H, ...[bc, bl].filter(Boolean).map((o) => o.t))
      const zones = [{ l: L + g, t: T + g, r: R - g, b: B - g }, { l: g, t: T2 + g, r: W - g, b: B2 - g }]
        .map((z) => ({ l: Math.round(z.l), t: Math.round(z.t), r: Math.round(z.r), b: Math.round(z.b) }))
        .filter((z) => z.r - z.l >= 120 && z.b - z.t >= 80)
      if (!zones.length) zones.push({ l: g, t: g, r: W - g, b: H - g })
      const fr = { w: W, h: H, zones }
      // the panels over the scene, for the 3D label layout (mlLayout keeps labels off them)
      this.$_ovr = [tl, tc, tr, bc, bl].filter(Boolean)
      if (JSON.stringify(fr) !== JSON.stringify(this.fr)) { this.fr = fr; if (this.$_ml) this.$_ml.dirty = true }
    },
    // the zone that fits a needW x needH box best (largest common scale)
    pickZone (F, needW, needH) {
      let best = F.zones[0]; let bs = -1
      for (const z of F.zones) {
        const s = Math.min((z.r - z.l) / needW, (z.b - z.t) / needH)
        if (s > bs) { bs = s; best = z }
      }
      return best
    },
    // Aerial twin: satellite imagery, display-only (the tilted layer cannot take clicks), camera follows the vehicles.
    twinMapSetup () {
      const lf = this.$_lf
      if (!lf) return
      const map = lf.map
      map.dragging.disable(); map.scrollWheelZoom.disable(); map.doubleClickZoom.disable(); map.boxZoom.disable(); map.keyboard.disable()
      map.options.zoomSnap = 0.25   // quarter zoom steps: the convoy fills the free zone instead of jumping by 2x
      if (map.zoomControl) map.zoomControl.remove()
      if (lf.layer !== 'Satellite') { map.removeLayer(lf.layers[lf.layer]); lf.layers.Satellite.addTo(map); lf.layer = 'Satellite' }
      // no internet (tiles fail and none load): fall back to the 3D twin (drawn locally)
      let bad = 0; let good = 0
      lf.layers.Satellite.eachLayer((t) => {
        t.on('tileerror', () => { bad += 1; if (bad > 6 && !good && this.view === 'aerial') this.setView('3d', false) })
        t.on('tileload', () => { good += 1 })
      })
      this.twinFollow()
    },
    twinFollow () {
      const lf = this.$_lf
      if (!lf || this.view !== 'aerial') return
      const p = this.vs.filter((v) => v.gpsValid && !(v.lat === 0 && v.lon === 0))
      if (!p.length) return
      const map = lf.map
      const lat = p.reduce((a, v) => a + v.lat, 0) / p.length; const lon = p.reduce((a, v) => a + v.lon, 0) / p.length
      const F = this.fr
      const th = this.tilt.deg * Math.PI / 180; const P = this.tilt.p
      let z = 18; let Z = null
      if (F) {
        // highest zoom (closest camera) at which all vehicles plus their markers and labels fit a free zone
        let best = null
        for (const zn of F.zones) {
          const zw = zn.r - zn.l; const zh = zn.b - zn.t
          let zz = 15
          // margins: car markers and the (short) name labels under them
          for (let k = 19; k >= 15; k -= 0.25) {
            const q = p.map((v) => map.project([v.lat, v.lon], k))
            const sx = Math.max(...q.map((a) => a.x)) - Math.min(...q.map((a) => a.x))
            const sy = (Math.max(...q.map((a) => a.y)) - Math.min(...q.map((a) => a.y))) * Math.cos(th)
            if (sx + 110 <= zw && sy + 120 <= zh) { zz = k; break }
          }
          const s = zz * 1e6 + Math.min(zw, zh)
          if (!best || s > best.s) best = { s, zz, zn }
        }
        z = best.zz; Z = best.zn
        // zoom in only by half a level or more (the current zoom still fits), so the view does not pump
        const z0 = map.getZoom()
        if (z > z0 && z - z0 < 0.5) z = z0
      }
      let c = lf.L.latLng(lat, lon)
      if (Z) {
        // put the vehicles at the centre of the free zone: screen offset -> offset on the tilted map plane
        const xs = (Z.l + Z.r) / 2 - F.w / 2; const ys = (Z.t + Z.b) / 2 - F.h / 2
        const y = ys * P / (P * Math.cos(th) + ys * Math.sin(th))
        const x = xs * (P - y * Math.sin(th)) / P
        c = map.unproject(map.project(c, z).subtract([x, y]), z)
      }
      map.setView(c, z, { animate: !this.$_rm || !this.$_rm.matches, duration: 0.25, easeLinearity: 1 })
    },
    // Car labels sit under the cars. When two cars are close (but not close enough for mapUpdate to group
    // them) the labels would overlap: lift the right-hand label above its car and hide the distance badge
    // (the gap stays in the Collision Risk panel). DOM-only, display classes on the Leaflet markers.
    twinLabels () {
      const host = this.$refs.map
      if (!host || this.view !== 'aerial') return
      const els = [...host.querySelectorAll('.vx-car-lbl')]
      els.forEach((e) => e.classList.remove('twx-up'))
      const shown = els.filter((e) => e.style.display !== 'none')
        .map((e) => ({ e, r: e.getBoundingClientRect() })).sort((a, b) => a.r.left - b.r.left)
      let tight = false
      for (let i = 1; i < shown.length; i++) {
        const a = shown[i - 1].r; const b = shown[i].r
        if (b.left < a.right + 6 && b.top < a.bottom && b.bottom > a.top) { shown[i].e.classList.add('twx-up'); tight = true; i++ }
      }
      host.classList.toggle('twx-tight', tight)
    },
  }
}
</script>

<style>
/* Live Twin: dark "control room night" look, applied to the whole screen while this page is open. */
html.v2v-twin.v2v-twin {
  --bg: #0b1118; --bg2: #0e151d; --panel: #111a24; --panel2: #16212d; --panel-solid: #111a24;
  --border: #1f2c3a; --border2: #2a3a4b; --text: #dbe5ef; --muted: #93a6ba; --faint: #7b8fa4;
  --accent: #3fb6e8; --accent-fg: #06121a; --ok: #39d98a; --warn: #f5b841; --crit: #ff5d52; --unk: #7b8fa4; --info: #3fb6e8;
  --ok-bg: rgba(57, 217, 138, .14); --warn-bg: rgba(245, 184, 65, .16); --crit-bg: rgba(255, 93, 82, .16); --unk-bg: rgba(123, 143, 164, .16); --info-bg: rgba(63, 182, 232, .14);
  --sb-bg: #0d141c; --sb-active: #18232f; --hdr-bg: #0d141c; --grid: rgba(219, 229, 239, .08); --focus: #3fb6e8; --input-bg: #16212d;
  color-scheme: dark; background: var(--bg);
}
html.v2v-twin .nrdb-ui-page, html.v2v-twin body { background: var(--bg) !important; }

/* The page is a size container: layouts follow the width the page really gets (sidebar open or
   collapsed, pop-out window), not the window width. */
.twx { container: twx / inline-size; --glass: rgba(10, 17, 25, .86); --gline: rgba(120, 165, 205, .28); color: var(--text); }
.twx .t-ok { color: var(--ok); } .twx .t-warn { color: var(--warn); } .twx .t-crit { color: var(--crit); } .twx .t-unk { color: var(--unk); }
.twx-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
.twx button { -webkit-tap-highlight-color: transparent; }
.twx .vx-seg button:active, .twx-ic:active, .twx .vx-btn:active { transform: translateY(1px); }
.twx .vx-seg button.on { background: rgba(63, 182, 232, .16); color: #e9f6fd; box-shadow: 0 0 0 1px rgba(63, 182, 232, .55); }

/* title bar */
.twx-bar { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 8px 12px; background: var(--panel); border: 1px solid var(--border); border-radius: 6px 6px 0 0; }
.twx-bar-l { display: flex; align-items: center; gap: 8px; font-size: 15px; color: var(--text); } .twx-bar-l .v-icon { color: var(--accent); }
.twx-bar-c { flex: 1; display: flex; flex-wrap: wrap; justify-content: center; align-items: baseline; column-gap: 10px; min-width: 200px; font-variant-numeric: tabular-nums; }
.twx-bar-c b { font-size: 15px; font-weight: 600; white-space: nowrap; } .twx-bar-c span { font-size: 13px; color: var(--muted); white-space: nowrap; }
.twx-bar-r { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.twx-bar-r .vx-seg button { display: inline-flex; align-items: center; gap: 6px; min-height: 36px; }
.twx-scn { min-height: 40px; padding: 6px 10px; font-size: 13.5px; }
.twx-ic { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 6px; border: 1px solid var(--border2); background: var(--panel2); color: var(--muted); cursor: pointer; transition: color .15s, border-color .15s; }
.twx-ic:hover { color: var(--text); border-color: var(--accent); } .twx-ic:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.twx-more { padding: 4px 6px; margin: -4px -6px; border-radius: 4px; }

/* hero */
.twx-hero { position: relative; height: clamp(500px, 68vh, 760px); border: 1px solid var(--border); border-top: 0; overflow: hidden; background: #0a1016; }
.twx-hero::after { content: ""; position: absolute; inset: 0; border: 2px solid transparent; pointer-events: none; transition: border-color .2s ease-out; z-index: 6; }
.twx-hero.w1::after { border-color: var(--warn); } .twx-hero.w2::after { border-color: var(--crit); }
.twx-stage { position: absolute; inset: 0; }
/* perspective and rotateX come from data.tilt (inline style) so the camera maths uses the same numbers */
.twx-aerial { position: absolute; inset: 0; overflow: hidden; pointer-events: none; }
.twx-tilt { position: absolute; top: -50%; bottom: -50%; left: -28%; right: -28%; transform-origin: 50% 50%; background: #10171f; }
.twx-tilt .leaflet-tile-pane { filter: saturate(.85) brightness(.78) contrast(1.08); }
.twx-tilt .leaflet-control-attribution { display: none; }
.twx-vignette { position: absolute; inset: 0; pointer-events: none; background: linear-gradient(180deg, rgba(6, 10, 15, .75) 0%, rgba(6, 10, 15, 0) 26%, rgba(6, 10, 15, 0) 78%, rgba(6, 10, 15, .6) 100%); }
.twx-schem { position: absolute; inset: 0; width: 100%; height: 100%; }
/* under the overlay panels (z 5) so they stay readable; the darkened scene says "nothing to show here" */
.twx-empty { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; color: #dbe5ef; text-align: center; padding: 24px; z-index: 4; background: radial-gradient(ellipse at center, rgba(6, 10, 15, .94) 0%, rgba(6, 10, 15, .78) 45%, rgba(6, 10, 15, .55) 100%); }
.twx-empty b { font-size: 17px; font-weight: 700; }
.twx-empty div { max-width: 46ch; color: var(--muted); font-size: 14px; line-height: 1.5; }
.twx-empty .v-icon { color: var(--accent); }
.twx-empty .vx-btn { margin-top: 6px; min-height: 44px; }

/* overlay panels */
.twx-ov { position: absolute; z-index: 5; background: var(--glass); border: 1px solid var(--gline); border-radius: 6px; backdrop-filter: blur(6px); color: var(--text); box-shadow: 0 6px 24px rgba(0, 0, 0, .35); }
.twx-ov header { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px 6px; font-size: 14px; font-weight: 650; }
.twx-ov header em { font-style: normal; font-size: 12px; font-weight: 600; white-space: nowrap; }
/* wide: module top-left, table top-centre in the free column between the side panels */
.twx-lcol { display: contents; }
.twx-ov-tl { left: 14px; top: 14px; width: 410px; }
.twx-ov-tc { left: calc(50% + 35px); top: 14px; transform: translateX(-50%); width: max-content; max-width: calc(100% - 798px); padding: 6px 10px; }
.twx-ov-tr { right: 14px; top: 14px; width: 340px; }
.twx-ov-bc { left: 50%; bottom: 14px; transform: translateX(-50%); display: flex; gap: 0; padding: 6px 4px; }
.twx-ov-bl { left: 14px; bottom: 14px; padding: 3px; background: var(--glass); border-color: var(--gline); }
.twx-ov-bl button { min-height: 40px; }

/* module diagram */
.twx-mod { display: grid; grid-template-columns: minmax(0, 1fr) 42px minmax(0, 1fr) 42px minmax(0, 1fr) 42px minmax(0, 1fr); align-items: center; padding: 6px 10px 8px; }
.twx-node { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 2px; padding: 8px 2px; border: 1px solid var(--gline); border-radius: 6px; background: rgba(22, 33, 45, .7); min-width: 0; }
.twx-node b { font-size: 12px; font-weight: 650; line-height: 1.2; white-space: nowrap; } .twx-node small { font-size: 11px; line-height: 1.25; color: var(--muted); }
.twx-node.ok .v-icon { color: var(--ok); } .twx-node.down .v-icon { color: var(--crit); }
.twx-arrow { position: relative; display: flex; flex-direction: column; align-items: center; gap: 2px; min-width: 0; }
.twx-arrow small { font-size: 10.5px; color: var(--accent); font-weight: 650; letter-spacing: -.02em; }
.twx-arrow i { position: relative; display: block; width: 28px; height: 2px; background: var(--border2); overflow: hidden; }
.twx-arrow.live i { background: rgba(63, 182, 232, .35); }
/* packets: transform-only animation */
.twx-arrow.live i::after { content: ""; position: absolute; top: -1px; left: 0; width: 8px; height: 4px; border-radius: 2px; background: var(--accent); animation: twx-r 1s linear infinite; }
.twx-arrow.live i.rev::after { background: var(--ok); animation-name: twx-l; }
@keyframes twx-r { from { transform: translateX(-8px); } to { transform: translateX(28px); } }
@keyframes twx-l { from { transform: translateX(28px); } to { transform: translateX(-8px); } }
.twx-ov-tl footer { display: flex; flex-wrap: wrap; gap: 4px 16px; padding: 6px 12px 9px; border-top: 1px solid var(--gline); font-size: 12.5px; color: var(--muted); }
.twx-ov-tl footer b { color: var(--text); font-weight: 650; }

/* vehicle table */
.twx-ov-tc table { border-collapse: collapse; width: 100%; font-size: 12.5px; }
.twx-ov-tc th { text-align: left; font-weight: 600; color: var(--muted); padding: 2px 8px 4px; font-size: 12px; }
.twx-ov-tc td { padding: 3px 8px; white-space: nowrap; font-variant-numeric: tabular-nums; }
.twx-ov-tc td small { color: var(--muted); }
.twx-ov-tc .vx-dot { margin-right: 6px; }

/* collision risk dashboard */
.twx-cells { display: grid; grid-template-columns: 1.25fr 1fr 1fr; border-top: 1px solid var(--gline); }
.twx-cells.two { grid-template-columns: 1fr 1fr; }
.twx-cells > div { padding: 7px 10px 7px 12px; border-right: 1px solid var(--gline); min-width: 0; }
.twx-cells > div:last-child { border-right: 0; }
.twx-cells small { display: block; font-size: 11.5px; color: var(--muted); }
.twx-cells b { display: flex; align-items: center; gap: 5px; font-size: 19px; font-weight: 700; white-space: nowrap; }
.twx-cells b .v-icon { color: var(--muted); }
.twx-ov-tr { --sc: var(--unk); }
.twx-ov-tr.sf-safe { --sc: var(--ok); } .twx-ov-tr.sf-warning { --sc: var(--warn); } .twx-ov-tr.sf-critical { --sc: var(--crit); }
.twx-sc { color: var(--sc); }
.twx-graph { padding: 8px 12px 6px; border-top: 1px solid var(--gline); }
.twx-graph-h { display: flex; justify-content: space-between; font-size: 12px; color: var(--muted); margin-bottom: 4px; }
.twx-gk { display: flex; gap: 10px; }
.twx-gk i { display: inline-block; width: 12px; height: 3px; border-radius: 2px; margin-right: 5px; vertical-align: middle; }
.k-gap { background: var(--accent); } .k-pdr { background: repeating-linear-gradient(90deg, #b9c6d4 0 4px, transparent 4px 6px); }
.twx-graph svg { width: 100%; height: 90px; display: block; background: rgba(6, 12, 18, .6); border: 1px solid var(--gline); border-radius: 4px; }
.twx-graph-f { display: flex; justify-content: space-between; font-size: 11px; color: var(--faint); margin-top: 2px; }
.twx-gl { stroke: rgba(147, 166, 186, .16); stroke-width: 1; vector-effect: non-scaling-stroke; }
.twx-band { fill: var(--sc); opacity: .18; }
/* gap = accent, delivery = neutral dashed: status colours stay reserved for states */
.twx-area { fill: rgba(63, 182, 232, .12); }
.twx-line { fill: none; stroke: var(--accent); stroke-width: 2; vector-effect: non-scaling-stroke; }
.twx-line2 { fill: none; stroke: #b9c6d4; stroke-width: 1.5; stroke-dasharray: 4 2; opacity: .85; vector-effect: non-scaling-stroke; }

/* digital twin status strip */
.twx-ov-bc span { display: flex; flex-direction: column; padding: 2px 14px; border-right: 1px solid var(--gline); white-space: nowrap; }
.twx-ov-bc span:last-child { border-right: 0; }
.twx-ov-bc small { font-size: 11px; color: var(--muted); } .twx-ov-bc b { font-size: 13px; font-weight: 650; }

/* Leaflet car markers inside the tilted aerial layer. The vehicle table carries speed and heading, so the
   label is just the name, centred under the car (no sideways overlap with the other car), and stretched
   vertically to undo the foreshortening of the tilt. "tap to identify" does not apply: the scene is display-only. */
.twx-tilt .vx-car { scale: 1.3; }
.twx-tilt .vx-car-lbl { left: 50%; top: 48px; transform: translateX(-50%) scaleY(1.3); transform-origin: 50% 0; font-size: 13px; padding: 2px 8px; border-left-width: 1px; border-bottom: 3px solid var(--c); }
.twx-tilt .vx-car-lbl small { display: none; }
.twx-tilt .vx-car-lbl.twx-up { top: auto; bottom: 62px; transform-origin: 50% 100%; border-bottom-width: 1px; border-top: 3px solid var(--c); }
.twx-tilt.twx-tight .vx-dist { display: none; }
.twx-tilt .vx-dist { font-size: 14px; padding: 3px 10px; transform: translate(-50%, -170%) scaleY(1.3); }



/* 3D twin on the real map */
.twx-ml { position: absolute; inset: 0; }
.twx-ml .maplibregl-ctrl-attrib { background: rgba(8, 14, 21, .75); color: #93a7bb; font-size: 11px; }
.twx-ml .maplibregl-ctrl-attrib a { color: #b8c7d6; }
.mlx-lbl, .mlx-gap { padding: 3px 9px; border-radius: 4px; background: rgba(8, 14, 21, .9); border: 1.5px solid #7b8fa4; color: #f1f5f9; font: 650 12.5px var(--font); font-variant-numeric: tabular-nums; white-space: nowrap; pointer-events: none; }
.mlx-gap { border-radius: 11px; }
.mlx-lbl.l-ok, .mlx-gap.l-ok { border-color: #39d98a; } .mlx-lbl.l-warn, .mlx-gap.l-warn { border-color: #f5b841; } .mlx-lbl.l-crit, .mlx-gap.l-crit { border-color: #ff5d52; }
.mlx-sos { width: 64px; height: 64px; border-radius: 50%; border: 3px solid #ff5d52; animation: tw-sos 1.6s ease-out infinite; pointer-events: none; }
.mlx-haz { width: 0; height: 0; border-left: 11px solid transparent; border-right: 11px solid transparent; border-bottom: 20px solid #f5b841; color: #1d2228; font: 800 13px var(--font); line-height: 26px; text-indent: -3px; pointer-events: none; }
@media (prefers-reduced-motion: reduce) { .mlx-sos { animation: none; } }
/* 3D twin (isometric) */
.twx-iso { position: absolute; inset: 0; width: 100%; height: 100%; }
.iso-world { transition: transform .26s linear; }
.iso-car { transition: transform .26s linear; }
.iso-block { fill: #142029; } .iso-road { fill: #1d252d; } .iso-walk { fill: #34404b; }
.iso-zebra { fill: #d9e1e8; opacity: .85; } .iso-yellow { fill: none; stroke: #d8b44a; stroke-width: 1.6; }
.iso-dash { fill: none; stroke: #c9d3dc; stroke-width: 1.6; opacity: .8; } .iso-paint { fill: #c9d3dc; opacity: .55; }
.iso-bt { fill: #3d5064; } .iso-bs { fill: #273444; } .iso-bw { fill: #1e2935; }
.iso-bt, .iso-bs, .iso-bw { stroke: rgba(120, 165, 205, .18); stroke-width: .8; stroke-linejoin: round; }
.iso-win { fill: none; stroke: #ffd58c; stroke-width: 2.2; opacity: .55; } .iso-win.dim { stroke: #8fb8dc; opacity: .22; }
.iso-tree { fill: #2f6b45; stroke: #1f4a30; stroke-width: 1; } .iso-trunk { stroke: #4a3a2a; stroke-width: 2; }
.iso-face { stroke: rgba(0, 0, 0, .35); stroke-width: .6; stroke-linejoin: round; }
.iso-shadow { fill: rgba(0, 0, 0, .45); }
.iso-tail { fill: #ff4b3e; filter: drop-shadow(0 0 4px #ff4b3e); }
.iso-path { opacity: .55; } .iso-head { opacity: .85; }
.p-ok { fill: #39d98a; } .p-warn { fill: #f5b841; } .p-crit { fill: #ff5d52; } .p-unk { fill: #7b8fa4; }
.iso-lbl { fill: rgba(8, 14, 21, .9); stroke-width: 1.5; } .l-ok { stroke: #39d98a; } .l-warn { stroke: #f5b841; } .l-crit { stroke: #ff5d52; } .l-unk { stroke: #7b8fa4; }
.iso-lbl-t, .iso-gap-t { fill: #f1f5f9; font: 650 12.5px var(--font); font-variant-numeric: tabular-nums; }
.iso-gap { fill: rgba(8, 14, 21, .92); stroke-width: 1.5; }
.iso-link { fill: none; stroke: #3fb6e8; stroke-width: 2.5; stroke-dasharray: 6 5; }
.w1 .iso-link { stroke: #f5b841; } .w2 .iso-link { stroke: #ff5d52; }
.iso-sos { fill: none; stroke: #ff5d52; stroke-width: 3; transform-box: fill-box; transform-origin: center; animation: tw-sos 1.6s ease-out infinite; }
.iso-sos2 { animation-delay: .8s; }
.iso-hz-base { fill: rgba(245, 184, 65, .25); }
.iso-note { fill: rgba(219, 229, 239, .55); font: 500 11px var(--font); }
.twx-win { min-height: 36px; }
@media (prefers-reduced-motion: reduce) { .iso-world, .iso-car { transition: none; } .iso-sos { animation: none; } }
/* schematic road */
.tw-verge { fill: #15211f; } .tw-grid { fill: none; stroke: rgba(63, 182, 232, .09); stroke-width: 1; } .tw-road { fill: #23282e; } .tw-road-far { fill: #1f2328; } .tw-median { fill: #2e3a33; }
.tw-edge { stroke: #c9ccd0; stroke-width: 2; opacity: .8; }
.tw-dash { stroke: #c9ccd0; stroke-width: 3; stroke-dasharray: 24 26; opacity: .85; } .tw-dash-far { opacity: .5; }
.tw-car { transition: transform .26s linear; }
.tw-body { stroke: rgba(0, 0, 0, .45); stroke-width: 1.5; }
.tw-glass { fill: #1a2027; opacity: .85; }
.tw-tail { fill: #5a1d1a; } .tw-tail.on { fill: #ff4b3e; }
.tw-lbl { fill: rgba(10, 17, 25, .88); stroke: rgba(120, 165, 205, .35); }
.tw-lbl-t { fill: #f1f3f5; font: 600 13px var(--font); font-variant-numeric: tabular-nums; }
.tw-zone { fill: #3fb6e8; opacity: 0; }
.w1 .tw-zone { fill: #f5b841; opacity: .2; } .w2 .tw-zone { fill: #ff5d52; opacity: .28; }
.tw-link { stroke: #3fb6e8; stroke-width: 2.5; stroke-dasharray: 6 6; fill: none; }
.w1 .tw-link { stroke: #f5b841; } .w2 .tw-link { stroke: #ff5d52; }
.tw-pkt { stroke: #ffffff; stroke-width: 4; stroke-linecap: round; stroke-dasharray: 2 38; fill: none; animation: tw-pkt 1s linear infinite; }
@keyframes tw-pkt { to { stroke-dashoffset: -40; } }
.tw-haz { fill: #f5b841; stroke: #1d2228; stroke-width: 1.5; } .tw-haz-t { fill: #1d2228; font: 800 15px var(--font); }
.tw-sos { fill: none; stroke: #ff5d52; stroke-width: 3; transform-box: fill-box; transform-origin: center; animation: tw-sos 1.6s ease-out infinite; }
@keyframes tw-sos { from { transform: scale(.5); opacity: .95; } to { transform: scale(1.35); opacity: 0; } }

/* bottom row */
.twx-low { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 0; border: 1px solid var(--border); border-top: 0; border-radius: 0 0 6px 6px; overflow: hidden; }
.twx-panel { background: var(--panel); min-width: 0; }
.twx-panel + .twx-panel { border-left: 1px solid var(--border); }
.twx-panel > header { display: flex; align-items: center; justify-content: space-between; padding: 9px 14px; font-size: 14px; font-weight: 650; border-bottom: 1px solid var(--border); }

.twx-sens { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.3fr); gap: 10px; padding: 10px 12px; }
.twx-sens-l { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.twx-sens-l li { display: grid; grid-template-columns: 16px 1fr; gap: 8px; align-items: start; }
.twx-sens-l i { width: 12px; height: 12px; border-radius: 50%; margin-top: 3px; }
.twx-sens-l b { font-size: 13px; font-weight: 650; display: block; } .twx-sens-l small { font-size: 11.5px; color: var(--muted); line-height: 1.4; }
.d-ok { background: var(--ok); } .d-warn { background: var(--warn); } .d-crit { background: var(--crit); } .d-unk { background: var(--unk); }
.twx-plan { width: 100%; max-width: 320px; height: auto; justify-self: center; align-self: start; border-radius: 4px; border: 1px solid var(--border); }
.pl-bg { fill: #0f1821; } .pl-st path { stroke: #1d2a37; stroke-width: 6; } .pl-road { stroke: #2b3b4c; stroke-width: 18; }
.pl-link { stroke: var(--accent); stroke-width: 2; stroke-dasharray: 4 4; }
.pl-range { fill: rgba(63, 182, 232, .08); stroke: rgba(63, 182, 232, .4); stroke-dasharray: 3 3; }
.pd-ok { fill: var(--ok); } .pd-warn { fill: var(--warn); } .pd-crit { fill: var(--crit); } .pd-unk { fill: var(--unk); }
.pl-t { fill: var(--text); font: 600 10px var(--font); } .pl-none { fill: var(--muted); font-size: 12px; }

.twx-ana-g { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
.twx-sub { padding: 10px 14px; border-bottom: 1px solid var(--border); min-width: 0; }
.twx-sub:nth-child(odd) { border-right: 1px solid var(--border); }
.twx-sub:nth-child(n+3) { border-bottom: 0; }
.twx-sub-h { display: flex; align-items: center; justify-content: space-between; font-size: 13px; font-weight: 650; margin-bottom: 6px; }
.twx-sub-h em { font-style: normal; font-weight: 500; color: var(--muted); font-size: 12px; }
.twx-bars { width: 100%; height: 120px; display: block; }
.twx-ax { fill: var(--faint); font: 500 10px var(--font); }
.bar-tx { fill: #5d7186; } .bar-rx { fill: var(--accent); } .bar-rx.low { fill: var(--warn); }
.twx-bars rect { transition: y .3s ease-out, height .3s ease-out; }
.twx-key { display: flex; gap: 14px; flex-wrap: wrap; font-size: 12px; color: var(--muted); margin-top: 4px; }
.twx-key i { display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; }
.k-tx { background: #5d7186; } .k-rx { background: var(--accent); } .k-now { background: var(--accent); } .k-avg { background: #5d7186; }
.twx-hbars { display: grid; gap: 10px; padding: 6px 0 4px; }
.twx-hbar { display: grid; grid-template-columns: 84px 1fr 34px; align-items: center; gap: 8px; font-size: 12.5px; }
.twx-hbar > div { position: relative; height: 18px; background: rgba(147, 166, 186, .1); border-radius: 3px; overflow: hidden; }
.twx-hbar i { position: absolute; left: 0; border-radius: 3px; transition: width .3s ease-out; }
.twx-hbar i.now { top: 0; height: 11px; } .twx-hbar i.avg { bottom: 0; height: 6px; background: #5d7186; }
.twx-hbar b { text-align: right; }
.twx-gauge-w { display: flex; flex-direction: column; align-items: center; text-align: center; }
.twx-gauge-w .twx-sub-h { align-self: stretch; }
.twx-gauge { position: relative; width: 100%; max-width: 210px; --gc: var(--unk); }
.twx-gauge.g-ok { --gc: var(--ok); } .twx-gauge.g-warn { --gc: var(--warn); } .twx-gauge.g-crit { --gc: var(--crit); }
.twx-gauge svg { width: 100%; display: block; }
.twx-g-bg, .twx-g-fg { fill: none; stroke-width: 13; stroke-linecap: round; }
.twx-g-bg { stroke: rgba(147, 166, 186, .18); } .twx-g-fg { stroke: var(--gc); transition: stroke-dasharray .4s ease-out; }
.twx-g-v { position: absolute; left: 0; right: 0; bottom: 2px; }
.twx-g-v b { font-size: 32px; font-weight: 750; color: var(--gc); } .twx-g-v span { font-size: 14px; color: var(--muted); margin-left: 2px; }
.twx-g-t { font-size: 12.5px; color: var(--muted); margin-top: 4px; }
.twx-anom { list-style: none; margin: 0; padding: 0; display: grid; gap: 6px; }
.twx-anom li { display: grid; grid-template-columns: 18px 1fr; gap: 8px; align-items: start; padding: 6px 8px; border-radius: 4px; background: var(--panel2); border: 1px solid var(--border); font-size: 12.5px; }
.twx-anom li small { display: block; color: var(--muted); font-size: 11.5px; }
.twx-anom .a-crit { border-color: color-mix(in srgb, var(--crit) 45%, transparent); } .twx-anom .a-crit .v-icon, .twx-anom .a-crit b { color: var(--crit); }
.twx-anom .a-warn .v-icon, .twx-anom .a-warn b { color: var(--warn); } .twx-anom .a-info .v-icon { color: var(--info); }
.twx-anom .a-ok .v-icon { color: var(--ok); }

/* Medium width: no room to centre the table, so it stacks under the module diagram on the left. */
@container twx (max-width: 1099px) {
  .twx-lcol { display: flex; flex-direction: column; gap: 10px; position: absolute; left: 14px; top: 14px; width: 410px; z-index: 5; }
  .twx-lcol > .twx-ov { position: relative; left: auto; top: auto; transform: none; width: auto; max-width: none; }
  .twx-ov-tr { width: 320px; }
}
/* Narrow: the scene on top, the panels in one column below it (most important first). */
@container twx (max-width: 859px) {
  .twx-hero { height: auto; display: flex; flex-direction: column; gap: 10px; padding: 10px; padding-top: 370px; }
  .twx-stage { bottom: auto; height: 360px; }
  .twx-lcol { display: contents; }
  .twx-ov, .twx-lcol > .twx-ov { position: relative; inset: auto; transform: none; width: auto; max-width: none; box-shadow: none; }
  /* the 3D / Satellite switch sits just under the scene, so the whole (small) scene is free for the vehicles */
  .twx-ov-bl { position: relative; left: auto; top: auto; bottom: auto; order: 0; align-self: flex-start; box-shadow: none; }
  .twx-ov-tr { order: 1; } .twx-ov-tc { order: 2; } .twx-ov-tl { order: 3; } .twx-ov-bc { order: 4; flex-wrap: wrap; row-gap: 6px; }
  .twx-low { grid-template-columns: 1fr; } .twx-panel + .twx-panel { border-left: 0; border-top: 1px solid var(--border); }
  .twx-bar-c { order: 3; flex-basis: 100%; justify-content: flex-start; }
}
@container twx (max-width: 600px) {
  .twx-hero { padding-top: 330px; } .twx-stage { height: 320px; }
  .twx-mod { grid-template-columns: minmax(0, 1fr) 24px minmax(0, 1fr) 24px minmax(0, 1fr) 24px minmax(0, 1fr); padding: 6px; }
  .twx-arrow i { width: 18px; } .twx-arrow small { display: none; }
  .twx-node { padding: 6px 1px; } .twx-node b { font-size: 11.5px; }
  .twx-ana-g { grid-template-columns: 1fr; } .twx-sub:nth-child(odd) { border-right: 0; } .twx-sub:nth-child(n+3) { border-bottom: 1px solid var(--border); }
  .twx-sub:last-child { border-bottom: 0; }
  .twx-sens { grid-template-columns: 1fr; }
  .twx-cells b { font-size: 17px; } .twx-cells > div { padding: 7px 10px; }
  .twx-ov-tc td, .twx-ov-tc th { padding-left: 6px; padding-right: 6px; }
  .twx-ov-bc { display: grid; grid-template-columns: repeat(auto-fit, minmax(132px, 1fr)); padding: 4px; }
  .twx-ov-bc span { padding: 4px 8px; border-right: 0; }
  .twx-node b { white-space: normal; overflow-wrap: anywhere; }
}
/* touch screens and phones: 44 px targets */
@media (pointer: coarse), (max-width: 760px) {
  .twx-bar-r .vx-seg button, .twx-ov-bl button { min-height: 44px; }
  .twx-scn { min-height: 44px; } .twx-ic { width: 44px; height: 44px; }
  .twx-more { display: inline-flex; align-items: center; min-height: 44px; min-width: 44px; justify-content: center; margin: -12px -8px; }
}
@media (prefers-reduced-motion: reduce) {
  .tw-car, .twx-bars rect, .twx-g-fg, .twx-hbar i { transition: none; }
  .tw-pkt, .tw-sos, .twx-arrow.live i::after { animation: none; }
}
</style>
