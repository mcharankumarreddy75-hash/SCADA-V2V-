// Shared mixin for every V2V-SCADA page template. build_flows.js inlines this object where a
// template says  mixins: [V2V_SHARED]. Data arrives on two topics from the "View model" function:
//   v2v/model  (every poll, 4 Hz)  and  v2v/hist  (every 2 s, live history since SCADA start).
//
// Per-user view: the logged-in profile comes from GET /v2v/api/me (lib/v2v_owners.js).
//   operator -> the full model, unchanged.
//   owner    -> own vehicle in full; other vehicles become anonymous "nearby vehicles" (position,
//               heading, speed, distance and warning flags only, plus the registered vehicle number shown
//               when the user clicks the car); alarms, events and history only for the own vehicle.
// This is a VIEW filter in the browser: the dashboard socket still delivers the full model.
{
  data () {
    return { mRaw: null, hRaw: null, me: window.$v2vMeVal || null, mAt: 0, now: Date.now(), mapErr: '', mapLayer: localStorage.getItem('v2v-maplayer') || 'Satellite', selId: null, plateShown: {} }
  },
  watch: {
    msg: {
      immediate: true,
      handler (x) {
        if (!x || !x.payload) return
        if (x.topic === 'v2v/model') { this.mRaw = x.payload; this.mAt = Date.now() }
        else if (x.topic === 'v2v/hist') this.hRaw = x.payload
        if (this.onMsg) this.onMsg(x)
      }
    }
  },
  mounted () {
    this.$_tick = setInterval(() => { this.now = Date.now() }, 1000)
    if (!this.me) this.loadMe().then((me) => { this.me = me })
  },
  unmounted () {
    clearInterval(this.$_tick)
    if (this.$_ro) { this.$_ro.disconnect(); this.$_ro = null }
    if (this.$_lf && this.$_lf.map) { this.$_lf.map.remove(); this.$_lf = null }
  },
  computed: {
    // SCADA stream: no model for 5 s means this browser lost the live feed
    streamOk () { return !!this.m && this.now - this.mAt < 5000 },
    online () { return this.streamOk && this.m.conn.online },
    vs () { return this.m ? this.m.vehicles : [] },
    // the profile decides the view; nothing is shown until it is known (no flash of other vehicles' data)
    m () { return this.me ? this.viewModel(this.mRaw) : null },
    h () { return this.me ? this.viewHist(this.hRaw) : null },
    isOwner () { return !!(this.me && this.me.role === 'owner') },
    ownVs () { return this.vs.filter((v) => !v.anon) }
  },
  methods: {
    // One request per browser tab, shared by every page template.
    loadMe (force) {
      if (!force && window.$v2vMe) return window.$v2vMe
      window.$v2vMe = fetch('/v2v/api/me', { credentials: 'same-origin', cache: 'no-store' })
        .then((r) => (r.status === 401 ? null : r.json()))
        .then((me) => {
          if (!me || !me.ok) { location.assign('/?next=' + encodeURIComponent(location.pathname)); return null }
          window.$v2vMeVal = me
          return me
        })
        .catch(() => window.$v2vMeVal || { role: 'operator', plates: {} })   // server unreachable: keep the page usable
      return window.$v2vMe
    },
    viewModel (p) {
      const me = this.me
      if (!p || !me || me.role !== 'owner') return p
      const own = me.obuId
      const plates = me.plates || {}
      const vehicles = p.vehicles.map((v) => v.id === own
        ? Object.assign({}, v, { mine: true, plate: me.vehicle })
        : {
            id: v.id, slot: v.slot, isGateway: v.isGateway, online: v.online, anon: true, plate: plates[v.id] || null,
            lat: v.lat, lon: v.lon, heading: v.heading, dir: v.dir, gpsValid: v.gpsValid, ageMs: v.ageMs,
            distance: v.distance, warn: v.warn, hardBrake: v.hardBrake, crash: v.crash, rollover: v.rollover, hazard: v.hazard,
            speed: v.speed, accel: null, roll: null, pitch: null, sats: null, hdop: null, battery: null, lowBattery: false,
            rssi: null, snr: null, pdr: null, ttc: null,
            events: v.events.filter((e) => e.sev === 'danger' || e.text === 'HARD BRAKING' || e.text === 'ROAD HAZARD')
          })
      const link = p.link && (p.link.a === own || p.link.b === own) ? p.link : null
      // server texts name vehicles by number; an owner reads "your vehicle" / "a nearby vehicle"
      const ren = (t) => {
        if (typeof t !== 'string') return t
        const r = t.replace(/\bVehicle (\d+)\b/g, (x, n) => (Number(n) === own ? 'your vehicle' : 'a nearby vehicle'))
        return r.charAt(0).toUpperCase() + r.slice(1)
      }
      const who = (o) => Object.assign({}, o, { who: o.vid === own ? 'My vehicle' : o.who })
      const list = p.alarms.list.filter((a) => a.vid === own).map(who)
      const alarms = { list, active: list.length, critical: list.filter((a) => a.sev === 'CRITICAL').length, unacked: list.filter((a) => a.critical && !a.acked).length }
      const events = p.events.filter((e) => e.vid === own || e.vid === 0).map(who)
      const safety = p.safety && Object.assign({}, p.safety, { title: ren(p.safety.title), detail: ren(p.safety.detail), items: (p.safety.items || []).map((i) => Object.assign({}, i, { text: ren(i.text) })) })
      return Object.assign({}, p, { vehicles, link, alarms, events, safety })
    },
    viewHist (h) {
      const me = this.me
      if (!h || !me || me.role !== 'owner' || !h.v) return h
      const v = {}
      if (h.v[me.obuId]) v[me.obuId] = h.v[me.obuId]
      return Object.assign({}, h, { v })
    },
    // Display name: the operator sees "Vehicle n"; an owner sees "My vehicle" and "Nearby vehicle".
    vName (v) {
      if (!v) return '—'
      if (v.mine) return 'My vehicle'
      if (v.anon) return 'Nearby vehicle'
      const pl = this.me && this.me.plates && this.me.plates[v.id]
      return 'Vehicle ' + v.id + (pl ? ' · ' + pl : '')
    },
    // Registration number of a nearby vehicle, revealed on click (owners) / always known (operator).
    plateOf (v) { return (v && (v.plate || (this.me && this.me.plates && this.me.plates[v.id]))) || 'Not registered (OBU ' + (v ? v.id : '?') + ')' },
    revealPlate (id) { this.plateShown = Object.assign({}, this.plateShown, { [id]: !this.plateShown[id] }) },
    // Distance from my vehicle: the link distance when the link is between us, else the OBU-reported one.
    distTo (v) {
      const l = this.m && this.m.link
      if (l && l.distance !== null && v && (l.a === v.id || l.b === v.id)) return l.distance
      return v ? v.distance : null
    },
    fx (x, d = 1, unit = '') { return (x === null || x === undefined || Number.isNaN(Number(x))) ? '—' : Number(x).toFixed(d) + unit },
    clock (ms) { return ms ? new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—' },
    ago (ms) {
      if (!ms) return '—'
      const s = Math.max(0, Math.round((this.now - ms) / 1000))
      return s < 2 ? 'just now' : s < 60 ? s + ' s ago' : Math.floor(s / 60) + ' min ago'
    },
    vColor (id) { return ['var(--v1)', 'var(--v2)', 'var(--v3)', 'var(--v4)'][(id - 1) % 4] || 'var(--v3)' },
    // Vehicle identity colours avoid red/amber/green, which are reserved for warning states (match --v1..--v4).
    vHex (id) { return ['#2b6cc4', '#c4621f', '#2a8a78', '#a8509f'][(id - 1) % 4] || '#c4621f' },
    sevCls (sev) { return { CRITICAL: 'crit', HIGH: 'crit', MEDIUM: 'warn', LOW: 'info' }[sev] || 'unk' },
    stCls (st) { return { ok: 'ok', warn: 'warn', down: 'crit', unknown: 'unk' }[st] || 'unk' },
    coord (v) { return v && v.gpsValid ? v.lat.toFixed(5) + ', ' + v.lon.toFixed(5) : 'no GPS fix' },
    go (p) { this.$router.push('/dashboard' + p) },

    // SVG polyline for a series; nulls break the line. Returns '' when fewer than 2 points.
    spark (arr, w, h, min, max) {
      if (!arr || arr.length < 2) return ''
      const vals = arr.filter((v) => v !== null && v !== undefined)
      if (vals.length < 2) return ''
      const lo = min !== undefined ? min : Math.min(...vals)
      let hi = max !== undefined ? max : Math.max(...vals)
      if (hi === lo) hi = lo + 1
      const n = arr.length - 1
      let d = ''; let pen = false
      arr.forEach((v, i) => {
        if (v === null || v === undefined) { pen = false; return }
        const x = (i / n) * w
        const y = h - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * h
        d += (pen ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1) + ' '
        pen = true
      })
      return d
    },
    range (arrs, padFrac = 0.1) {
      const vals = [].concat(...arrs).filter((v) => v !== null && v !== undefined)
      if (!vals.length) return [0, 1]
      let lo = Math.min(...vals); let hi = Math.max(...vals)
      const p = (hi - lo) * padFrac || 1
      return [lo - p, hi + p]
    },

    // ---------------- Leaflet map (Leaflet is served by the worldmap node at /worldmap/leaflet)
    loadLeaflet () {
      if (window.L) return Promise.resolve(window.L)
      if (window.$v2vLeaflet) return window.$v2vLeaflet
      window.$v2vLeaflet = new Promise((resolve, reject) => {
        const css = document.createElement('link')
        css.rel = 'stylesheet'; css.href = '/worldmap/leaflet/leaflet.css'
        document.head.appendChild(css)
        const s = document.createElement('script')
        s.src = '/worldmap/leaflet/leaflet.js'
        s.onload = () => resolve(window.L)
        s.onerror = () => { window.$v2vLeaflet = null; reject(new Error('Leaflet could not be loaded')) }
        document.head.appendChild(s)
      })
      return window.$v2vLeaflet
    },
    mapLayers (L) {
      return {
        Satellite: L.layerGroup([
          L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, attribution: 'Imagery &copy; Esri' }),
          L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 20, maxNativeZoom: 19, opacity: 0.85 })
        ]),
        Streets: L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20, maxNativeZoom: 19, attribution: '&copy; OpenStreetMap contributors' }),
        Dark: L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', { maxZoom: 20, attribution: '&copy; OpenStreetMap &copy; CARTO' })
      }
    },
    async mapInit (el) {
      try {
        const L = await this.loadLeaflet()
        if (!el || this.$_lf) return
        const map = L.map(el, { zoomControl: true, attributionControl: true, minZoom: 3, maxZoom: 20 }).setView([17.385, 78.4867], 17)
        const layers = this.mapLayers(L)
        const name = localStorage.getItem('v2v-maplayer') || 'Satellite'
        ;(layers[name] || layers.Satellite).addTo(map)
        this.$_lf = { L, map, layers, layer: name, cars: {}, line: null, dist: null, haz: {}, sos: {}, fitted: false }
        // re-layout markers (grouping, labels) whenever the zoom changes
        map.on('zoomend', () => this.mapUpdate())
        // the container can change size (sidebar collapse, window resize); keep tiles correct
        this.$_ro = new ResizeObserver(() => map.invalidateSize())
        this.$_ro.observe(el)
        this.mapErr = ''
        this.mapUpdate()
      } catch (e) { this.mapErr = e.message }
    },
    mapSetLayer (name) {
      const lf = this.$_lf
      if (!lf || !lf.layers[name]) return
      lf.map.removeLayer(lf.layers[lf.layer]); lf.layers[name].addTo(lf.map); lf.layer = name
      localStorage.setItem('v2v-maplayer', name)
      this.mapLayer = name
    },
    mapFit () {
      const lf = this.$_lf
      if (!lf) return
      const pts = this.vs.filter((v) => v.gpsValid).map((v) => [v.lat, v.lon])
      if (pts.length === 1) lf.map.setView(pts[0], 18)
      else if (pts.length > 1) lf.map.fitBounds(pts, { padding: [120, 120], maxZoom: 18 })
    },
    // Car marker: the DOM is built once, then only the parts that change are touched (smooth
    // heading rotation, no flicker, clicks keep working while data streams in at 4 Hz).
    carMarker (L, v) {
      const c = this.vHex(v.id)
      const html = '<div class="vx-car" style="--c:' + c + '"><div class="vx-car-ring"></div>' +
        '<svg viewBox="0 0 24 24"><path fill="#fff" d="M12 1.5c-2.6 0-4.3 1.6-4.6 4.2L7 9.5v9.3c0 1.8 1.2 3.2 3 3.4h4c1.8-.2 3-1.6 3-3.4V9.5l-.4-3.8C16.3 3.1 14.6 1.5 12 1.5z"/><path fill="' + c + '" d="M9.2 7.3c1.8-.6 3.8-.6 5.6 0l-.5 3H9.7zM9.5 16h5l.4 2.6c-1.9.5-3.9.5-5.8 0z"/></svg>' +
        '<div class="vx-car-lbl"></div></div>'
      const mk = L.marker([v.lat, v.lon], { icon: L.divIcon({ className: 'vx-car-icon', html, iconSize: [46, 46], iconAnchor: [23, 23] }), zIndexOffset: 500, riseOnHover: true })
      // click selects the car; a selected nearby (anonymous) car shows its registration number, a second click hides it
      mk.on('click', () => { this.selId = (this.selId === v.id && v.anon) ? null : v.id; if (this.onSelect) this.onSelect(this.selId); this.mapUpdate() })
      return mk
    },
    carRefresh (mk, v, selected, showLabel) {
      const el = mk.getElement()
      if (!el) return
      const ring = el.querySelector('.vx-car-ring')
      const svg = el.querySelector('svg')
      const lbl = el.querySelector('.vx-car-lbl')
      const alert = v.crash || v.rollover || v.warn === 2
      ring.classList.toggle('pulse', !!(alert || selected))
      ring.classList.toggle('warn', v.warn === 1 || v.hardBrake)
      svg.style.transform = 'rotate(' + v.heading + 'deg)'
      const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
      let text
      if (v.anon) {
        const d = this.distTo(v)
        const sub = (d !== null && d !== undefined ? Math.round(d) + ' m away · ' : '') + (selected ? 'tap again to close' : 'tap to identify')
        text = esc(selected ? this.plateOf(v) : 'Nearby vehicle') + '<small>' + esc(sub) + '</small>'
      } else text = esc(v.mine ? 'My vehicle · ' + v.plate : this.vName(v)) + '<small>' + Math.round(v.speed) + ' km/h · ' + v.dir + '</small>'
      if (lbl.$t !== text) { lbl.innerHTML = text; lbl.$t = text }
      lbl.style.display = showLabel ? '' : 'none'
    },
    badge (L, lf, key, latlng, html, z) {
      let mk = lf[key]
      if (!mk) {
        mk = L.marker(latlng, { icon: L.divIcon({ className: 'vx-badge-icon', html: '<span class="vx-dist"></span>', iconSize: [0, 0] }), interactive: false, zIndexOffset: z || 1000 }).addTo(lf.map)
        lf[key] = mk
      } else mk.setLatLng(latlng)
      const el = mk.getElement() && mk.getElement().querySelector('.vx-dist')
      if (el && el.$t !== html) { el.innerHTML = html; el.$t = html }
    },
    mapUpdate () {
      const lf = this.$_lf
      if (!lf) return
      const L = lf.L
      const map = lf.map
      const zoom = map.getZoom()
      const sel = this.selId || null
      const placed = this.vs.filter((v) => v.gpsValid && !(v.lat === 0 && v.lon === 0))
      const seen = {}
      for (const v of placed) {
        seen[v.id] = true
        let mk = lf.cars[v.id]
        if (!mk) { mk = this.carMarker(L, v).addTo(map); lf.cars[v.id] = mk } else mk.setLatLng([v.lat, v.lon])
      }
      for (const id of Object.keys(lf.cars)) if (!seen[id]) { map.removeLayer(lf.cars[id]); delete lf.cars[id] }

      // Zoomed out, the cars sit on the same few pixels: hide their labels and show one group badge.
      const pt = (v) => map.latLngToContainerPoint([v.lat, v.lon])
      let grouped = false
      if (placed.length > 1) {
        const p0 = pt(placed[0])
        grouped = placed.slice(1).every((v) => p0.distanceTo(pt(v)) < 70)
      }
      map.getContainer().classList.toggle('vx-z-low', zoom < 15)
      for (const v of placed) this.carRefresh(lf.cars[v.id], v, sel === v.id, !grouped)

      // V2V link: dashed line between the two vehicles of the link, labelled with the OBU-calculated distance
      const lk = this.m && this.m.link
      const a = lk && placed.find((v) => v.id === lk.a)
      const b = lk && placed.find((v) => v.id === lk.b)
      const dtxt = lk && lk.distance !== null ? lk.distance.toFixed(1) + ' m' : '—'
      if (a && b) {
        const pts = [[a.lat, a.lon], [b.lat, b.lon]]
        const col = ['#8ab4f8', '#e3a13b', '#ef5350'][lk.warn] || '#8ab4f8'
        if (!lf.line) lf.line = L.polyline(pts, { color: col, weight: 3, dashArray: '8 8', opacity: 0.95, interactive: false }).addTo(map)
        else { lf.line.setLatLngs(pts); lf.line.setStyle({ color: col }) }
      } else if (lf.line) { map.removeLayer(lf.line); lf.line = null }
      if (placed.length > 1 && (grouped || (a && b))) {
        const mid = a && b ? [(a.lat + b.lat) / 2, (a.lon + b.lon) / 2] : [placed[0].lat, placed[0].lon]
        const html = grouped
          ? placed.map((v) => '<i style="background:' + this.vHex(v.id) + '"></i>' + (v.mine ? 'You' : (v.anon ? 'Nearby' : 'V' + v.id))).join(' + ') + (a && b ? ' · ' + dtxt + ' apart' : '')
          : dtxt
        this.badge(L, lf, 'dist', mid, html)
      } else if (lf.dist) { map.removeLayer(lf.dist); lf.dist = null }

      // reported hazards (tooltip keeps the latest report count) and active SOS positions
      const hz = (this.m && this.m.hazards) || []
      for (const hzd of hz) {
        const tip = 'Road hazard ' + hzd.name + ' · ' + hzd.count + ' report' + (hzd.count > 1 ? 's' : '')
        if (!lf.haz[hzd.name]) {
          lf.haz[hzd.name] = L.marker([hzd.lat, hzd.lon], { icon: L.divIcon({ className: 'vx-haz-icon', html: '<div class="vx-haz"><span>!</span></div>', iconSize: [28, 28], iconAnchor: [14, 14] }) })
            .bindTooltip(tip).addTo(map)
        } else if (lf.haz[hzd.name].getTooltip().getContent() !== tip) lf.haz[hzd.name].setTooltipContent(tip)
      }
      const sosNow = {}
      for (const v of this.vs) if ((v.crash || v.rollover) && v.gpsValid) sosNow[v.id] = v
      for (const id of Object.keys(sosNow)) {
        if (!lf.sos[id]) lf.sos[id] = L.marker([sosNow[id].lat, sosNow[id].lon], { icon: L.divIcon({ className: '', html: '<div class="vx-sos">SOS</div>', iconSize: [34, 34], iconAnchor: [17, 40] }), zIndexOffset: 900 }).bindTooltip('SOS from ' + this.vName(sosNow[id])).addTo(lf.map)
      }
      for (const id of Object.keys(lf.sos)) if (!sosNow[id]) { lf.map.removeLayer(lf.sos[id]); delete lf.sos[id] }
      if (!lf.fitted && Object.keys(seen).length) { lf.fitted = true; this.mapFit() }
    }
  }
}
