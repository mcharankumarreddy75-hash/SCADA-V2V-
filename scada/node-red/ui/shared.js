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
    return { mRaw: null, hRaw: null, me: window.$v2vMeVal || null, mAt: 0, now: Date.now(), mapErr: '', mapLayer: localStorage.getItem('v2v-maplayer') || 'Satellite', selId: null, plateShown: {}, simOn: (() => { const q = new URLSearchParams(location.search).get('sim'); if (q === '1' || q === '0') sessionStorage.setItem('v2v-sim', q); return sessionStorage.getItem('v2v-sim') === '1' })(), simScenario: sessionStorage.getItem('v2v-sim-scn') || 'closing' }
  },
  watch: {
    msg: {
      immediate: true,
      handler (x) {
        if (!x || !x.payload || this.simOn) return   // simulation on: live frames are ignored (never mixed)
        if (x.topic === 'v2v/model') { this.mRaw = x.payload; this.mAt = Date.now() }
        else if (x.topic === 'v2v/hist') this.hRaw = x.payload
        if (this.onMsg) this.onMsg(x)
      }
    }
  },
  mounted () {
    this.$_tick = setInterval(() => { this.now = Date.now() }, 1000)
    if (!this.me) this.loadMe().then((me) => { this.me = me })
    this.$_simEv = () => {
      // per window: simulation and live data run side by side in separate browser windows
      const on = sessionStorage.getItem('v2v-sim') === '1'
      this.simScenario = sessionStorage.getItem('v2v-sim-scn') || 'closing'
      if (on !== this.simOn) { this.simOn = on; this.mRaw = null; this.hRaw = null; this.mAt = 0 }
      this.simSync()
    }
    window.addEventListener('v2v-sim', this.$_simEv)
    this.simSync()
  },
  unmounted () {
    window.removeEventListener('v2v-sim', this.$_simEv)
    if (this.$_simUnsub) { this.$_simUnsub(); this.$_simUnsub = null }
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
    m () { return this.me ? this.viewModel(this.steadyHeadings(this.mRaw)) : null },
    h () { return this.me ? this.viewHist(this.hRaw) : null },
    // commands go to the real gateway, so they are blocked while the browser simulation is on
    canSend () { return this.online && !this.simOn },
    isOwner () { return !!(this.me && this.me.role === 'owner') },
    ownVs () { return this.vs.filter((v) => !v.anon) }
  },
  methods: {
    // ---------------- Real map (MapLibre GL, served locally at /vendor/maplibre/, npm package maplibre-gl).
    // Roads, water, parks and building heights come from OpenStreetMap vector tiles (OpenFreeMap).
    // Used by the 3D Twin and the Driver View.
    loadML () {
      if (window.maplibregl) return Promise.resolve(window.maplibregl)
      if (window.$v2vML) return window.$v2vML
      window.$v2vML = new Promise((resolve, reject) => {
        if (!document.getElementById('v2v-ml-css')) {
          const css = document.createElement('link'); css.id = 'v2v-ml-css'; css.rel = 'stylesheet'; css.href = '/vendor/maplibre/maplibre-gl.css'
          document.head.appendChild(css)
        }
        // MapLibre 6 ships as an ES module: import it, then hand the namespace to this (non-module) page code
        const fail = (why) => { window.removeEventListener('v2v-ml', ok); clearTimeout(t); window.$v2vML = null; sc.remove(); reject(new Error(why)) }
        const ok = () => { window.removeEventListener('v2v-ml', ok); clearTimeout(t); resolve(window.maplibregl) }
        const t = setTimeout(() => fail('map library not installed (run npm install in scada/node-red)'), 10000)
        window.addEventListener('v2v-ml', ok)
        const sc = document.createElement('script'); sc.type = 'module'
        sc.textContent = "import * as M from '/vendor/maplibre/maplibre-gl.mjs'; window.maplibregl = M; window.dispatchEvent(new Event('v2v-ml'))"
        sc.onerror = () => fail('map library failed to load')
        document.head.appendChild(sc)
      })
      return window.$v2vML
    },
    // buildingOpacity: the Driver View uses see-through buildings so a car is never hidden behind one
    mlStyle (buildingOpacity = 0.92) {
      // road width in metres -> pixels at each zoom (512 px tiles, latitude of India ~17 N)
      const cls = (list) => ['match', ['get', 'class'], list, true, false]
      const major = ['motorway', 'trunk', 'primary']; const mid = ['secondary', 'tertiary']; const minor = ['minor', 'service', 'track', 'path', 'living_street', 'residential', 'unclassified', 'street']
      const roadW = ['case', cls(major), 1, cls(mid), 0.72, 0.42]
      // zoom must be the top-level input of the expression; the road class scales the output
      const w = (m) => ['interpolate', ['exponential', 2], ['zoom'], 10, ['*', roadW, m * 1024 / 74800], 22, ['*', roadW, m * 4194304 / 74800]]
      return {
        version: 8,
        glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        light: { anchor: 'map', color: '#ffffff', intensity: 0.32, position: [1.3, 200, 35] },
        sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenStreetMap contributors · OpenFreeMap · OpenMapTiles' } },
        layers: [
          { id: 'bg', type: 'background', paint: { 'background-color': '#0d1620' } },
          { id: 'landuse', type: 'fill', source: 'omt', 'source-layer': 'landuse', paint: { 'fill-color': '#111c27' } },
          { id: 'green', type: 'fill', source: 'omt', 'source-layer': 'landcover', filter: cls(['grass', 'wood', 'farmland']), paint: { 'fill-color': '#12301f', 'fill-opacity': 0.75 } },
          { id: 'park', type: 'fill', source: 'omt', 'source-layer': 'park', paint: { 'fill-color': '#12301f', 'fill-opacity': 0.75 } },
          { id: 'water', type: 'fill', source: 'omt', 'source-layer': 'water', paint: { 'fill-color': '#0d2b40' } },
          { id: 'walk', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: cls(major.concat(mid, minor)), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#3a4757', 'line-width': w(20) } },
          { id: 'road', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: cls(major.concat(mid, minor)), layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#252f3a', 'line-width': w(14) } },
          { id: 'rail', type: 'line', source: 'omt', 'source-layer': 'transportation', filter: cls(['rail', 'transit']), paint: { 'line-color': '#3a4552', 'line-width': 1.5, 'line-dasharray': [3, 2] } },
          { id: 'lane', type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom: 16, filter: cls(major.concat(mid)), paint: { 'line-color': '#d8b44a', 'line-width': 1.4, 'line-opacity': 0.8 } },
          { id: 'building', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 14, paint: { 'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 8], 0, '#223041', 60, '#3d5168'], 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 8], 'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0], 'fill-extrusion-opacity': buildingOpacity } },
          { id: 'road-name', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 15, layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:en'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 12 }, paint: { 'text-color': '#93a7bb', 'text-halo-color': '#0d1620', 'text-halo-width': 1.5 } }
        ]
      }
    },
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
    // GPS course over ground is noise when a vehicle is (almost) standing still: below HEADING_HOLD_KMH the last
    // good heading is kept, so cars do not spin on the map while they wait. Display rule only; the data is unchanged
    // elsewhere (alarms, historian). Per browser tab (window.$v2vHd).
    steadyHeadings (p) {
      if (!p || !p.vehicles) return p
      const HEADING_HOLD_KMH = 5
      const store = window.$v2vHd || (window.$v2vHd = {})
      const DIRS = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west']
      const vehicles = p.vehicles.map((v) => {
        const key = (p.source && p.source.kind) + ':' + v.id
        if (v.heading === null || v.heading === undefined) return v
        const slow = v.speed !== null && v.speed !== undefined && v.speed < HEADING_HOLD_KMH
        if (slow && store[key] !== undefined) return store[key] === v.heading ? v : Object.assign({}, v, { heading: store[key], dir: DIRS[Math.round(store[key] / 45) % 8] })
        store[key] = v.heading
        return v
      })
      return Object.assign({}, p, { vehicles })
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


    // ---------------- Browser simulation (SIM). One engine per browser tab (window.$v2vSim); every page
    // component subscribes to it, so shell and page always show the same simulated world. It produces
    // the same model/hist shapes as the "View model" flow function. Nothing is sent to the gateway
    // and nothing is written to the historian.
    setSim (on, scn) {
      if (scn) sessionStorage.setItem('v2v-sim-scn', scn)
      sessionStorage.setItem('v2v-sim', on ? '1' : '0')
      window.dispatchEvent(new Event('v2v-sim'))
    },
    // Open a second window with live data or with the simulation (each window keeps its own mode).
    openWindow (sim) { window.open('/dashboard/twin?sim=' + (sim ? '1' : '0'), sim ? 'v2v-sim-window' : 'v2v-live-window', 'popup,width=1600,height=960') },
    simSync () {
      if (this.simOn && !this.$_simUnsub) {
        const E = this.simEngine()
        E.scenario(this.simScenario)
        this.$_simUnsub = E.subscribe((snap) => {
          this.mRaw = snap.model; this.mAt = Date.now()
          if (snap.hist !== this.hRaw) this.hRaw = snap.hist
        })
      } else if (!this.simOn && this.$_simUnsub) { this.$_simUnsub(); this.$_simUnsub = null }
      else if (this.simOn && window.$v2vSim) window.$v2vSim.scenario(this.simScenario)
    },
    simEngine () {
      if (window.$v2vSim) return window.$v2vSim
      const C = V2V_CONFIG
      const T = 40                                  // seconds per scenario cycle
      // Demo route: a closed 6.0 km loop on real roads in Hyderabad (Main Road, Hyderabad-Janagam Highway,
      // Kachiguda Station Road, Barkatpura Road, Basant Talkies Road, Sultan Bazar Road), from OpenStreetMap via the
      // OSRM router (ODbL), chosen with no U-turn and no out-and-back section, so the vehicles never spin on the spot.
      // The vehicles follow it, so on the map they always drive on the road. [lat, lon] points.
      const ROUTE = [[17.384885,78.486691],[17.384871,78.486872],[17.384865,78.487052],[17.384866,78.48719],[17.38487,78.487315],[17.384872,78.487379],[17.38487,78.487497],[17.384871,78.487639],[17.384872,78.487731],[17.384863,78.48814],[17.38475,78.48884],[17.384689,78.489207],[17.384609,78.489618],[17.384574,78.489797],[17.384444,78.490433],[17.384409,78.490519],[17.384371,78.49058],[17.384323,78.490629],[17.384254,78.490655],[17.383779,78.490824],[17.383647,78.490877],[17.383042,78.491124],[17.382327,78.491349],[17.381639,78.491576],[17.381563,78.491604],[17.381422,78.491642],[17.381159,78.491675],[17.381113,78.491702],[17.381065,78.49176],[17.38104,78.491831],[17.38104,78.491906],[17.381088,78.492058],[17.381183,78.492331],[17.381273,78.4925],[17.38136,78.492641],[17.381406,78.492704],[17.381458,78.492774],[17.381565,78.492898],[17.381767,78.493065],[17.381792,78.49308],[17.381956,78.493187],[17.38198,78.493203],[17.38213,78.493248],[17.382202,78.493269],[17.382201,78.493379],[17.382226,78.493571],[17.382345,78.493993],[17.3825,78.494451],[17.382487,78.494527],[17.38266,78.494923],[17.382806,78.495271],[17.382875,78.495434],[17.38302,78.495765],[17.383087,78.495916],[17.383353,78.496352],[17.383609,78.496682],[17.383771,78.496911],[17.383954,78.497159],[17.38417,78.497418],[17.384295,78.497565],[17.384645,78.497996],[17.384749,78.498123],[17.384901,78.4983],[17.384976,78.498403],[17.385656,78.49929],[17.385828,78.499569],[17.385911,78.499704],[17.386011,78.499867],[17.386225,78.5002],[17.386696,78.500932],[17.386844,78.501162],[17.387018,78.501066],[17.387087,78.50104],[17.387193,78.50099],[17.387235,78.50098],[17.38735,78.500937],[17.387502,78.500799],[17.38776,78.500453],[17.387955,78.500166],[17.387389,78.499659],[17.387687,78.499243],[17.387579,78.499147],[17.38717,78.498776],[17.386544,78.498184],[17.38626,78.497948],[17.386196,78.497854],[17.386188,78.497722],[17.386214,78.497612],[17.386283,78.497524],[17.386378,78.497435],[17.386557,78.49727],[17.386717,78.497073],[17.386788,78.497009],[17.386834,78.496998],[17.386875,78.49701],[17.387697,78.497726],[17.387867,78.497829],[17.388595,78.498444],[17.388709,78.498312],[17.38884,78.498205],[17.388993,78.498171],[17.389152,78.498166],[17.389249,78.498171],[17.38932,78.498166],[17.389358,78.498134],[17.389332,78.498],[17.389316,78.4979],[17.389313,78.497811],[17.389318,78.4977],[17.389343,78.497522],[17.389389,78.497277],[17.38941,78.497201],[17.389455,78.49701],[17.389489,78.496867],[17.389576,78.496354],[17.389598,78.496224],[17.389609,78.496163],[17.389618,78.496096],[17.389628,78.496029],[17.389694,78.49605],[17.390213,78.496216],[17.390252,78.496228],[17.390473,78.496293],[17.390745,78.496378],[17.3908,78.496395],[17.391275,78.496543],[17.391868,78.496728],[17.392188,78.496843],[17.392397,78.496777],[17.392463,78.496715],[17.392544,78.496679],[17.392632,78.496672],[17.392717,78.496695],[17.392791,78.496746],[17.392845,78.49682],[17.393202,78.496361],[17.393468,78.496008],[17.393706,78.495671],[17.39425,78.494976],[17.394342,78.494847],[17.394496,78.494632],[17.394597,78.49449],[17.395016,78.493906],[17.395092,78.493576],[17.394404,78.493557],[17.393699,78.493542],[17.393499,78.493537],[17.393192,78.49353],[17.39301,78.493086],[17.392949,78.493012],[17.392609,78.492581],[17.392432,78.492184],[17.392203,78.491785],[17.392075,78.491571],[17.392029,78.4915],[17.391978,78.491423],[17.391952,78.491327],[17.391816,78.490833],[17.39181,78.490712],[17.391796,78.490424],[17.391798,78.490136],[17.391695,78.489906],[17.391349,78.489214],[17.391282,78.489197],[17.391106,78.489155],[17.390838,78.489069],[17.390829,78.489086],[17.390817,78.489099],[17.390801,78.489109],[17.390782,78.489114],[17.390762,78.489113],[17.390743,78.489105],[17.390727,78.489093],[17.390716,78.489076],[17.390709,78.489054],[17.390709,78.489032],[17.390716,78.48901],[17.390213,78.488777],[17.390119,78.488733],[17.389989,78.488668],[17.389566,78.48836],[17.389493,78.488305],[17.389347,78.488198],[17.38926,78.488128],[17.38893,78.487894],[17.388597,78.487652],[17.388552,78.487615],[17.388211,78.487298],[17.387911,78.487019],[17.387196,78.486351],[17.387026,78.4862],[17.386722,78.486368],[17.386183,78.486576],[17.385952,78.48668],[17.385928,78.48669],[17.385752,78.486794],[17.385516,78.486982],[17.385431,78.486361],[17.385469,78.48634],[17.385471,78.486194],[17.386153,78.486105],[17.386045,78.485513],[17.385906,78.485564],[17.385756,78.485616],[17.38565,78.485651],[17.385296,78.485718],[17.385236,78.485758],[17.385194,78.485825],[17.385195,78.485936],[17.384939,78.485962]]
      const RC = [0]
      const MPDLAT = 111320
      const segM = (a, b) => Math.hypot((b[0] - a[0]) * MPDLAT, (b[1] - a[1]) * MPDLAT * Math.cos(a[0] * Math.PI / 180))
      for (let k = 0; k < ROUTE.length; k++) RC.push(RC[k] + segM(ROUTE[k], ROUTE[(k + 1) % ROUTE.length]))
      const ROAD_M = RC[ROUTE.length]               // loop length; the vehicles go round and round
      const bearing = (a, b) => (Math.atan2((b[1] - a[1]) * Math.cos(a[0] * Math.PI / 180), b[0] - a[0]) * 180 / Math.PI + 360) % 360
      // position and heading at s metres along the loop. Heading = direction of the road over +-18 m, so a vehicle
      // turns through a junction over about 36 m instead of snapping at the corner point.
      const routeAt = (s) => {
        const at = (x) => {
          x = ((x % ROAD_M) + ROAD_M) % ROAD_M
          let lo = 0; let hi = ROUTE.length - 1
          while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (RC[mid] <= x) lo = mid; else hi = mid - 1 }
          const a = ROUTE[lo]; const b = ROUTE[(lo + 1) % ROUTE.length]; const u = (x - RC[lo]) / (RC[lo + 1] - RC[lo] || 1)
          return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]
        }
        const p = at(s)
        return { lat: p[0], lon: p[1], heading: Math.round(bearing(at(s - 18), at(s + 18))) % 360 }
      }
      // Speed keyframes [time s, km/h] for Vehicle 1 (gateway, behind) and Vehicle 2 (ahead). Every curve ends
      // where it starts, so the 40 s cycle repeats without a jump. The gap is the exact integral of the speed
      // difference, so positions, speeds, accelerations, TTC and the warnings derived from them always agree.
      // gap: metres at t = 0; crash: [from, to) s of Vehicle 2's SOS; hazard: s when Vehicle 1 hits a pothole.
      const SC = {
        normal: { gap: 62, s1: [[0, 46], [20, 52], [40, 46]], s2: [[0, 46], [8, 50], [20, 47.82], [30, 52], [40, 46]] },
        closing: { gap: 70, s1: [[0, 58], [16.8, 58], [18.6, 30], [26, 30], [34, 58], [40, 58]], s2: [[0, 58], [5, 58], [9, 36], [27, 36], [30, 70.25], [38, 70.25], [40, 58]] },
        brake: { gap: 58, s1: [[0, 50], [40, 50]], s2: [[0, 50], [8, 50], [9.7, 20], [10.7, 20], [16, 50], [19, 58.82], [31, 58.82], [36, 50], [40, 50]] },
        hazard: { gap: 60, hazard: 13, s1: [[0, 44], [13, 44], [15, 28], [18, 28], [22, 44], [40, 44]], s2: [[0, 44], [24, 44], [27, 35.27], [35, 35.27], [38, 44], [40, 44]] },
        crash: { gap: 40, crash: [12.25, 30], s1: [[0, 50], [12.9, 50], [15.8, 0], [31, 0], [39, 50], [40, 50]], s2: [[0, 50], [12, 50], [12.5, 0], [30, 0], [37, 56], [40, 50]] }
      }
      // Monotone cubic through the keyframes (Fritsch-Butland tangents, periodic ends: no overshoot, no
      // speed or acceleration jumps). Returns value v, derivative d (per s) and the exact integral i from 0.
      const curve = (pts) => {
        const n = pts.length - 1
        const t = pts.map((p) => p[0]); const y = pts.map((p) => p[1])
        const h = []; const d = []
        for (let k = 0; k < n; k++) { h[k] = t[k + 1] - t[k]; d[k] = (y[k + 1] - y[k]) / h[k] }
        const fb = (h0, h1, d0, d1) => (d0 * d1 <= 0 ? 0 : 3 * (h0 + h1) / ((2 * h1 + h0) / d0 + (h1 + 2 * h0) / d1))
        const m = []
        for (let k = 1; k < n; k++) m[k] = fb(h[k - 1], h[k], d[k - 1], d[k])
        m[0] = m[n] = fb(h[n - 1], h[0], d[n - 1], d[0])
        const cum = [0]
        for (let k = 0; k < n; k++) cum[k + 1] = cum[k] + h[k] * (y[k] + y[k + 1]) / 2 + h[k] * h[k] * (m[k] - m[k + 1]) / 12
        return (x) => {
          x = Math.max(t[0], Math.min(t[n], x))
          let k = 0
          while (k < n - 1 && x > t[k + 1]) k++
          const hh = h[k]; const u = (x - t[k]) / hh; const u2 = u * u; const u3 = u2 * u; const u4 = u3 * u
          const y0 = y[k]; const y1 = y[k + 1]; const m0 = m[k] * hh; const m1 = m[k + 1] * hh
          return {
            v: (2 * u3 - 3 * u2 + 1) * y0 + (u3 - 2 * u2 + u) * m0 + (3 * u2 - 2 * u3) * y1 + (u3 - u2) * m1,
            d: ((6 * u2 - 6 * u) * y0 + (3 * u2 - 4 * u + 1) * m0 + (6 * u - 6 * u2) * y1 + (3 * u2 - 2 * u) * m1) / hh,
            i: cum[k] + hh * ((u4 / 2 - u3 + u) * y0 + (u4 / 4 - 2 * u3 / 3 + u2 / 2) * m0 + (u3 - u4 / 2) * y1 + (u4 / 4 - u3 / 3) * m1)
          }
        }
      }
      // Extra OBU vehicles, so the simulation shows a small convoy: Vehicle 4 (behind Vehicle 1) -> Vehicle 1 (gateway)
      // -> Vehicle 2 -> Vehicle 3. The gateway's register map has GW_NUM_SLOTS slots (own vehicle + neighbours), so the
      // simulation never shows more vehicles than a real gateway can report.
      const NV = Math.max(2, Math.min(4, C.GW_NUM_SLOTS))
      const V3_MIN_GAP_M = 40; const V3_WOBBLE = 3          // m, km/h
      const V4_GAP_M = 38; const V4_TAU_S = 4; const V4_WOBBLE = 3; const V4_WOBBLE_S = 13
      const v3speed = (sc, c) => sc.m2 + V3_WOBBLE * Math.sin(2 * Math.PI * c / T)
      const v3int = (sc, c) => sc.m2 * c + V3_WOBBLE * T / (2 * Math.PI) * (1 - Math.cos(2 * Math.PI * c / T))
      for (const k of Object.keys(SC)) {
        const sc = SC[k]
        sc.c1 = curve(sc.s1); sc.c2 = curve(sc.s2)
        // keyframes are tuned so the gap returns to its start value after a cycle; any rest (a few cm) is spread evenly
        sc.drift = (sc.c2(T).i - sc.c1(T).i) / 3.6 / T
        // Vehicle 3 (ahead of Vehicle 2) cruises at Vehicle 2's mean speed with a gentle wobble and does not react to
        // the vehicles behind it. Its start gap is chosen so it never comes closer than V3_MIN_GAP_M to Vehicle 2,
        // and the gap repeats every cycle.
        sc.m2 = (sc.c2(T).i - 3.6 * sc.drift * T) / T
        let lo = Infinity
        for (let c = 0; c <= T; c += 0.1) lo = Math.min(lo, (v3int(sc, c) - (sc.c2(c).i - 3.6 * sc.drift * c)) / 3.6)
        sc.d3 = V3_MIN_GAP_M - lo
      }
      const DIRS = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west']
      const r1 = (x) => Math.round(x * 10) / 10
      const rnd = (n) => (Math.random() - 0.5) * 2 * n
      const bsmHz = 1000 / C.BSM_PERIOD_MS
      const TITLE = { 'Crash / SOS': 'Crash detected · SOS sent', 'Collision risk': 'Forward collision warning (critical)', 'Hard braking': 'Emergency braking alert', 'Road hazard': 'Road hazard reported' }
      const E = { subs: [], timer: null, last: 0, name: 'closing', t: 0, x1: 0, tx: 1200, rx: 1180, acks: 0, up: 3600, H: null, hist: null, hLast: 0, alarms: [], events: [], hz: [], hzN: 0, hzOn: false, fcw: null, hb: null, st: null, snap: null }
      const reset = () => {
        E.t = 0; E.x1 = 0; E.g4 = V4_GAP_M; E.s4 = null; E.alarms = []; E.events = []; E.hz = []; E.hzN = 0; E.hzOn = false; E.hLast = 0; E.snap = null
        E.fcw = { level: 0, pend: null, since: 0 }
        E.fcwN = { 2: { level: 0, pend: null, since: 0 }, 4: { level: 0, pend: null, since: 0 } }
        E.hb = {}; const hv = {}
        for (let id = 1; id <= NV; id++) { E.hb[id] = { on: false, since: 0, fired: null }; hv[id] = { spd: [], acc: [] } }
        E.H = { t: [], txr: [], rxr: [], pdr: [], rssi: [], snr: [], dist: [], v: hv }
        E.hist = null
      }
      // firmware safety.cpp fcw_hyst_update: a higher level applies at once, a lower one only after WARN_HOLD_MS
      const hyst = (hs, raw, t) => {
        if (raw >= hs.level) { hs.level = raw; hs.pend = null; return raw }
        if (hs.pend === null) { hs.pend = raw; hs.since = t } else if (raw > hs.pend) hs.pend = raw
        if ((t - hs.since) * 1000 >= C.WARN_HOLD_MS) { hs.level = hs.pend; hs.pend = null }
        return hs.level
      }
      // firmware brake_update + brake_flag_active: decel below HARD_BRAKE_MS2 for HARD_BRAKE_TIME_MS fires, flag held FLAG_HOLD_MS
      const brakeDet = (bd, acc, ms, t) => {
        if (!(acc < C.HARD_BRAKE_MS2 && ms > C.HARD_BRAKE_MIN_SPEED_MS)) bd.on = false
        else if (!bd.on) { bd.on = true; bd.since = t }
        else if ((t - bd.since) * 1000 >= C.HARD_BRAKE_TIME_MS && !(bd.fired !== null && (t - bd.fired) * 1000 < C.HARD_BRAKE_LOCKOUT_MS)) bd.fired = t
        return bd.fired !== null && (t - bd.fired) * 1000 < C.FLAG_HOLD_MS
      }
      const step = (dt) => {
        const sc = SC[E.name]
        E.t += dt; E.up += dt
        const t = E.t; const c = t % T
        const p1 = sc.c1(c); const p2 = sc.c2(c)
        const gap = sc.gap + (p2.i - p1.i) / 3.6 - sc.drift * c
        const s1 = Math.max(0, p1.v); const s2 = Math.max(0, p2.v - 3.6 * sc.drift)
        const acc1 = p1.d / 3.6; const acc2 = p2.d / 3.6
        // forward collision warning on Vehicle 1 (behind), as safety.cpp fcw_evaluate; Vehicles 2 and 4 use the same rules below
        const fcwOn = s1 / 3.6 >= C.MIN_SPEED_FCW
        const vc = (s1 - s2) / 3.6
        const ttc = fcwOn && vc > 0.1 ? r1(gap / vc) : null      // the reported (rounded) TTC decides, so screen values agree
        const headway = fcwOn ? gap / (s1 / 3.6) : Infinity
        const raw = !fcwOn ? 0 : (ttc !== null && ttc <= C.TTC_CRITICAL_S ? 2 : ((ttc !== null && ttc <= C.TTC_CAUTION_S) || headway < C.HEADWAY_MIN_S ? 1 : 0))
        const warn = hyst(E.fcw, raw, t)
        const crashing = !!sc.crash && c >= sc.crash[0] && c < sc.crash[1]
        const hb1 = brakeDet(E.hb[1], acc1, s1 / 3.6, t)
        const hb2 = brakeDet(E.hb[2], acc2, s2 / 3.6, t)
        const hazard = sc.hazard !== undefined && c >= sc.hazard && c < sc.hazard + C.FLAG_HOLD_MS / 1000
        // the same forward collision rules for every vehicle that has another one ahead of it
        const fcwRaw = (sb, sa, g) => {
          if (sb / 3.6 < C.MIN_SPEED_FCW) return { raw: 0, ttc: null }
          const v = (sb - sa) / 3.6; const tt = v > 0.1 ? r1(g / v) : null
          return { ttc: tt, raw: tt !== null && tt <= C.TTC_CRITICAL_S ? 2 : ((tt !== null && tt <= C.TTC_CAUTION_S) || g / (sb / 3.6) < C.HEADWAY_MIN_S ? 1 : 0) }
        }
        // Vehicle 3: free cruise ahead of Vehicle 2 (see v3speed)
        const s3 = Math.max(0, v3speed(sc, c))
        const acc3 = V3_WOBBLE * 2 * Math.PI / T * Math.cos(2 * Math.PI * c / T) / 3.6
        const g3 = sc.d3 + (v3int(sc, c) - (p2.i - 3.6 * sc.drift * c)) / 3.6
        const f2 = fcwRaw(s2, s3, g3)
        const warn2 = hyst(E.fcwN[2], f2.raw, t)
        // Vehicle 4: follows Vehicle 1, steering its speed to keep about V4_GAP_M (slows and stops when Vehicle 1 does)
        const s4 = NV >= 4 ? Math.max(0, s1 + 3.6 * (E.g4 - V4_GAP_M) / V4_TAU_S + V4_WOBBLE * Math.sin(2 * Math.PI * t / V4_WOBBLE_S)) : 0
        const acc4 = E.s4 === null ? 0 : (s4 - E.s4) / 3.6 / dt
        E.s4 = s4
        E.g4 += (s1 - s4) / 3.6 * dt
        const f4 = fcwRaw(s4, s1, E.g4)
        const warn4 = hyst(E.fcwN[4], f4.raw, t)
        const hb3 = NV >= 3 && brakeDet(E.hb[3], acc3, s3 / 3.6, t)
        const hb4 = NV >= 4 && brakeDet(E.hb[4], acc4, s4 / 3.6, t)
        E.x1 += s1 / 3.6 * dt
        if (E.x1 >= ROAD_M) E.x1 -= ROAD_M
        // hazard report = rising edge of the flag; reports within 10 m merge (as the Map feed function)
        if (hazard && !E.hzOn) {
          const here = routeAt(E.x1)
          let hz = E.hz.find((x) => segM([x.lat, x.lon], [here.lat, here.lon]) <= 10)
          if (!hz) { E.hzN += 1; hz = { name: 'HAZ-' + E.hzN, lat: here.lat, lon: here.lon, count: 0 }; E.hz.push(hz); if (E.hz.length > 8) E.hz.shift() }
          hz.count += 1
        }
        E.hzOn = hazard
        const pdr = Math.max(0, Math.min(100, 99 - (gap > 55 ? (gap - 55) * 0.12 : 0) + rnd(0.8) - (crashing ? 25 : 0)))
        const rssi = Math.round(-44 - 21 * Math.log10(Math.max(2, gap)) + rnd(1.5))
        const snr = r1(11 - Math.log10(Math.max(2, gap)) * 3 + rnd(0.6))
        E.tx += bsmHz * dt; E.rx += bsmHz * dt * pdr / 100; E.acks += 0.05 * dt
        E.st = { gap, s1, s2, acc1, acc2, ttc, warn, crashing, hb1, hb2, hazard, pdr, rssi, snr, s3, acc3, g3, warn2, hb3, s4, acc4, g4: E.g4, warn4, hb4, sp: { 1: s1, 2: s2, 3: s3, 4: s4 }, ac: { 1: acc1, 2: acc2, 3: acc3, 4: acc4 } }
      }
      const build = (now) => {
        const st = E.st
        // radio figures of a neighbour at d metres (same model as Vehicle 2's)
        const radio = (d) => ({
          pdr: Math.max(0, Math.min(100, 99 - (d > 55 ? (d - 55) * 0.12 : 0) + rnd(0.8))),
          rssi: Math.round(-44 - 21 * Math.log10(Math.max(2, d)) + rnd(1.5)), snr: r1(11 - Math.log10(Math.max(2, d)) * 3 + rnd(0.6))
        })
        const mk = (id, slot, x, spd, acc, f, nbr) => {
          const ev = []
          if (f.crash) ev.push({ text: 'CRASH · SOS', sev: 'danger' })
          if (f.warn === 2) ev.push({ text: 'COLLISION RISK: CRITICAL', sev: 'danger' })
          if (f.warn === 1) ev.push({ text: 'COLLISION RISK: CAUTION', sev: 'warn' })
          if (f.hardBrake) ev.push({ text: 'HARD BRAKING', sev: 'warn' })
          if (f.hazard) ev.push({ text: 'ROAD HAZARD', sev: 'warn' })
          const nb = slot !== 0
          const at = routeAt(x)
          return {
            id, slot, isGateway: !nb, online: true, lat: Math.round(at.lat * 1e6) / 1e6, lon: Math.round(at.lon * 1e6) / 1e6, speed: r1(spd), heading: at.heading, dir: DIRS[Math.round(at.heading / 45) % 8],
            accel: r1(acc + rnd(0.08)), roll: r1(rnd(1.5)), pitch: r1(rnd(1)), gpsValid: true, sats: 9 + (id % 3), hdop: r1(0.9 + id * 0.1),
            battery: [84, 76, 68, 91][(id - 1) % 4], lowBattery: false, rssi: nb ? nbr.rssi : null, snr: nb ? nbr.snr : null, pdr: nb ? r1(nbr.pdr) : null,
            ageMs: nb ? Math.round(Math.random() * (C.BSM_PERIOD_MS + C.BSM_JITTER_MS)) : 0,
            distance: nb ? r1(nbr.d) : null, ttc: nb ? nbr.ttc : null, warn: f.warn, hardBrake: !!f.hardBrake,
            crash: !!f.crash, rollover: false, hazard: !!f.hazard, events: ev
          }
        }
        const v1 = mk(1, 0, E.x1, st.s1, st.acc1, { warn: st.warn, hardBrake: st.hb1, hazard: st.hazard })
        const v2 = mk(2, 1, E.x1 + st.gap, st.s2, st.acc2, { warn: st.warn2, hardBrake: st.hb2, crash: st.crashing }, { d: st.gap, ttc: st.ttc, pdr: st.pdr, rssi: st.rssi, snr: st.snr })
        const vehicles = [v1, v2]
        // the gateway reports distance for every neighbour; TTC only for the vehicle it follows (Vehicle 2)
        if (NV >= 3) vehicles.push(mk(3, 2, E.x1 + st.gap + st.g3, st.s3, st.acc3, { warn: 0, hardBrake: st.hb3 }, Object.assign(radio(st.gap + st.g3), { d: st.gap + st.g3, ttc: null })))
        if (NV >= 4) vehicles.push(mk(4, 3, E.x1 - st.g4, st.s4, st.acc4, { warn: st.warn4, hardBrake: st.hb4 }, Object.assign(radio(st.g4), { d: st.g4, ttc: null })))
        const rtt = Math.round(22 + Math.random() * 10)
        const link = { a: 1, b: 2, distance: v2.distance, ttc: v2.ttc, warn: Math.max(v1.warn, v2.warn), rssi: v2.rssi, snr: v2.snr, pdr: v2.pdr, ageMs: v2.ageMs, latency: rtt / 2 }
        // same rules as the View model function
        const linkQuality = link.ageMs > 2000 ? { cls: 'crit', text: 'Lost' } : (link.pdr >= 90 && link.ageMs < 1000 ? { cls: 'ok', text: 'Healthy' } : (link.pdr >= 70 ? { cls: 'warn', text: 'Degraded' } : { cls: 'crit', text: 'Poor' }))
        // alarms and events: rising edge -> alarm + event, falling edge -> "cleared" event (as the Alarm logic
        // function). Simulated alarms cannot be acknowledged, so a cleared one leaves the list at once.
        for (const v of vehicles) {
          const conds = [['Crash / SOS', 'CRITICAL', v.crash], ['Collision risk', 'HIGH', v.warn === 2], ['Hard braking', 'MEDIUM', v.hardBrake], ['Road hazard', 'MEDIUM', v.hazard]]
          for (const [type, sev, on] of conds) {
            const key = v.id + ':' + type
            const idx = E.alarms.findIndex((a) => a.key === key)
            const who = 'Vehicle ' + v.id
            if (on && idx < 0) {
              E.alarms.unshift({ ts: now, key, type, vid: v.id, who, title: TITLE[type], sev, cleared: false, acked: false, critical: sev === 'CRITICAL', lat: v.lat, lon: v.lon })
              E.events.unshift({ ts: now, sev, type, vid: v.id, who, title: TITLE[type], cleared: false })
            } else if (!on && idx >= 0) {
              E.alarms.splice(idx, 1)
              E.events.unshift({ ts: now, sev, type, vid: v.id, who, title: TITLE[type], cleared: true })
            }
          }
        }
        E.events = E.events.slice(0, 50)
        const list = E.alarms.map((a) => Object.assign({}, a))
        const alarms = { list, active: list.length, critical: list.filter((a) => a.sev === 'CRITICAL').length, unacked: list.filter((a) => a.critical && !a.acked).length }
        // road safety status, same order of precedence and texts as the View model function
        const name = (v) => 'Vehicle ' + v.id
        const items = []
        const sos = vehicles.find((v) => v.crash)
        const crit = vehicles.find((v) => v.warn === 2)
        const caut = vehicles.find((v) => v.warn === 1)
        const brake = vehicles.find((v) => v.hardBrake)
        const haz = vehicles.find((v) => v.hazard)
        vehicles.filter((v) => v.crash).forEach((v) => items.push({ text: 'SOS · ' + name(v), cls: 'crit' }))
        if (crit) items.push({ text: 'Collision risk: critical', cls: 'crit' }); else if (caut) items.push({ text: 'Collision risk: caution', cls: 'warn' })
        vehicles.filter((v) => v.hardBrake).forEach((v) => items.push({ text: 'Hard braking · ' + name(v), cls: 'warn' }))
        vehicles.filter((v) => v.hazard).forEach((v) => items.push({ text: 'Hazard · ' + name(v), cls: 'warn' }))
        // who is ahead of whom in the convoy, with the gap and TTC of that pair
        const ahead = { 1: { id: 2, g: st.gap, ttc: st.ttc }, 2: { id: 3, g: st.g3, ttc: null }, 4: { id: 1, g: st.g4, ttc: null } }
        const closing = (v) => { const a = ahead[v.id] || ahead[1]; return 'Vehicle ' + v.id + ' is closing on Vehicle ' + a.id + ': ' + a.g.toFixed(1) + ' m apart' +
          (a.ttc !== null ? ', about ' + a.ttc.toFixed(1) + ' s to collision at current speeds' : '') + '. Simulated: estimated risk, not a collision.' }
        let safety
        if (sos) safety = { state: 'CRITICAL', title: 'SOS: crash detected on ' + name(sos), detail: 'Simulated crash. The vehicle broadcasts its GPS location every second.', items }
        else if (crit) safety = { state: 'CRITICAL', title: 'Collision risk: critical', detail: closing(crit), items }
        else if (caut) safety = { state: 'WARNING', title: 'Collision risk: caution', detail: closing(caut), items }
        else if (brake) safety = { state: 'WARNING', title: 'Emergency braking by ' + name(brake), detail: 'Hard braking detected; a brake alert was broadcast to the vehicles behind it.', items }
        else if (haz) safety = { state: 'WARNING', title: 'Road hazard reported by ' + name(haz), detail: 'A pothole or road hazard was detected and shared with nearby vehicles. It is marked on the map.', items }
        else safety = { state: 'SAFE', title: 'Normal', detail: 'No collision risk detected. Vehicles ' + link.distance.toFixed(1) + ' m apart.', items: [{ text: 'No braking events', cls: 'ok' }, { text: 'No hazards', cls: 'ok' }] }
        const S = (k, nm, icon, state, text) => ({ k, name: nm, icon, state, text, tip: '' })
        const system = [
          S('radio', 'V2V radio', 'mdi-radio-tower', 'ok', 'Active'), S('gps', 'GPS (gateway)', 'mdi-crosshairs-gps', 'ok', 'Fix'), S('imu', 'IMU (gateway)', 'mdi-axis-arrow', 'ok', 'OK'),
          S('gw', 'Gateway', 'mdi-router-wireless', 'ok', 'Vehicle 1'), S('modbus', 'Modbus', 'mdi-swap-horizontal', 'ok', 'Simulated'),
          S('db', 'Database', 'mdi-database-outline', 'unknown', 'Not recording'), S('sim', 'Browser simulation', 'mdi-flask-outline', 'warn', 'On')
        ]
        const gateway = { id: 1, fw: 'sim', uptime: Math.round(E.up), radioOk: true, gpsOk: true, imuOk: true, simMode: true, neighbors: vehicles.length - 1, rx: Math.round(E.rx) % 65536, tx: Math.round(E.tx) % 65536, crc: 0, rttMs: rtt, acks: Math.round(E.acks) }
        const source = { mode: 'BROWSER', port: 'browser', browser: true, kind: 'sim', label: 'Simulation', detail: 'Simulation running in this browser: no hardware, nothing is sent to the gateway or stored in the historian.' }
        return { ts: now, conn: { online: true, connecting: false, errorSince: null, lastOkTs: now }, source, gateway, vehicles, link, linkQuality, safety, alarms, events: E.events.map((e) => Object.assign({}, e)), hazards: E.hz.map((x) => Object.assign({}, x)), system }
      }
      // one history sample (2 s), capped at 300 samples = 10 min like the View model function
      const sample = (now) => {
        const H = E.H; const st = E.st
        H.t.push(now); H.txr.push(bsmHz); H.rxr.push(r1(Math.max(0, bsmHz * st.pdr / 100 + rnd(0.2)))); H.pdr.push(r1(st.pdr)); H.rssi.push(st.rssi); H.snr.push(st.snr); H.dist.push(r1(st.gap))
        for (const id of Object.keys(H.v)) { H.v[id].spd.push(r1(st.sp[id])); H.v[id].acc.push(r1(st.ac[id])) }
        const cut = H.t.length - 300
        if (cut > 0) {
          for (const k of ['t', 'txr', 'rxr', 'pdr', 'rssi', 'snr', 'dist']) H[k].splice(0, cut)
          for (const id of Object.keys(H.v)) { H.v[id].spd.splice(0, cut); H.v[id].acc.splice(0, cut) }
        }
        E.hist = { t: H.t.slice(), txr: H.txr.slice(), rxr: H.rxr.slice(), pdr: H.pdr.slice(), rssi: H.rssi.slice(), snr: H.snr.slice(), dist: H.dist.slice(), v: Object.fromEntries(Object.keys(H.v).map((id) => [id, { spd: H.v[id].spd.slice(), acc: H.v[id].acc.slice() }])) }
      }
      const tick = () => {
        // a hidden tab gets throttled timers: the step is capped at 1 s, so simulated time slows instead of jumping
        const nowP = performance.now(); const dt = Math.min(1, Math.max(0.05, (nowP - E.last) / 1000)); E.last = nowP
        const now = Date.now()
        step(dt)
        if (now - E.hLast >= 2000) { E.hLast = now; sample(now) }
        E.snap = { model: build(now), hist: E.hist }
        for (const f of E.subs.slice()) f(E.snap)
      }
      E.scenario = (name) => {
        if (!SC[name]) name = 'closing'
        if (name === E.name && E.H) return
        E.name = name; reset()
        // pre-fill 2 minutes (3 cycles) of history so the charts are not empty
        const base = Date.now() - 120000
        for (let k = 0; k < 480; k++) { step(0.25); if (k % 8 === 0) sample(base + k * 250) }
        E.hLast = Date.now()
        E.last = performance.now()
        if (E.subs.length) tick()
      }
      E.subscribe = (f) => {
        // first subscriber after a pause (simulation turned off and on again): start the scenario afresh
        if (!E.subs.length && E.snap && Date.now() - E.snap.model.ts >= 5000) E.H = null
        if (!E.H) E.scenario(E.name)
        E.subs.push(f)
        if (!E.timer) { E.last = performance.now(); E.timer = setInterval(tick, 250) }
        if (E.snap) f(E.snap); else tick()
        return () => {
          E.subs = E.subs.filter((x) => x !== f)
          if (!E.subs.length && E.timer) { clearInterval(E.timer); E.timer = null }
        }
      }
      window.$v2vSim = E
      return E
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
        // hand-driven pan or zoom ends follow mode, so the map does not fight the user
        const user = () => this.mapUserMoved()
        map.on('dragstart', user); map.on('dblclick', user)
        el.addEventListener('wheel', user, { passive: true })
        el.addEventListener('touchstart', (e) => { if (e.touches.length > 1) user() }, { passive: true })
        const zc = el.querySelector('.leaflet-control-zoom')
        if (zc) zc.addEventListener('click', user)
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
    // Free margins of the map (px): a base margin that scales with the map size, room for the car labels (drawn to
    // the right of each car) and for every overlay panel inside the map box (legend, buttons), so a fitted view never
    // puts a vehicle under a panel. Each overlay is avoided along the side where it costs the least space.
    mapPads (extra = 1) {
      const lf = this.$_lf
      const box = lf.map.getContainer()
      const w = box.clientWidth; const h = box.clientHeight
      const base = Math.round(Math.max(28, Math.min(72, Math.min(w, h) * 0.1)) * extra)
      const p = { l: base, t: base, r: base + Math.round(Math.min(150, w * 0.22)), b: base }
      const host = box.parentElement
      const B = box.getBoundingClientRect()
      for (const el of host ? host.querySelectorAll('.vx-map-over, .vx-map-btn, .leaflet-control-zoom') : []) {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height) continue
        const o = { l: r.left - B.left, t: r.top - B.top, r: r.right - B.left, b: r.bottom - B.top }
        const left = (o.l + o.r) / 2 < w / 2; const top = (o.t + o.b) / 2 < h / 2
        const gx = left ? o.r + 12 : w - o.l + 12; const gy = top ? o.b + 12 : h - o.t + 12
        if (gx / w <= gy / h) { if (left) p.l = Math.max(p.l, gx); else p.r = Math.max(p.r, gx) } else if (top) p.t = Math.max(p.t, gy); else p.b = Math.max(p.b, gy)
      }
      // never pad away more than 60 % of the map in either direction
      const sx = Math.min(1, w * 0.6 / (p.l + p.r)); const sy = Math.min(1, h * 0.6 / (p.t + p.b))
      return { l: p.l * sx, t: p.t * sy, r: p.r * sx, b: p.b * sy }
    },
    // centre and zoom that show all placed vehicles inside the free part of the map (see mapPads)
    // zoomAt: use this zoom instead of the fitted one (the centre still keeps the vehicles in the free area)
    mapView (extra = 1, zoomAt = null) {
      const lf = this.$_lf
      if (!lf) return null
      const L = lf.L; const map = lf.map
      const pts = this.vs.filter((v) => v.gpsValid && !(v.lat === 0 && v.lon === 0)).map((v) => [v.lat, v.lon])
      if (!pts.length) return null
      const MAP_MAX_ZOOM = 19   // highest native zoom of the satellite and street tiles
      const p = this.mapPads(extra)
      const bounds = L.latLngBounds(pts)
      const zoom = zoomAt !== null ? zoomAt : (pts.length === 1 ? MAP_MAX_ZOOM : Math.min(MAP_MAX_ZOOM, map.getBoundsZoom(bounds, false, L.point(p.l + p.r, p.t + p.b))))
      const sw = map.project(bounds.getSouthWest(), zoom); const ne = map.project(bounds.getNorthEast(), zoom)
      const center = map.unproject(sw.add(ne).divideBy(2).add(L.point((p.r - p.l) / 2, (p.b - p.t) / 2)), zoom)
      return { center, zoom }
    },
    mapFit () {
      const lf = this.$_lf
      const t = this.mapView()
      if (lf && t) lf.map.setView(t.center, t.zoom, { animate: false })
    },
    // Follow mode (Live Map, Overview): keep every vehicle in view as they drive. The zoom only changes when the
    // vehicles no longer fit (zoom out) or fit comfortably one level closer (zoom in), so it does not pump.
    mapFollowStep () {
      const lf = this.$_lf
      if (!lf) return
      const map = lf.map
      const fit = this.mapView(1)
      if (!fit) return
      const z0 = map.getZoom()
      // how many times the vehicle group would fit into the free area at the current zoom
      const pts = this.vs.filter((v) => v.gpsValid && !(v.lat === 0 && v.lon === 0)).map((v) => map.project([v.lat, v.lon], z0))
      const p = this.mapPads(1); const S = map.getSize()
      const room = Math.min((S.x - p.l - p.r) / Math.max(1, Math.max(...pts.map((q) => q.x)) - Math.min(...pts.map((q) => q.x))),
        (S.y - p.t - p.b) / Math.max(1, Math.max(...pts.map((q) => q.y)) - Math.min(...pts.map((q) => q.y))))
      let z = z0
      // zoom out at once when they no longer fit; zoom in only with 15 % to spare one level closer
      if (fit.zoom < z0) z = fit.zoom; else if (fit.zoom > z0 && room >= 2 / 0.85) z = z0 + 1
      const t = z === fit.zoom ? fit : this.mapView(1, z)
      const moved = map.latLngToContainerPoint(t.center).distanceTo(map.latLngToContainerPoint(map.getCenter()))
      if (z === z0 && moved < 2) return
      const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
      map.setView(t.center, z, { animate: !reduce, duration: 0.25, easeLinearity: 1 })
    },
    // the user moved or zoomed the map by hand: stop following (pages with a follow switch)
    mapUserMoved () { if (this.$data && 'follow' in this.$data && this.follow) this.follow = false },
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
    carRefresh (mk, v, selected, showLabel, short) {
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
      } else if (short) text = esc(v.mine ? 'My vehicle' : 'V' + v.id) + '<small>' + Math.round(v.speed) + ' km/h</small>'   // small map: short label
      else text = esc(v.mine ? 'My vehicle · ' + v.plate : this.vName(v)) + '<small>' + Math.round(v.speed) + ' km/h · ' + v.dir + '</small>'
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
      // short labels (V1, V2 ...) on small maps and in the tilted twin with a convoy, where long names overlap
      const short = map.getSize().x < 520 || (placed.length > 2 && !!map.getContainer().closest('.twx-tilt'))
      for (const v of placed) this.carRefresh(lf.cars[v.id], v, sel === v.id, !grouped, short)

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
      const hzSeen = {}
      for (const hzd of hz) {
        hzSeen[hzd.name] = true
        const tip = 'Road hazard ' + hzd.name + ' · ' + hzd.count + ' report' + (hzd.count > 1 ? 's' : '')
        const hm = lf.haz[hzd.name]
        if (!hm) {
          lf.haz[hzd.name] = L.marker([hzd.lat, hzd.lon], { icon: L.divIcon({ className: 'vx-haz-icon', html: '<div class="vx-haz"><span>!</span></div>', iconSize: [28, 28], iconAnchor: [14, 14] }) })
            .bindTooltip(tip).addTo(map)
        } else {
          // the same name can come back at another place (simulation restarted, live <-> simulation switch)
          const ll = hm.getLatLng()
          if (ll.lat !== hzd.lat || ll.lng !== hzd.lon) hm.setLatLng([hzd.lat, hzd.lon])
          if (hm.getTooltip().getContent() !== tip) hm.setTooltipContent(tip)
        }
      }
      for (const name of Object.keys(lf.haz)) if (!hzSeen[name]) { map.removeLayer(lf.haz[name]); delete lf.haz[name] }
      const sosNow = {}
      for (const v of this.vs) if ((v.crash || v.rollover) && v.gpsValid) sosNow[v.id] = v
      for (const id of Object.keys(sosNow)) {
        if (!lf.sos[id]) lf.sos[id] = L.marker([sosNow[id].lat, sosNow[id].lon], { icon: L.divIcon({ className: '', html: '<div class="vx-sos">SOS</div>', iconSize: [34, 34], iconAnchor: [17, 40] }), zIndexOffset: 900 }).bindTooltip('SOS from ' + this.vName(sosNow[id])).addTo(lf.map)
      }
      for (const id of Object.keys(lf.sos)) if (!sosNow[id]) { lf.map.removeLayer(lf.sos[id]); delete lf.sos[id] }
      if (!lf.fitted && Object.keys(seen).length) { lf.fitted = true; this.mapFit() }
      // the tilted twin layer lays out its own labels (twin.vue twinLabels)
      if (!map.getContainer().closest('.twx-tilt')) this.mapLabels(placed, grouped)
    },
    // Pick a label spot. Candidates come in order of preference; overlapAt(i) = how much spot i covers other things.
    // The first free spot wins, but a label only moves to a better spot after that spot has stayed free for
    // LABEL_SETTLE updates (no flicker while vehicles move); when its spot gets covered it moves at once.
    labelSpot (el, n, overlapAt) {
      const LABEL_SETTLE = 12
      const ov = []; let first = -1; let best = 0
      for (let i = 0; i < n; i++) { ov[i] = overlapAt(i); if (!ov[i] && first < 0) first = i; if (ov[i] < ov[best]) best = i }
      const want = first >= 0 ? first : best
      const cur = el.$ci
      if (cur !== undefined && cur < n && want !== cur && !ov[cur] && (el.$cn = (el.$cn || 0) + 1) < LABEL_SETTLE) return cur
      el.$cn = 0; el.$ci = want
      return want
    },
    // Label layout on the flat maps: a car label sits right of its car; when that spot covers another label, a car or
    // the distance badge, it moves left of the car, or above / below. The distance badge moves the same way.
    mapLabels (placed, grouped) {
      const lf = this.$_lf
      const map = lf.map
      const items = []
      const busy = []
      const GAP = 4
      const over = (a) => busy.reduce((s, b) => s + Math.max(0, Math.min(a.r, b.r) - Math.max(a.l, b.l) + GAP) * Math.max(0, Math.min(a.b, b.b) - Math.max(a.t, b.t) + GAP), 0)
      for (const v of placed) { const q = map.latLngToContainerPoint([v.lat, v.lon]); busy.push({ l: q.x - 20, r: q.x + 20, t: q.y - 20, b: q.y + 20 }); items.push({ v, q }) }
      // the map edges, the panels over the map (legend, buttons, zoom) and the SOS / hazard markers are taken too
      const S = map.getSize(); const C0 = map.getContainer().getBoundingClientRect()
      busy.push({ l: -1e4, t: -1e4, r: S.x + 1e4, b: 0 }, { l: -1e4, t: S.y, r: S.x + 1e4, b: S.y + 1e4 }, { l: -1e4, t: 0, r: 0, b: S.y }, { l: S.x, t: 0, r: S.x + 1e4, b: S.y })
      const host = map.getContainer().parentElement
      const others = [...(host ? host.querySelectorAll('.vx-map-over, .vx-map-btn, .leaflet-control-zoom') : []), ...map.getContainer().querySelectorAll('.vx-sos, .vx-haz')]
      for (const el of others) { const r = el.getBoundingClientRect(); if (r.width) busy.push({ l: r.left - C0.left, t: r.top - C0.top, r: r.right - C0.left, b: r.bottom - C0.top }) }
      const pick = (el, cands, base) => {
        const at = (c) => ({ l: base.l + c[0], r: base.r + c[0], t: base.t + c[1], b: base.b + c[1] })
        const c = cands[this.labelSpot(el, cands.length, (i) => over(at(cands[i])))]
        busy.push(at(c))
        const tr = c[0] || c[1] ? Math.round(c[0]) + 'px ' + Math.round(c[1]) + 'px' : ''
        if (el.style.translate !== tr) el.style.translate = tr
      }
      if (!grouped) {
        for (const it of items.sort((a, b) => b.q.y - a.q.y)) {
          const mk = lf.cars[it.v.id]; const el = mk && mk.getElement() && mk.getElement().querySelector('.vx-car-lbl')
          if (!el || el.style.display === 'none') continue
          const w = el.offsetWidth; const h = el.offsetHeight
          // default spot (CSS): left 50 px, top 4 px from the 46 px marker box, whose centre is the car
          const base = { l: it.q.x + 27, r: it.q.x + 27 + w, t: it.q.y - 19, b: it.q.y - 19 + h }
          pick(el, [[0, 0], [-(w + 54), 0], [0, -(h + 10)], [0, h + 10], [-(w + 54), -(h + 10)], [-(w + 54), h + 10], [-(w / 2 + 27), -(h + 26)], [-(w / 2 + 27), h + 26]], base)
        }
      }
      const db = lf.dist && lf.dist.getElement() && lf.dist.getElement().querySelector('.vx-dist')
      if (db) {
        db.style.translate = ''
        const r0 = db.getBoundingClientRect(); const C = map.getContainer().getBoundingClientRect()
        const base = { l: r0.left - C.left, r: r0.right - C.left, t: r0.top - C.top, b: r0.bottom - C.top }
        const w = r0.width; const h = r0.height
        pick(db, [[0, 0], [0, 2 * h + 12], [-(w / 2 + 30), h], [w / 2 + 30, h], [0, -(h + 8)]], base)
      }
    }
  }
}
