<template>
  <div class="vx alx">
    <div class="vx-h1">{{ isOwner ? 'My Alerts' : 'Alerts' }}</div>
    <p class="vx-sub">Problems the vehicles report appear here by themselves. Each one says what happened and what to do. When the problem is over, it moves to "Ended".</p>

    <!-- one-line status in plain words -->
    <div v-if="!m" class="vx-skel" style="height:84px"></div>
    <div v-else class="alx-status" :class="'l-' + top.lvl" role="status" aria-live="polite">
      <v-icon :icon="top.icon" size="34" aria-hidden="true"></v-icon>
      <div style="min-width:0">
        <div class="alx-status-t">{{ top.title }}</div>
        <div class="alx-status-d">{{ top.text }}</div>
      </div>
    </div>

    <!-- what happens now -->
    <section class="vx-card alx-sec" aria-labelledby="alxNow">
      <div class="vx-card-h"><v-icon icon="mdi-bell-ring-outline" aria-hidden="true"></v-icon><span id="alxNow">Happening now</span>
        <div class="vx-right">
          <div class="vx-seg" role="group" aria-label="Show">
            <button v-for="f in filters" :key="f.k" :class="{ on: filter === f.k }" :aria-pressed="filter === f.k" @click="filter = f.k">{{ f.t }}<span v-if="f.n" class="alx-n vx-num">{{ f.n }}</span></button>
          </div>
          <button v-if="toCheck && !isOwner" class="vx-btn sm" :disabled="simOn" :title="simOn ? 'Not available in the simulation' : 'Acknowledge every alert'" @click="ackAll">
            <v-icon icon="mdi-check-all" size="16" aria-hidden="true"></v-icon>Mark all as handled</button>
        </div>
      </div>
      <div class="vx-card-b">
        <div v-if="!m" class="vx-skel" style="height:80px"></div>
        <div v-else-if="!shown.length" class="vx-empty"><v-icon icon="mdi-shield-check-outline" size="34" aria-hidden="true"></v-icon>{{ filter === 'all' ? 'Nothing is happening right now.' : 'No ' + filterName.toLowerCase() + ' right now.' }}</div>
        <ul v-else class="alx-list">
          <li v-for="a in shown" :key="a.ts + a.key" class="alx-item" :class="['l-' + lvl(a.sev).k, { ended: a.cleared }]">
            <span class="alx-ic" aria-hidden="true"><v-icon :icon="info(a).icon" size="26"></v-icon></span>
            <div class="alx-body">
              <div class="alx-top">
                <span class="alx-lvl"><v-icon :icon="lvl(a.sev).icon" size="15" aria-hidden="true"></v-icon>{{ lvl(a.sev).t }}</span>
                <span class="alx-who">{{ a.who }}</span>
                <span class="alx-state" :class="a.cleared ? 'is-ended' : 'is-live'">{{ a.cleared ? 'Ended' : 'Happening now' }}</span>
              </div>
              <h3 class="alx-t">{{ info(a).title }}</h3>
              <p class="alx-d">{{ say(info(a).what, a) }}</p>
              <p class="alx-do"><b>What to do:</b> {{ info(a).todo }}</p>
              <div class="alx-meta">
                <span><v-icon icon="mdi-clock-outline" size="15" aria-hidden="true"></v-icon><time :datetime="iso(a.ts)" :title="full(a.ts)">{{ since(a.ts) }}</time></span>
                <a v-if="hasPos(a)" :href="mapUrl(a)" target="_blank" rel="noopener noreferrer"><v-icon icon="mdi-map-marker-outline" size="15" aria-hidden="true"></v-icon>See where on the map</a>
                <span v-if="a.acked" class="alx-done"><v-icon icon="mdi-check-circle-outline" size="15" aria-hidden="true"></v-icon>Handled</span>
              </div>
            </div>
            <button v-if="!a.acked && !isOwner" class="vx-btn sm alx-ack" :disabled="simOn" :title="simOn ? 'Not available in the simulation' : 'Acknowledge this alert'" @click="ack(a)">
              <v-icon icon="mdi-check" size="15" aria-hidden="true"></v-icon>Mark as handled</button>
          </li>
        </ul>
      </div>
    </section>

    <!-- history in sentences -->
    <section class="vx-card alx-sec" aria-labelledby="alxLog">
      <div class="vx-card-h"><v-icon icon="mdi-history" aria-hidden="true"></v-icon><span id="alxLog">What happened earlier</span><div class="vx-right vx-faint">since the dashboard started</div></div>
      <div class="vx-card-b">
        <div v-if="!events.length" class="vx-empty"><v-icon icon="mdi-bell-check-outline" size="30" aria-hidden="true"></v-icon>Nothing has happened yet.</div>
        <ol v-else class="alx-log">
          <li v-for="(e, i) in events" :key="i" :class="['l-' + lvl(e.sev).k, { ended: e.cleared }]">
            <time class="alx-log-time vx-num" :datetime="iso(e.ts)" :title="full(e.ts)">{{ clock(e.ts) }}</time>
            <span class="alx-dot" aria-hidden="true"></span>
            <span class="alx-log-t"><b>{{ e.who }}:</b> {{ info(e).title.toLowerCase() }} {{ e.cleared ? '— ended' : '— started' }}</span>
          </li>
        </ol>
      </div>
    </section>

    <!-- help -->
    <details class="vx-card alx-help">
      <summary><v-icon icon="mdi-help-circle-outline" size="18" aria-hidden="true"></v-icon>What do the levels mean?</summary>
      <dl>
        <div v-for="l in levels" :key="l.k" :class="'l-' + l.k"><dt><v-icon :icon="l.icon" size="16" aria-hidden="true"></v-icon>{{ l.t }}</dt><dd>{{ l.help }}</dd></div>
      </dl>
      <p class="vx-faint" style="font-size:12.5px;margin:8px 0 0">The control room marks each alert as handled once someone has dealt with it. Emergencies stay on this page until then. Every alert is also saved for later in History &amp; Reports.</p>
    </details>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  data () {
    return {
      filter: 'all',
      // plain-language text for each alarm type (types from the Alarm logic in build_flows.js)
      INFO: {
      'Crash / SOS': { icon: 'mdi-car-emergency', title: 'Crash detected', what: '{who} felt a strong impact. An SOS with its location was sent to the family contacts.', todo: 'Call the driver now. If there is no answer, call 112.' },
      'Rollover': { icon: 'mdi-rotate-3d-variant', title: 'Vehicle rolled over', what: '{who} is lying on its side or roof. An SOS with its location was sent to the family contacts.', todo: 'Call the driver now. If there is no answer, call 112.' },
      'Collision risk': { icon: 'mdi-car-brake-alert', title: 'Too close to the vehicle ahead', what: '{who} could hit the vehicle in front if it brakes suddenly.', todo: 'The driver should slow down and leave more space.' },
      'Hard braking': { icon: 'mdi-speedometer-slow', title: 'Sudden hard braking', what: '{who} braked very hard. Vehicles behind it were warned.', todo: 'Usually nothing. If it keeps happening, check on the driver.' },
      'Road hazard': { icon: 'mdi-sign-caution', title: 'Pothole or bump on the road', what: '{who} hit a pothole or bump. Nearby vehicles were warned.', todo: 'Drive slowly at this spot.' },
      'V2V link lost': { icon: 'mdi-signal-off', title: 'Lost contact with the vehicle', what: 'No radio messages from {who} for more than 2 seconds. It may be out of range or switched off.', todo: 'Check that the vehicle unit is on and nearby.' },
      'GPS fix lost': { icon: 'mdi-crosshairs-off', title: 'Location not available', what: '{who} cannot find its GPS position.', todo: 'Normal indoors or under a roof. It comes back under open sky.' },
      'Low battery': { icon: 'mdi-battery-alert-variant-outline', title: 'Battery low', what: 'The safety unit in {who} is running out of battery.', todo: 'Charge the unit soon.' },
      'Gateway offline': { icon: 'mdi-lan-disconnect', title: 'Dashboard lost connection', what: 'The dashboard cannot reach the base unit (OBU #2), so no live data is coming in.', todo: 'Check the USB cable to OBU #2 and that the unit is switched on.' }
    },
      LEVELS: {
      CRITICAL: { k: 'crit', t: 'Emergency', icon: 'mdi-alarm-light', help: 'Someone may be hurt or the system has stopped. Act at once.' },
      HIGH: { k: 'high', t: 'Urgent', icon: 'mdi-alert', help: 'Danger right now, for example a vehicle driving too close.' },
      MEDIUM: { k: 'warn', t: 'Warning', icon: 'mdi-alert-outline', help: 'Something to watch, like hard braking or a pothole.' },
      LOW: { k: 'info', t: 'Notice', icon: 'mdi-information-outline', help: 'Good to know, like a low battery. No hurry.' }
    }
    }
  },
  computed: {
    levels () { return Object.values(this.LEVELS) },
    list () { return (this.m && this.m.alarms.list) || [] },
    events () { return (this.m && this.m.events) || [] },
    // CRITICAL alarms stay until acknowledged, even after they end: they still need attention
    live () { return this.list.filter((a) => !a.cleared || (a.critical && !a.acked)) },
    canAck () { return !this.isOwner && !this.simOn },
    filters () {
      const n = (s) => this.live.filter((a) => s.includes(a.sev)).length
      return [
        { k: 'all', t: 'All', n: 0 },
        { k: 'crit', t: 'Emergencies', n: n(['CRITICAL', 'HIGH']), sev: ['CRITICAL', 'HIGH'] },
        { k: 'warn', t: 'Warnings', n: n(['MEDIUM']), sev: ['MEDIUM'] },
        { k: 'info', t: 'Notices', n: n(['LOW']), sev: ['LOW'] }
      ]
    },
    filterName () { return this.filters.find((f) => f.k === this.filter).t },
    // newest first; active ones before ended ones
    shown () {
      const f = this.filters.find((x) => x.k === this.filter)
      const l = f.sev ? this.list.filter((a) => f.sev.includes(a.sev)) : this.list.slice()
      return l.sort((a, b) => (a.cleared - b.cleared) || (b.ts - a.ts))
    },
    toCheck () { return this.list.filter((a) => !a.acked).length },
    top () {
      const rank = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW']
      const live = this.live.slice().sort((a, b) => rank.indexOf(a.sev) - rank.indexOf(b.sev))
      if (!live.length) return { lvl: 'ok', icon: 'mdi-shield-check', title: 'All clear', text: 'No problems right now. All vehicles are reporting normally.' }
      const a = live[0]
      const more = live.length - 1
      return {
        lvl: this.LEVELS[a.sev] ? this.LEVELS[a.sev].k : 'info',
        icon: this.info(a).icon,
        title: this.info(a).title + ' · ' + a.who + (a.cleared ? ' (ended, not yet handled)' : ''),
        text: this.info(a).todo + (more ? ' (' + more + ' more alert' + (more > 1 ? 's' : '') + ' below.)' : '')
      }
    }
  },
  methods: {
    info (a) { return this.INFO[a.type] || { icon: 'mdi-alert-circle-outline', title: a.title || a.type, what: a.title || a.type, todo: 'Check the vehicle.' } },
    lvl (sev) { return this.LEVELS[sev] || this.LEVELS.LOW },
    say (text, a) { return text.replace('{who}', a.who) },
    hasPos (a) { return Number.isFinite(a.lat) && Number.isFinite(a.lon) && !(a.lat === 0 && a.lon === 0) },
    mapUrl (a) { return 'https://maps.google.com/?q=' + a.lat.toFixed(6) + ',' + a.lon.toFixed(6) },
    iso (ts) { return new Date(ts).toISOString() },
    full (ts) { return new Intl.DateTimeFormat([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(new Date(ts)) },
    since (ts) {
      const s = Math.max(0, Math.round((this.now - ts) / 1000))
      if (s < 10) return 'just now'
      if (s < 60) return s + ' seconds ago'
      const mn = Math.floor(s / 60)
      if (mn < 60) return mn === 1 ? '1 minute ago' : mn + ' minutes ago'
      const h = Math.floor(mn / 60)
      return h === 1 ? 'about 1 hour ago' : h < 24 ? 'about ' + h + ' hours ago' : this.full(ts)
    },
    // simulated alarms are not in the flow: never acknowledge real ones from the simulation view
    ack (a) { if (!this.canAck) return; this.send({ topic: 'ack_one', payload: { ts: a.ts, key: a.key } }) },
    ackAll () { if (!this.canAck) return; this.send({ topic: 'ack_all', payload: true }) }
  }
}
</script>

<style>
.alx { --lc: var(--info); --lbg: var(--info-bg); }
.alx .l-crit { --lc: var(--crit); --lbg: var(--crit-bg); }
.alx .l-high { --lc: #c2410c; --lbg: color-mix(in srgb, #f97316 16%, transparent); }
.alx .l-warn { --lc: var(--warn); --lbg: var(--warn-bg); }
.alx .l-info { --lc: var(--info); --lbg: var(--info-bg); }
.alx .l-ok { --lc: var(--ok); --lbg: var(--ok-bg); }

.alx-status { display: flex; align-items: center; gap: 16px; padding: 16px 20px; border-radius: 12px; background: var(--lbg); border: 1px solid color-mix(in srgb, var(--lc) 40%, transparent); color: var(--text); }
.alx-status > .v-icon { color: var(--lc); flex: none; }
.alx-status-t { font-size: 18px; font-weight: 700; letter-spacing: -.01em; }
.alx-status-d { font-size: 14px; margin-top: 2px; }
.alx-sec { margin-top: 16px; }

.alx-n { display: inline-block; min-width: 18px; margin-left: 6px; padding: 0 5px; border-radius: 9px; background: var(--crit); color: #fff; font-size: 11px; font-weight: 700; line-height: 18px; text-align: center; }

.alx-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.alx-item { display: flex; gap: 14px; align-items: flex-start; padding: 14px 16px; border: 1px solid var(--border); border-left: 4px solid var(--lc); border-radius: 10px; background: color-mix(in srgb, var(--lbg) 55%, var(--panel)); }
.alx-item.ended { background: var(--panel); border-left-color: var(--border2); }
.alx-item.ended .alx-ic { color: var(--muted); background: var(--panel2); }
.alx-ic { width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; flex: none; color: var(--lc); background: var(--lbg); }
.alx-body { flex: 1; min-width: 0; }
.alx-top { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 12px; font-size: 12.5px; }
.alx-lvl { display: inline-flex; align-items: center; gap: 4px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; color: var(--lc); }
.alx-who { font-weight: 600; }
.alx-state { margin-left: auto; font-weight: 600; padding: 2px 9px; border-radius: 999px; }
.alx-state.is-live { color: var(--lc); background: var(--lbg); }
.alx-state.is-ended { color: var(--muted); background: var(--panel2); }
.alx-t { font-size: 16.5px; font-weight: 700; margin: 4px 0 2px; letter-spacing: -.01em; }
.alx-d, .alx-do { font-size: 14px; margin: 2px 0 0; line-height: 1.5; overflow-wrap: anywhere; }
.alx-do b { font-weight: 650; }
.alx-meta { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 8px; font-size: 13px; color: var(--muted); }
.alx-meta > * { display: inline-flex; align-items: center; gap: 5px; }
.alx-meta a { color: var(--accent); font-weight: 600; text-decoration: none; }
.alx-meta a:hover { text-decoration: underline; }
.alx-meta a:focus-visible, .alx-help summary:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: 4px; }
.alx-done { color: var(--ok); font-weight: 600; }
.alx-ack { flex: none; align-self: center; }
@media (max-width: 640px) { .alx-item { flex-wrap: wrap; } .alx-ack { width: 100%; } .alx-state { margin-left: 0; } }

.alx-log { list-style: none; margin: 0; padding: 0; }
.alx-log li { display: grid; grid-template-columns: 76px 14px minmax(0, 1fr); align-items: center; gap: 10px; padding: 8px 4px; border-bottom: 1px solid var(--border); font-size: 14px; }
.alx-log li:last-child { border-bottom: 0; }
.alx-log-time { color: var(--muted); font-size: 12.5px; }
.alx-dot { width: 10px; height: 10px; border-radius: 50%; background: var(--lc); justify-self: center; }
.alx-log li.ended .alx-dot { background: transparent; border: 2px solid var(--muted); }
.alx-log li.ended .alx-log-t { color: var(--muted); }
.alx-log-t { overflow-wrap: anywhere; }

.alx-help { margin-top: 16px; padding: 12px 16px; }
.alx-help summary { cursor: pointer; font-weight: 650; display: flex; align-items: center; gap: 8px; min-height: 32px; }
.alx-help dl { margin: 10px 0 0; display: grid; gap: 8px; }
.alx-help dl > div { display: grid; grid-template-columns: 130px minmax(0, 1fr); gap: 12px; align-items: baseline; }
.alx-help dt { display: inline-flex; align-items: center; gap: 6px; font-weight: 700; color: var(--lc); }
.alx-help dd { margin: 0; font-size: 14px; }
@media (max-width: 640px) { .alx-help dl > div { grid-template-columns: 1fr; gap: 2px; } }
</style>
