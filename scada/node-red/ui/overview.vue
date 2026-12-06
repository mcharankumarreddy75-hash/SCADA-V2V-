<template>
  <div class="vx ovx">
    <div v-if="m && !online" class="vx-banner crit">
      <v-icon icon="mdi-lan-disconnect"></v-icon>
      <div><b>{{ streamOk ? 'No data from the gateway.' : 'This screen lost its connection to the SCADA server.' }}</b> {{ streamOk ? m.safety.detail : 'Check that Node-RED is still running.' }} Values below are the last known data.</div>
    </div>

    <!-- KPI row -->
    <div class="vx-grid">
      <div v-for="v in kpiVehicles" :key="'k' + v.key" class="vx-card vx-kpi c3" :style="{ '--kc': v.v ? vColor(v.v.id) : 'var(--unk)' }">
        <div class="vx-kpi-ic"><v-icon icon="mdi-car-side" size="30"></v-icon></div>
        <div class="vx-kpi-main">
          <div class="vx-kpi-top">
            <span class="vx-kpi-t" :title="isOwner ? 'My vehicle' : ''">{{ isOwner ? me.vehicle : (v.v ? vName(v.v) : 'Vehicles') }}</span>
            <span class="vx-badge" :class="v.v && v.v.online && online ? 's-ok' : (v.v ? 's-crit' : 's-unk')">{{ v.v ? (v.v.online && online ? 'Online' : 'Offline') : 'None' }}</span>
          </div>
          <template v-if="v.v">
            <div class="vx-kpi-v vx-num">{{ Math.round(v.v.speed) }}<small>km/h</small></div>
            <div class="vx-kpi-s"><span><v-icon icon="mdi-navigation-variant" size="14"></v-icon> {{ v.v.dir }}</span>
              <span :class="v.v.gpsValid ? '' : 't-warn'"><v-icon icon="mdi-crosshairs-gps" size="14"></v-icon> {{ v.v.gpsValid ? 'GPS ' + v.v.sats + ' sats' : 'No GPS fix' }}</span></div>
          </template>
          <div v-else class="vx-kpi-s">{{ isOwner ? 'Your OBU is not reporting' : 'No OBU reporting' }}</div>
        </div>
      </div>

      <!-- owners: nearby vehicles (no details; click a row to see the registration number) -->
      <div v-if="isOwner" class="vx-card c3 ovx-near">
        <div class="vx-card-h" style="padding-bottom:6px"><v-icon icon="mdi-car-multiple"></v-icon>Nearby vehicles<div class="vx-right vx-faint">{{ nearby.length }} in range</div></div>
        <div class="vx-card-b" style="padding-top:0">
          <div v-if="!nearby.length" class="vx-faint" style="font-size:13px;padding:6px 0">No other vehicle heard over the V2V radio.</div>
          <button v-for="v in nearby" :key="'n' + v.id" class="ovx-near-row" :class="v.cls" :aria-expanded="!!plateShown[v.id]" @click="revealPlate(v.id)">
            <span class="vx-dot" :style="{ background: vHex(v.id) }"></span>
            <span class="ovx-near-t">{{ plateShown[v.id] ? plateOf(v.v) : 'Nearby vehicle' }}<small>{{ v.state }}</small></span>
            <b class="vx-num">{{ v.d }}</b>
          </button>
          <div v-if="nearby.length" class="vx-faint" style="font-size:12px;margin-top:6px">Click a vehicle to see its number.</div>
        </div>
      </div>

      <div class="vx-card vx-kpi c3" :style="{ '--kc': linkColor }">
        <div class="vx-kpi-ic"><v-icon icon="mdi-access-point-network" size="30"></v-icon></div>
        <div class="vx-kpi-main">
          <div class="vx-kpi-top"><span class="vx-kpi-t">V2V Link</span><span class="vx-badge" :class="'s-' + linkQ.cls">{{ linkQ.text }}</span></div>
          <template v-if="link">
            <div class="vx-kpi-v vx-num">{{ fx(link.distance, 1) }}<small>m apart</small></div>
            <div class="vx-kpi-s"><span class="vx-tip" data-tip="Packet delivery ratio: share of the other vehicle's 5-per-second messages that arrived.">PDR {{ fx(link.pdr, 0, '%') }}</span><span>{{ link.rssi }} dBm</span></div>
          </template>
          <div v-else class="vx-kpi-s">No radio link between two vehicles</div>
        </div>
      </div>

      <div class="vx-card vx-kpi c3" :style="{ '--kc': alertColor }" @click="go('/alarms')" style="cursor:pointer">
        <div class="vx-kpi-ic"><v-icon icon="mdi-alert-outline" size="30"></v-icon></div>
        <div class="vx-kpi-main">
          <div class="vx-kpi-top"><span class="vx-kpi-t">Active Alerts</span><v-icon icon="mdi-chevron-right" class="vx-muted"></v-icon></div>
          <div class="vx-kpi-v vx-num">{{ m ? m.alarms.active : '—' }}</div>
          <div class="vx-kpi-s">
            <span v-if="m && m.alarms.critical" class="t-crit">{{ m.alarms.critical }} critical</span>
            <span v-if="m && m.alarms.unacked" class="t-warn">{{ m.alarms.unacked }} to acknowledge</span>
            <span v-if="m && m.alarms.active && !m.alarms.critical && !m.alarms.unacked">{{ m.alarms.active }} active, none critical</span>
            <span v-if="m && !m.alarms.active">No active alarms</span>
          </div>
        </div>
      </div>
    </div>

    <!-- map + details + events -->
    <div class="vx-grid" style="margin-top:16px">
      <div class="vx-card c6 ovx-mapcard">
        <div class="vx-card-h"><v-icon icon="mdi-map-marker-radius-outline"></v-icon>Live Vehicle Map
          <div class="vx-right"><span class="vx-badge" :class="online ? 's-ok' : 's-unk'">{{ online ? 'Real-time' : 'Paused' }}</span>
            <button class="vx-link" @click="go('/map')">Full map →</button></div>
        </div>
        <div class="vx-card-b">
          <div class="vx-map ovx-map">
            <div ref="map" style="position:absolute;inset:0"></div>
            <button class="vx-btn sm ovx-fit vx-map-btn" :class="{ primary: follow }" :aria-pressed="follow" @click="follow ? (follow = false) : (follow = true, mapFit())" :title="follow ? 'The map keeps all vehicles in view. Click to stop following.' : 'Zoom to all vehicles and keep them in view'"><v-icon :icon="follow ? 'mdi-crosshairs-gps' : 'mdi-fit-to-screen-outline'" size="16"></v-icon>{{ follow ? 'Following' : 'Follow vehicles' }}</button>
            <div v-if="mapErr" class="vx-empty" style="position:absolute;inset:0"><v-icon icon="mdi-map-marker-off" size="34"></v-icon>Map unavailable: {{ mapErr }}</div>
            <div v-else-if="m && !vs.some((v) => v.gpsValid)" class="vx-map-over ovx-none" role="status">{{ vs.length ? 'No vehicle has a GPS fix, so nothing can be placed on the map.' : (online ? 'No OBU reporting, so no vehicle is shown.' : 'Gateway offline: no OBU reporting, so no vehicle is shown.') }}</div>
          </div>
          <!-- legend under the map: on the small overview map an overlay would hide the vehicles -->
          <div v-if="vs.length" class="vx-legend ovx-legend">
            <span v-for="v in vs" :key="'lg' + v.id"><span class="vx-dot" :style="{ background: vColor(v.id) }"></span>{{ vName(v) }}</span>
            <span><span class="ovx-dash"></span>V2V link</span>
          </div>
        </div>
      </div>

      <div class="vx-card c3">
        <div class="vx-card-h"><v-icon icon="mdi-car-info"></v-icon>Vehicle Details<div class="vx-right"><button class="vx-link" @click="go('/vehicles')">More →</button></div></div>
        <div class="vx-card-b">
          <div v-if="!vs.length" class="vx-empty"><v-icon icon="mdi-car-off" size="30"></v-icon>{{ m ? 'No vehicle data yet' : 'Loading…' }}</div>
          <template v-else>
            <div class="vx-seg" style="margin-bottom:12px">
              <button v-for="v in ownVs" :key="'t' + v.id" :class="{ on: sel && sel.id === v.id }" @click="selId = v.id">{{ v.mine ? 'My vehicle' : vName(v) }}</button>
            </div>
            <div v-if="sel" class="vx-kv">
              <div><v-icon icon="mdi-lan-connect" size="16"></v-icon>Status</div><div><span class="vx-badge" :class="sel.online && online ? 's-ok' : 's-crit'">{{ sel.online && online ? 'Online' : 'Offline' }}</span></div>
              <div><v-icon icon="mdi-crosshairs-gps" size="16"></v-icon>Location</div><div style="font-size:12.5px">{{ coord(sel) }}</div>
              <div><v-icon icon="mdi-speedometer" size="16"></v-icon>Speed</div><div>{{ fx(sel.speed, 1, ' km/h') }}</div>
              <div><v-icon icon="mdi-navigation-variant" size="16"></v-icon>Direction</div><div>{{ sel.dir }} ({{ fx(sel.heading, 0) }}°)</div>
              <div><v-icon icon="mdi-clock-outline" size="16"></v-icon>Last update</div><div>{{ sel.isGateway ? clock(mAt) : ago(mAt - sel.ageMs) }}</div>
              <div><v-icon icon="mdi-battery-medium" size="16"></v-icon>Battery</div><div :class="sel.lowBattery ? 't-crit' : ''">{{ sel.battery }}%{{ sel.lowBattery ? ' · low' : '' }}</div>
            </div>
            <div v-if="sel" class="ovx-sens">
              <span class="vx-badge" :class="sel.gpsValid ? 's-ok' : 's-warn'">GPS</span>
              <span class="vx-badge" :class="imuCls(sel)" :title="sel.isGateway ? 'IMU status bit from the gateway' : 'IMU health is only reported for the gateway vehicle'">IMU</span>
              <span class="vx-badge" :class="radioCls(sel)">Radio</span>
            </div>
          </template>
        </div>
      </div>

      <div class="vx-card c3">
        <div class="vx-card-h"><v-icon icon="mdi-bell-outline"></v-icon>Recent Events<div class="vx-right"><button class="vx-link" @click="go('/alarms')">View all →</button></div></div>
        <div class="vx-card-b ovx-events">
          <div v-if="!m || !m.events.length" class="vx-empty"><v-icon icon="mdi-bell-check-outline" size="30"></v-icon>No events since SCADA started</div>
          <div v-for="(e, i) in (m ? m.events.slice(0, 5) : [])" :key="i" class="vx-ev" :class="['e-' + e.sev.toLowerCase(), { cleared: e.cleared }]">
            <v-icon class="vx-ev-ic" :class="'t-' + sevCls(e.sev)" :icon="e.cleared ? 'mdi-check-circle-outline' : (e.sev === 'LOW' ? 'mdi-information-outline' : 'mdi-alert')" size="19"></v-icon>
            <div style="min-width:0;flex:1"><div class="vx-ev-t">{{ e.title }}</div><div class="vx-ev-d">{{ e.who }}{{ e.cleared ? ' · cleared' : '' }} · <span class="vx-num">{{ clock(e.ts) }}</span></div></div>
          </div>
        </div>
      </div>
    </div>

    <!-- safety, comms, system, controls -->
    <div class="vx-grid" style="margin-top:16px">
      <div class="vx-card c4 ovx-safety" :class="'sf-' + safety.state.toLowerCase()">
        <div class="vx-card-h"><v-icon icon="mdi-shield-car"></v-icon>Road Safety Status</div>
        <div class="vx-card-b ovx-sf">
          <div class="ovx-sf-ring"><v-icon :icon="safetyIcon" size="40"></v-icon></div>
          <div style="min-width:0">
            <div class="ovx-sf-state">{{ safety.state }}</div>
            <div class="ovx-sf-t">{{ safety.title }}</div>
            <div class="ovx-sf-d">{{ safety.detail }}</div>
            <div class="ovx-sf-chips">
              <span v-for="c in safety.items" :key="c.text" class="vx-badge" :class="'s-' + c.cls">{{ c.text }}</span>
            </div>
          </div>
        </div>
      </div>

      <div class="vx-card c4">
        <div class="vx-card-h"><v-icon icon="mdi-signal-cellular-3"></v-icon>Communication Statistics<div class="vx-right"><button v-if="!isOwner" class="vx-link" @click="go('/communication')">Details →</button></div></div>
        <div class="vx-card-b ovx-comm">
          <div class="ovx-ring">
            <svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="42" class="ovx-ring-bg"></circle>
              <circle cx="50" cy="50" r="42" class="ovx-ring-fg" :stroke-dasharray="(link ? link.pdr * 2.639 : 0) + ' 264'" :style="{ stroke: linkColor }"></circle></svg>
            <div><b class="vx-num">{{ link ? fx(link.pdr, 1) + '%' : '—' }}</b><span class="vx-tip" data-tip="Packet delivery ratio measured by the gateway for the other vehicle">PDR</span></div>
          </div>
          <div class="vx-kv" style="flex:1">
            <div><span class="vx-dot d-info"></span>Packets sent</div><div>{{ gw ? gw.tx : '—' }}</div>
            <div><span class="vx-dot d-ok"></span>Packets received</div><div>{{ gw ? gw.rx : '—' }}</div>
            <div><span class="vx-dot d-warn"></span>Packet loss</div><div>{{ link ? fx(100 - link.pdr, 1, '%') : '—' }}</div>
            <div><span class="vx-dot" style="background:#b48cf2"></span><span class="vx-tip" data-tip="Half of the last PING round trip. Send a Ping from System Controls to measure it.">Latency</span></div><div>{{ link && link.latency !== null ? fx(link.latency, 0, ' ms') : 'not measured' }}</div>
          </div>
        </div>
        <div class="vx-card-b" style="padding-top:0">
          <svg v-if="h && h.t.length > 1" viewBox="0 0 300 56" class="vx-chart" preserveAspectRatio="none" style="height:56px">
            <line class="gl" x1="0" x2="300" y1="0.5" y2="0.5"></line><line class="gl" x1="0" x2="300" y1="28" y2="28"></line><line class="gl" x1="0" x2="300" y1="55.5" y2="55.5"></line>
            <path :d="spark(h.txr, 300, 52, 0, rateMax)" fill="none" stroke="#38bdf8" stroke-width="2" transform="translate(0,2)" vector-effect="non-scaling-stroke"></path>
            <path :d="spark(h.rxr, 300, 52, 0, rateMax)" fill="none" stroke="#22c55e" stroke-width="2" transform="translate(0,2)" vector-effect="non-scaling-stroke"></path>
          </svg>
          <div v-else class="vx-faint" style="font-size:12px">Packet-rate chart starts after a few seconds of live data.</div>
          <div class="vx-legend" style="margin-top:4px"><span><i style="background:#38bdf8"></i>Tx packets/s</span><span><i style="background:#22c55e"></i>Rx packets/s</span><span class="vx-faint">live, since SCADA start</span></div>
        </div>
      </div>

      <div class="vx-card c4">
        <div class="vx-card-h"><v-icon icon="mdi-heart-pulse"></v-icon>System Status
          <div class="vx-right"><span class="vx-badge" :class="'s-' + sysSummary.cls">{{ sysSummary.text }}</span></div></div>
        <div class="vx-card-b">
          <div class="ovx-sys">
            <div v-for="s in sys" :key="s.k" class="ovx-sys-row">
              <v-icon :icon="s.icon" size="18" class="vx-muted"></v-icon><span>{{ s.name }}</span>
              <span class="vx-badge" :class="'s-' + stCls(s.state)" :title="s.tip || ''">{{ s.text }}</span>
            </div>
          </div>
          <div v-if="!isOwner" class="ovx-quick">
            <button class="vx-btn sm" :disabled="!canSend" @click="cmd('ping')"><v-icon icon="mdi-timer-outline" size="16"></v-icon>Ping</button>
            <button class="vx-btn sm" :disabled="!canSend" @click="cmd('hazard')"><v-icon icon="mdi-alert" size="16"></v-icon>Hazard alert</button>
            <button class="vx-btn sm" @click="go('/controls')"><v-icon icon="mdi-tune-variant" size="16"></v-icon>All controls</button>
          </div>
          <div v-if="sent" class="vx-faint" style="font-size:12px;margin-top:6px">{{ sent }}</div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  // the overview map follows the vehicles until the user pans or zooms it by hand
  data () { return { sent: '', follow: true } },
  mounted () { this.mapInit(this.$refs.map) },
  watch: { m () { this.mapUpdate(); if (this.follow) this.mapFollowStep(); if (!this.selId && this.vs.length) this.selId = (this.ownVs[0] || this.vs[0]).id } },
  computed: {
    gw () { return this.m && this.m.gateway },
    link () { return this.m && this.m.link },
    sel () { return this.ownVs.find((v) => v.id === this.selId) || this.ownVs[0] || null },
    nearby () {
      return this.vs.filter((v) => v.anon && v.online).map((v) => {
        const d = this.distTo(v)
        const alert = v.crash || v.rollover ? 'SOS' : (v.warn === 2 ? 'Collision risk' : (v.hardBrake ? 'Braking hard' : (v.warn === 1 ? 'Closing in' : '')))
        return { id: v.id, v, d: d === null || d === undefined ? '—' : Math.round(d) + ' m', state: alert || (v.gpsValid ? v.dir : 'no GPS fix'), cls: alert ? (v.crash || v.rollover || v.warn === 2 ? 'crit' : 'warn') : '' }
      })
    },
    kpiVehicles () {
      if (this.isOwner) return [{ id: this.me.obuId, key: this.me.obuId, v: this.ownVs[0] || null }]
      // only vehicles that are reporting (live: OBUs heard now); none -> one empty card
      if (!this.vs.length) return [{ id: 0, key: 'none', v: null }]
      return this.vs.slice(0, 2).map((v) => ({ id: v.id, key: v.id, v }))
    },
    linkQ () { return this.m ? this.m.linkQuality : { cls: 'unk', text: 'Unknown' } },
    linkColor () { return { ok: 'var(--ok)', warn: 'var(--warn)', crit: 'var(--crit)' }[this.linkQ.cls] || 'var(--unk)' },
    alertColor () { return !this.m ? 'var(--unk)' : this.m.alarms.critical ? 'var(--crit)' : this.m.alarms.active ? 'var(--warn)' : 'var(--ok)' },
    safety () {
      const s = this.m ? this.m.safety : { state: 'UNKNOWN', title: 'Waiting for data', detail: '', items: [] }
      return this.streamOk ? s : { state: 'UNKNOWN', title: 'No live data', detail: 'This screen is not receiving data, so road safety cannot be assessed.', items: [] }
    },
    safetyIcon () { return { SAFE: 'mdi-check-decagram', WARNING: 'mdi-alert', CRITICAL: 'mdi-car-brake-alert', UNKNOWN: 'mdi-help-circle-outline' }[this.safety.state] },
    sys () {
      const s = (this.m && this.m.system) || []
      const scada = { k: 'scada', name: 'SCADA connection', icon: 'mdi-monitor-dashboard', state: this.streamOk ? 'ok' : (this.m ? 'down' : 'unknown'), text: this.streamOk ? 'Connected' : (this.m ? 'Lost' : 'Connecting') }
      return s.map((x) => this.streamOk ? x : Object.assign({}, x, { state: 'unknown', text: 'Unknown' })).concat([scada])
    },
    sysSummary () {
      const bad = this.sys.filter((s) => s.state === 'down').length
      const unk = this.sys.filter((s) => s.state === 'unknown').length
      if (bad) return { cls: 'crit', text: bad + ' fault' + (bad > 1 ? 's' : '') }
      if (unk) return { cls: 'unk', text: unk + ' unknown' }
      return { cls: 'ok', text: 'All operational' }
    },
    rateMax () { return this.h ? Math.max(8, ...this.h.txr.filter((x) => x !== null), ...this.h.rxr.filter((x) => x !== null)) * 1.15 : 10 }
  },
  methods: {
    imuCls (v) { return v.isGateway && this.gw ? (this.gw.imuOk ? 's-ok' : 's-crit') : 's-unk' },
    radioCls (v) { return v.isGateway ? (this.gw && this.gw.radioOk ? 's-ok' : 's-crit') : (v.online ? 's-ok' : 's-crit') },
    cmd (name) { if (!this.canSend) return; this.send({ topic: 'ui_cmd', payload: { name, target: 0 } }); this.sent = name === 'ping' ? 'Ping sent. Latency updates when the reply arrives.' : 'Hazard alert sent to all vehicles.' }
  }
}
</script>

<style>
.ovx-mapcard { display: flex; flex-direction: column; }
.ovx-mapcard .vx-card-b { flex: 1; display: flex; flex-direction: column; }
.ovx-map { flex: 1; min-height: 420px; }
.ovx-fit { position: absolute; z-index: 500; right: 10px; bottom: 24px; }
.ovx-fit:not(.primary) { background: var(--panel); }
@media (pointer: coarse), (max-width: 760px) { .ovx-fit { min-height: 44px; } }
.ovx-legend { margin-top: 10px; gap: 6px 16px; }
.ovx-legend > span { display: inline-flex; align-items: center; gap: 6px; font-weight: 600; }
.ovx-dash { display: inline-block; width: 18px; border-top: 3px dashed #8ab4f8; }
.ovx-none { left: 50%; top: 50%; transform: translate(-50%, -50%); max-width: min(340px, calc(100% - 40px)); text-align: center; font-size: 13.5px; padding: 12px 16px; }
.ovx-sens { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
.ovx-events { max-height: 430px; overflow: auto; }
.ovx-sf { display: flex; gap: 18px; align-items: center; }
.ovx-sf-ring { width: 84px; height: 84px; border-radius: 50%; display: grid; place-items: center; flex: none; border: 4px solid var(--sc); color: var(--sc); background: color-mix(in srgb, var(--sc) 10%, transparent); }
.ovx-safety { --sc: var(--unk); }
.sf-safe { --sc: var(--ok); } .sf-warning { --sc: var(--warn); } .sf-critical { --sc: var(--crit); } .sf-unknown { --sc: var(--unk); }
.sf-critical { border-color: color-mix(in srgb, var(--crit) 55%, transparent); box-shadow: 0 0 0 1px color-mix(in srgb, var(--crit) 35%, transparent), var(--shadow); }
.ovx-sf-state { font-size: 12px; font-weight: 800; letter-spacing: .12em; color: var(--sc); }
.ovx-sf-t { font-size: 20px; font-weight: 750; line-height: 1.2; margin-top: 2px; }
.ovx-sf-d { color: var(--muted); font-size: 13px; margin-top: 4px; }
.ovx-sf-chips { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 10px; }
.ovx-comm { display: flex; gap: 18px; align-items: center; }
.ovx-ring { position: relative; width: 108px; height: 108px; flex: none; }
.ovx-ring svg { width: 100%; height: 100%; transform: rotate(-90deg); }
.ovx-ring-bg { fill: none; stroke: var(--border); stroke-width: 9; }
.ovx-ring-fg { fill: none; stroke-width: 9; stroke-linecap: round; transition: stroke-dasharray .5s; }
.ovx-ring > div { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; font-size: 12px; color: var(--muted); }
.ovx-ring b { font-size: 21px; color: var(--text); }
.ovx-sys { display: grid; gap: 2px; }
.ovx-sys-row { display: grid; grid-template-columns: 22px 1fr auto; align-items: center; gap: 8px; padding: 5px 0; border-bottom: 1px solid var(--border); font-size: 13.5px; }
.ovx-sys-row:last-child { border-bottom: 0; }
.ovx-quick { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
@media (max-width: 1280px) { .ovx-map { min-height: 360px; } }
.ovx-near-row { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 44px; padding: 6px 8px; margin: 0 0 4px; border: 1px solid var(--border); border-radius: var(--r, 4px); background: var(--panel2); color: var(--text); font: inherit; text-align: left; cursor: pointer; }
.ovx-near-row:hover { border-color: var(--accent); }
.ovx-near-row:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.ovx-near-row.warn { background: var(--warn-bg); } .ovx-near-row.crit { background: var(--crit-bg); }
.ovx-near-t { flex: 1; min-width: 0; font-weight: 600; font-size: 13.5px; }
.ovx-near-t small { display: block; font-weight: 500; color: var(--muted); font-size: 12px; }
</style>
