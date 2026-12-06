<template>
  <div class="vx mpx">
    <div class="vx-card mpx-main">
      <div class="vx-card-h"><v-icon icon="mdi-map-marker-radius-outline"></v-icon>Live Vehicle Map
        <div class="vx-right">
          <div class="vx-seg">
            <button v-for="l in ['Satellite', 'Streets', 'Dark']" :key="l" :class="{ on: mapLayer === l }" @click="mapSetLayer(l)">{{ l }}</button>
          </div>
          <button class="vx-btn sm mpx-btn" @click="mapFit" title="Zoom once to show all vehicles"><v-icon icon="mdi-fit-to-screen-outline" size="16"></v-icon>Fit</button>
          <button class="vx-btn sm mpx-btn" :class="{ primary: follow }" :aria-pressed="follow" @click="follow = !follow" title="Keep all vehicles in view as they move (moving the map by hand turns this off)"><v-icon icon="mdi-crosshairs-gps" size="16"></v-icon>{{ follow ? 'Following' : 'Follow' }}</button>
        </div>
      </div>
      <div class="vx-card-b" style="flex:1;display:flex">
        <div class="vx-map mpx-map">
          <div ref="map" style="position:absolute;inset:0"></div>
          <!-- legend: open on wide screens, a small toggle on phones so it never hides the vehicles -->
          <details class="vx-map-over mpx-legend" :open="legendOpen" @toggle="legendOpen = $event.target.open; $nextTick(() => follow && mapFollowStep())">
            <summary class="mpx-lgt">Legend</summary>
            <div v-for="v in vs" :key="'l' + v.id" class="mpx-lg"><span class="vx-dot" :style="{ background: vColor(v.id) }"></span>{{ vName(v) }}{{ v.isGateway && !isOwner ? ' (gateway)' : '' }}</div>
            <div v-if="isOwner && vs.some((v) => v.anon)" class="mpx-lg vx-faint">Click a nearby car to see its number</div>
            <div class="mpx-lg"><span class="mpx-dash"></span>V2V link (colour = warning level)</div>
            <div class="mpx-lg"><span class="mpx-haz"></span>Reported road hazard</div>
            <div class="mpx-lg"><span class="mpx-sos"></span>SOS location</div>
          </details>
          <div v-if="mapErr" class="vx-empty" style="position:absolute;inset:0"><v-icon icon="mdi-map-marker-off" size="34"></v-icon>Map unavailable: {{ mapErr }}</div>
          <div v-else-if="m && !vs.some((v) => v.gpsValid)" class="vx-map-over mpx-none" role="status">{{ vs.length ? 'No vehicle has a GPS fix, so nothing can be placed on the map.' : (online ? 'No OBU reporting, so no vehicle is shown.' : 'Gateway offline: no OBU reporting, so no vehicle is shown.') }}</div>
        </div>
      </div>
    </div>

    <div class="mpx-side">
      <div class="vx-card">
        <div class="vx-card-h"><v-icon icon="mdi-car-info"></v-icon>Selected vehicle</div>
        <div class="vx-card-b">
          <div v-if="!vs.length" class="vx-empty"><v-icon icon="mdi-car-off" size="28"></v-icon>No vehicles reporting</div>
          <template v-else>
            <div class="vx-seg" style="margin-bottom:12px"><button v-for="v in vs" :key="v.id" :class="{ on: sel && sel.id === v.id }" @click="pick(v.id)">{{ vName(v) }}</button></div>
            <div v-if="sel && sel.anon" class="vx-kv">
              <div>Vehicle number</div><div>{{ plateOf(sel) }}</div>
              <div>Status</div><div><span class="vx-badge" :class="sel.online && online ? 's-ok' : 's-crit'">{{ sel.online && online ? 'In radio range' : 'Not heard' }}</span></div>
              <div>Distance from you</div><div>{{ fx(distTo(sel), 1, ' m') }}</div>
              <div>Heading</div><div>{{ sel.dir }}</div>
              <div>Warnings</div><div>{{ sel.events.length ? sel.events.map((e) => e.text).join(', ') : 'None' }}</div>
            </div>
            <p v-if="sel && sel.anon" class="vx-faint" style="font-size:12px;margin:8px 0 0">Other owners' details (battery, sensors) are private.</p>
            <div v-if="sel && !sel.anon" class="vx-kv">
              <div>Status</div><div><span class="vx-badge" :class="sel.online && online ? 's-ok' : 's-crit'">{{ sel.online && online ? 'Online' : 'Offline' }}</span></div>
              <div>Role</div><div>{{ sel.isGateway ? 'Gateway vehicle' : 'Heard over radio' }}</div>
              <div>Speed</div><div>{{ fx(sel.speed, 1, ' km/h') }}</div>
              <div>Heading</div><div>{{ sel.dir }} · {{ fx(sel.heading, 0) }}°</div>
              <div>Latitude</div><div>{{ sel.gpsValid ? sel.lat.toFixed(6) : '—' }}</div>
              <div>Longitude</div><div>{{ sel.gpsValid ? sel.lon.toFixed(6) : '—' }}</div>
              <div><span class="vx-tip" data-tip="Horizontal dilution of precision: lower is better (1 = excellent).">GPS quality</span></div><div>{{ sel.gpsValid ? sel.sats + ' sats · HDOP ' + sel.hdop : 'No fix' }}</div>
              <div>Warnings</div><div>{{ sel.events.length ? sel.events.map((e) => e.text).join(', ') : 'None' }}</div>
            </div>
            <button v-if="sel && sel.gpsValid" class="vx-btn sm" style="margin-top:12px" @click="center(sel)"><v-icon icon="mdi-target" size="16"></v-icon>Centre on {{ vName(sel) }}</button>
          </template>
        </div>
      </div>

      <div class="vx-card">
        <div class="vx-card-h"><v-icon icon="mdi-access-point-network"></v-icon>V2V link</div>
        <div class="vx-card-b">
          <div v-if="!link" class="vx-empty">No link between two vehicles.</div>
          <div v-else class="vx-kv">
            <div>Between</div><div>{{ vName(vs.find((v) => v.id === link.a)) }} ↔ {{ vName(vs.find((v) => v.id === link.b)) }}</div>
            <div><span class="vx-tip" data-tip="Calculated by the gateway OBU from both GPS positions.">Distance</span></div><div>{{ fx(link.distance, 1, ' m') }}</div>
            <div><span class="vx-tip" data-tip="Time to collision at the current closing speed. Only shown while the vehicles are closing in.">Time to collision</span></div><div>{{ link.ttc === null ? 'not closing in' : fx(link.ttc, 1, ' s') }}</div>
            <div>Warning level</div><div><span class="vx-badge" :class="['s-ok', 's-warn', 's-crit'][link.warn]">{{ ['SAFE', 'CAUTION', 'CRITICAL'][link.warn] }}</span></div>
          </div>
        </div>
      </div>

      <div class="vx-card">
        <div class="vx-card-h"><v-icon icon="mdi-alert-rhombus-outline"></v-icon>Road hazards <div class="vx-right vx-faint">since SCADA start</div></div>
        <div class="vx-card-b">
          <div v-if="!hazards.length" class="vx-empty">No hazards reported.</div>
          <div v-for="hz in hazards" :key="hz.name" class="mpx-hz" @click="centerLL(hz.lat, hz.lon)">
            <span class="mpx-haz"></span><div><b>{{ hz.name }}</b><div class="vx-faint" style="font-size:12px">{{ hz.lat.toFixed(5) }}, {{ hz.lon.toFixed(5) }}</div></div>
            <span class="vx-badge s-warn nodot" style="margin-left:auto">{{ hz.count }} report{{ hz.count > 1 ? 's' : '' }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  // follow is on by default (the vehicles drive about 15 m every second, so a still map is empty within a minute)
  data () { return { follow: localStorage.getItem('v2v-map-follow') !== '0', legendOpen: window.innerWidth > 1100 && window.innerHeight >= 700 } },   // open only where the map is large
  mounted () { this.mapInit(this.$refs.map) },
  watch: {
    m () { this.mapUpdate(); if (this.follow) this.mapFollowStep(); if (!this.selId && this.vs.length) this.selId = (this.ownVs[0] || this.vs[0]).id },
    follow (on) { localStorage.setItem('v2v-map-follow', on ? '1' : '0'); if (on) this.mapFollowStep() }
  },
  computed: {
    link () { return this.m && this.m.link },
    sel () { return this.vs.find((v) => v.id === this.selId) || null },
    hazards () { return (this.m && this.m.hazards) || [] }
  },
  methods: {
    pick (id) { this.selId = id; this.mapUpdate() },
    center (v) { this.centerLL(v.lat, v.lon) },
    // centring on one vehicle or hazard is a manual view: follow mode stops so it does not pull the map back
    centerLL (lat, lon) { if (this.$_lf) { this.follow = false; this.$_lf.map.setView([lat, lon], Math.max(this.$_lf.map.getZoom(), 18)) } }
  }
}
</script>

<style>
/* wide: the map card fills the window height and stays put while the side panels scroll, so the whole map
   (legend included) is always on screen */
.mpx { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; }
.mpx-main { display: flex; flex-direction: column; position: sticky; top: calc(var(--hdr) + 20px); height: calc(100vh - var(--hdr) - 40px); min-height: 520px; }
.mpx-side { display: flex; flex-direction: column; gap: 16px; }
.mpx-map { flex: 1; min-height: 400px; }
.vx-map-over.mpx-legend { left: 10px; bottom: 22px; max-width: calc(100% - 20px); padding: 0 12px; }
.vx-map-over.mpx-legend[open] { padding-bottom: 8px; }
.mpx-lgt { font-weight: 700; cursor: pointer; min-height: 44px; display: flex; align-items: center; gap: 6px; list-style: none; }
.mpx-lgt::-webkit-details-marker { display: none; }
.mpx-lgt::after { content: "▾"; font-size: 11px; color: var(--muted); }
.mpx-legend:not([open]) .mpx-lgt::after { content: "▸"; }
.mpx-lgt:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.mpx-none { left: 50%; top: 50%; transform: translate(-50%, -50%); max-width: min(360px, calc(100% - 40px)); text-align: center; font-size: 13.5px; padding: 12px 16px; }
.mpx-btn { min-height: 40px; }
@media (pointer: coarse), (max-width: 760px) { .mpx-btn { min-height: 44px; } }
.mpx-lg { display: flex; align-items: center; gap: 8px; padding: 2px 0; }
.mpx-dash { width: 18px; border-top: 3px dashed #8ab4f8; }
.mpx-haz { width: 13px; height: 13px; background: #facc15; transform: rotate(45deg); border-radius: 2px; flex: none; display: inline-block; }
.mpx-sos { width: 13px; height: 13px; background: #dc2626; border-radius: 50%; flex: none; display: inline-block; }
.mpx-hz { display: flex; align-items: center; gap: 12px; padding: 8px 4px; border-bottom: 1px solid var(--border); cursor: pointer; }
.mpx-hz:last-child { border-bottom: 0; }
@media (max-width: 1100px) { .mpx { grid-template-columns: 1fr; } .mpx-main { position: static; height: auto; min-height: 0; } .mpx .mpx-map { min-height: 460px; } }
@media (max-width: 600px) { .mpx .mpx-map { min-height: 420px; } .mpx-main > .vx-card-b { padding: 4px 10px 12px; } }
</style>
