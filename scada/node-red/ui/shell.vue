<template>
  <div class="sh">
    <div v-if="mobileOpen" class="sh-scrim" @click="mobileOpen = false"></div>
    <aside class="sh-side" :class="{ open: mobileOpen }">
      <div class="sh-brand" @click="nav('/overview')">
        <svg viewBox="0 0 40 40" class="sh-logo" aria-hidden="true">
          <rect x="1" y="1" width="38" height="38" rx="9" fill="currentColor"/>
          <path d="M9 27l2-5.4c.5-1.5 1.8-2.4 3.4-2.4h11.2c1.6 0 2.9.9 3.4 2.4L31 27v4a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1v-.6H13v.6a1 1 0 0 1-1 1h-2a1 1 0 0 1-1-1z" fill="#fff"/>
          <path d="M15.5 13.2a6.4 6.4 0 0 1 9 0M12.6 10.2a10.6 10.6 0 0 1 14.8 0" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round" opacity=".85"/>
        </svg>
        <div class="sh-brand-t">
          <div class="sh-brand-n">V2V<span>-SCADA</span></div>
          <div class="sh-brand-s">Safer Roads · Smarter India</div>
        </div>
      </div>
      <nav class="sh-nav">
        <a v-for="it in navItems" :key="it.p" class="sh-item" :class="{ on: active(it.p) }" :title="collapsed ? it.t : ''" @click="nav(it.p)">
          <v-icon :icon="it.i" size="21"></v-icon>
          <span class="sh-item-t">{{ it.t }}</span>
          <span v-if="it.p === '/alarms' && alarmCount" class="sh-count">{{ alarmCount }}</span>
        </a>
      </nav>
      <div class="sh-foot">
        <div class="sh-foot-t">V2V for Safer Indian Roads</div>
        <div class="sh-foot-s">Educational prototype · not a certified safety device</div>
        <button class="sh-collapse" @click="toggleCollapse" :title="collapsed ? 'Expand menu' : 'Collapse menu'">
          <v-icon :icon="collapsed ? 'mdi-chevron-double-right' : 'mdi-chevron-double-left'" size="20"></v-icon>
        </button>
      </div>
    </aside>

    <header class="sh-hdr">
      <button class="sh-burger" @click="mobileOpen = !mobileOpen" aria-label="Menu"><v-icon icon="mdi-menu"></v-icon></button>
      <div class="sh-title">
        <div class="sh-title-m"><span class="sh-long">Vehicle-to-Vehicle Communication System <span>for Indian Roads</span></span><span class="sh-short">V2V · <span>Indian Roads</span></span></div>
        <div class="sh-title-s">{{ pageName }} · SCADA monitoring</div>
      </div>
      <div class="sh-stats">
        <span class="vx-badge sh-conn" :class="'s-' + conn.cls" :title="conn.tip"><span class="sh-conn-t">{{ conn.text }}</span></span>
        <button v-if="simOn" class="sh-src src-sim sh-src-btn" :title="modeTip + ' Click to return to live data.'" @click="setSim(false)">
          <v-icon icon="mdi-flask-outline" size="16"></v-icon>SIM<small>browser · click for live</small>
        </button>
        <span v-else class="sh-src" :class="modeCls" :title="modeTip">
          <v-icon :icon="mode === 'LIVE' ? 'mdi-access-point' : (mode === 'SIM' ? 'mdi-flask-outline' : 'mdi-help')" size="16"></v-icon>{{ mode }}
          <small v-if="modeSub">{{ modeSub }}</small>
        </span>
        <span class="sh-gw" :title="'Gateway (OBU #2) over Modbus RTU'">
          <v-icon icon="mdi-router-wireless" size="18" :class="gwOk ? 't-ok' : (gwKnown ? 't-crit' : 't-unk')"></v-icon>
          <span><small>Gateway</small>{{ gwText }}</span>
        </span>
        <span class="sh-clock vx-num"><v-icon icon="mdi-calendar-clock" size="17"></v-icon>{{ dateText }}</span>
        <button class="sh-theme" @click="toggleTheme" :title="dark ? 'Switch to light theme' : 'Switch to dark theme'">
          <v-icon :icon="dark ? 'mdi-weather-sunny' : 'mdi-weather-night'" size="19"></v-icon>
        </button>
        <button v-if="isOwner" class="sh-user sh-user-btn" :title="'Settings · ' + me.name + ' · OBU ' + me.obuId" @click="go('/settings')">
          <span class="sh-av" aria-hidden="true">{{ me.name.split(' ').filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('') }}</span>
          <span>{{ me.name }}<small>{{ me.vehicle }}</small></span></button>
        <span v-else class="sh-user" title="Control-room operator (this PC)"><v-icon icon="mdi-account-circle" size="26"></v-icon><span>Operator</span></span>
        <button class="sh-theme" @click="logout" title="Log out" aria-label="Log out"><v-icon icon="mdi-logout" size="19"></v-icon></button>
      </div>
    </header>
    <div v-if="isOwner && sosRecent.length" class="sh-sos" role="alert">
      <v-icon icon="mdi-alarm-light" size="20"></v-icon>
      <span><b>Emergency SOS sent to your family</b> ({{ sosRecent[0].alert_type === 'ROLLOVER' ? 'rollover' : 'crash' }}, {{ clock(sosRecent[0].ts) }}): in-app message to {{ sosTo }}.</span>
    </div>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  data () {
    return {
      dark: localStorage.getItem('v2v-theme') === 'dark',
      collapsed: localStorage.getItem('v2v-collapsed') === '1',
      mobileOpen: false,
      operatorOnly: ['/communication', '/history', '/controls'],   // not shown to vehicle owners
      items: [
        { p: '/overview', t: 'Overview', i: 'mdi-view-dashboard-outline' },
        { p: '/twin', t: 'Live Twin', i: 'mdi-road-variant' },
        { p: '/map', t: 'Live Map', i: 'mdi-map-marker-radius-outline' },
        { p: '/vehicles', t: 'Vehicles', i: 'mdi-car-multiple' },
        { p: '/driver', t: 'Driver View', i: 'mdi-steering' },
        { p: '/alarms', t: 'Alarms & Events', i: 'mdi-bell-outline' },
        { p: '/communication', t: 'Communication', i: 'mdi-signal-cellular-3' },
        { p: '/history', t: 'History & Reports', i: 'mdi-chart-timeline-variant' },
        { p: '/controls', t: 'System Controls', i: 'mdi-tune-variant' },
        { p: '/settings', t: 'Settings', i: 'mdi-cog-outline' },
        { p: '/about', t: 'About', i: 'mdi-information-outline' }
      ]
    }
  },
  computed: {
    pageName () { const it = this.navItems.find((i) => this.active(i.p)); return it ? it.t : 'V2V-SCADA' },
    // Owners get their own vehicle's pages; fleet-wide and control pages stay with the operator.
    navItems () {
      if (!this.isOwner) return this.items
      const ownerNames = { '/twin': 'My Drive', '/vehicles': 'My Vehicle', '/alarms': 'My Alerts' }
      return this.items.filter((i) => !this.operatorOnly.includes(i.p)).map((i) => Object.assign({}, i, { t: ownerNames[i.p] || i.t }))
    },
    sosRecent () { return (this.me && this.me.sosRecent) || [] },
    sosTo () {
      const ts = this.sosRecent.length ? this.sosRecent[0].ts : 0
      return [...new Set(this.sosRecent.filter((x) => x.ts === ts).map((x) => x.recipient.replace(/^(\d{2})\d{6}(\d{2})$/, '$1******$2')))].join(', ')
    },
    alarmCount () { return this.m && this.streamOk ? this.m.alarms.active : 0 },
    conn () {
      if (!this.m) return { cls: 'unk', text: 'Connecting', tip: 'Waiting for the SCADA server' }
      if (!this.streamOk) return { cls: 'crit', text: 'SCADA offline', tip: 'This browser is not receiving live data from Node-RED' }
      if (this.m.conn.online) return { cls: 'ok', text: 'System online', tip: 'Modbus polling is working' }
      if (this.m.conn.connecting) return { cls: 'unk', text: 'Connecting', tip: 'Opening the Modbus connection' }
      return { cls: 'crit', text: 'Gateway offline', tip: 'No Modbus answer from the gateway' }
    },
    // LIVE = real gateway with real sensors; SIM = browser simulation, or a gateway flashed with firmware SIM_MODE
    mode () { return !this.m ? '?' : (this.m.source.kind === 'live' ? 'LIVE' : 'SIM') },
    modeCls () { return this.mode === 'LIVE' ? 'src-live' : (this.mode === 'SIM' ? 'src-sim' : 'src-unk') },
    modeSub () {
      if (!this.m) return ''
      return this.m.source.port + (this.m.source.kind === 'sim' ? ' · fw SIM_MODE' : '')
    },
    modeTip () { return this.m ? this.m.source.detail : '' },
    gwKnown () { return !!this.m && this.streamOk },
    gwOk () { return this.gwKnown && this.m.conn.online && !!this.m.gateway },
    gwText () { return !this.gwKnown ? 'Unknown' : (this.gwOk ? 'Connected · V' + this.m.gateway.id : 'Disconnected') },
    dateText () {
      const d = new Date(this.now)
      return d.toLocaleDateString([], { day: '2-digit', month: 'short', year: 'numeric' }) + ' · ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    }
  },
  methods: {
    active (p) { return (this.$route && this.$route.path || '').endsWith(p) },
    nav (p) { this.mobileOpen = false; this.go(p) },
    applyHtml () {
      const h = document.documentElement
      h.classList.toggle('v2v-light', !this.dark)
      h.classList.toggle('v2v-dark', this.dark)
      h.classList.toggle('v2v-collapsed', this.collapsed)
      h.classList.toggle('v2v-nopop', localStorage.getItem('v2v-popups') === 'off')
      h.classList.toggle('v2v-sosbar', !!(this.isOwner && this.sosRecent.length))
    },
    toggleTheme () { this.dark = !this.dark; localStorage.setItem('v2v-theme', this.dark ? 'dark' : 'light'); this.applyHtml(); window.dispatchEvent(new Event('v2v-prefs')) },
    guard () { if (this.isOwner && this.operatorOnly.some((p) => this.active(p))) this.go('/overview') },
    async logout () {
      try { await fetch('/v2v/api/logout', { method: 'POST', credentials: 'same-origin' }) } catch (e) { /* offline: still leave */ }
      window.$v2vMe = null; window.$v2vMeVal = null
      location.assign('/')
    },
    toggleCollapse () { this.collapsed = !this.collapsed; localStorage.setItem('v2v-collapsed', this.collapsed ? '1' : '0'); this.applyHtml() }
  },
  mounted () {
    this.applyHtml()
    this.$_prefs = () => { this.dark = localStorage.getItem('v2v-theme') === 'dark'; this.collapsed = localStorage.getItem('v2v-collapsed') === '1'; this.applyHtml() }
    window.addEventListener('v2v-prefs', this.$_prefs)
    // refresh the profile every 15 s: SOS banner, and back to the start page if the login expired
    this.$_meT = setInterval(() => this.loadMe(true).then((me) => { if (me) this.me = me }), 15000)
  },
  watch: { $route () { this.guard() }, me () { this.guard(); this.applyHtml() } },
  unmounted () { window.removeEventListener('v2v-prefs', this.$_prefs); clearInterval(this.$_meT) }
}
</script>

<style>
.sh-side { position: fixed; z-index: 1010; top: 0; left: 0; bottom: 0; width: var(--sbw); background: var(--sb-bg); border-right: 1px solid var(--border); display: flex; flex-direction: column; transition: width .2s ease, transform .2s ease; overflow: hidden; color: var(--text); font-family: var(--font); }
.sh-brand { display: flex; align-items: center; gap: 12px; padding: 0 16px; cursor: pointer; border-bottom: 1px solid var(--border); min-height: var(--hdr); }
.sh-logo { width: 34px; height: 34px; flex: none; color: var(--accent); }
.sh-brand-n { font-size: 17px; font-weight: 700; letter-spacing: -.01em; color: var(--text); white-space: nowrap; }
.sh-brand-n span { color: var(--muted); font-weight: 600; }
.sh-brand-s { font-size: 11.5px; color: var(--muted); white-space: nowrap; }
.sh-nav { padding: 12px 10px; display: flex; flex-direction: column; gap: 2px; flex: 1; overflow-y: auto; }
.sh-item { position: relative; display: flex; align-items: center; gap: 12px; padding: 9px 12px; border-radius: var(--r); color: var(--muted) !important; cursor: pointer; font-weight: 500; font-size: 14px; white-space: nowrap; transition: background .15s, color .15s; text-decoration: none !important; border: 1px solid transparent; }
.sh-item:hover { background: var(--panel2); color: var(--text) !important; }
.sh-item:focus-visible { outline: 2px solid var(--focus); outline-offset: -2px; }
.sh-item.on { background: var(--sb-active); color: var(--text) !important; font-weight: 600; border-color: var(--border2); }
.sh-item.on .v-icon { color: var(--accent); }
.sh-count { margin-left: auto; background: var(--crit); color: #fff; font-size: 11px; font-weight: 700; min-width: 20px; height: 20px; border-radius: 10px; display: grid; place-items: center; padding: 0 6px; font-variant-numeric: tabular-nums; }
.sh-foot { padding: 14px 16px 16px; border-top: 1px solid var(--border); position: relative; }
.sh-foot-t { font-weight: 600; font-size: 12.5px; color: var(--text); white-space: nowrap; }
.sh-foot-s { font-size: 11px; color: var(--muted); margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 34px; }
.sh-collapse { position: absolute; right: 12px; bottom: 14px; width: 30px; height: 30px; border-radius: 8px; border: 1px solid var(--border2); background: var(--panel2); color: var(--muted); cursor: pointer; display: grid; place-items: center; }
.sh-collapse:hover { color: var(--text); }
html.v2v-collapsed .sh-brand-t, html.v2v-collapsed .sh-item-t, html.v2v-collapsed .sh-foot-t, html.v2v-collapsed .sh-foot-s { display: none; }
html.v2v-collapsed .sh-brand { justify-content: center; padding: 0 6px; }
html.v2v-collapsed .sh-item { justify-content: center; padding: 10px 0; }
html.v2v-collapsed .sh-count { position: absolute; top: 2px; right: 6px; min-width: 16px; height: 16px; font-size: 10px; }
html.v2v-collapsed .sh-collapse { position: static; margin: 0 auto; }

.sh-hdr { position: fixed; z-index: 1000; top: 0; right: 0; left: var(--sbw); height: var(--hdr); display: flex; align-items: center; gap: 16px; padding: 0 24px; background: var(--hdr-bg); border-bottom: 1px solid var(--border2); transition: left .2s ease; color: var(--text); font-family: var(--font); }
.sh-burger { display: none; border: 0; background: none; color: var(--text); cursor: pointer; }
.sh-title { min-width: 0; flex: 1; }
.sh-title-m { font-size: 16px; font-weight: 650; letter-spacing: -.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sh-title-m span { color: var(--muted); font-weight: 500; }
.sh-title-s { font-size: 12px; color: var(--muted); }
.sh-short { display: none; }
.sh-short span, .sh-long span { color: var(--muted); font-weight: 500; }
.sh-stats { display: flex; align-items: center; gap: 12px; flex: none; }
.sh-src { display: inline-flex; align-items: center; gap: 6px; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 700; letter-spacing: .06em; white-space: nowrap; border: 1px solid; }
.sh-src small { font-size: 11px; font-weight: 500; letter-spacing: 0; opacity: .9; padding-left: 6px; border-left: 1px solid currentColor; }
.sh-src.src-live { color: var(--ok); background: var(--ok-bg); border-color: color-mix(in srgb, var(--ok) 45%, transparent); }
.sh-src.src-sim { color: var(--warn); background: var(--warn-bg); border-color: color-mix(in srgb, var(--warn) 45%, transparent); }
.sh-src-btn { font-family: inherit; cursor: pointer; min-height: 32px; } .sh-src-btn:hover { filter: brightness(1.05); } .sh-src-btn:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.sh-src.src-unk { color: var(--unk); background: var(--unk-bg); border-color: var(--border2); }
.sh-gw { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; padding-left: 12px; border-left: 1px solid var(--border); }
.sh-gw small { display: block; font-size: 10.5px; color: var(--muted); font-weight: 500; line-height: 1; }
.sh-clock { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); padding-left: 12px; border-left: 1px solid var(--border); white-space: nowrap; }
.sh-theme { width: 36px; height: 36px; border-radius: 8px; border: 1px solid var(--border2); background: var(--panel2); color: var(--text); cursor: pointer; display: grid; place-items: center; }
.sh-theme:focus-visible, .sh-collapse:focus-visible, .sh-burger:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.sh-user { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 500; color: var(--muted); }
@media (max-width: 1400px) { .sh-clock, .sh-user > span:not(.sh-av) { display: none; } }
@media (max-width: 1100px) { .sh-gw { display: none; } .sh-title-s { display: none; } }
@media (max-width: 900px) {
  .sh-side { width: 260px; transform: translateX(-100%); }
  .sh-side.open { transform: none; }
  html.v2v-collapsed .sh-brand-t, html.v2v-collapsed .sh-item-t, html.v2v-collapsed .sh-foot-t, html.v2v-collapsed .sh-foot-s { display: block; }
  html.v2v-collapsed .sh-item { justify-content: flex-start; padding: 9px 12px; }
  .sh-scrim { position: fixed; inset: 0; z-index: 1005; background: rgba(0, 0, 0, .45); }
  .sh-burger { display: block; }
  .sh-title-m { font-size: 15px; }
  .sh-long, .sh-user, .sh-conn-text { display: none; }
  .sh-short { display: inline !important; }
}
/* phones: everything in the header stays on screen (no clipped SIM/LIVE badge), 44 px buttons */
@media (max-width: 600px) {
  .sh-hdr { padding: 0 10px; gap: 8px; }
  .sh-stats { gap: 8px; min-width: 0; }
  .sh-src small { display: none; }
  .sh-src-btn { min-height: 44px; }
  .sh-theme { width: 44px; height: 44px; }
  .sh-burger { min-width: 44px; min-height: 44px; }
  .sh-title { display: none; }
  .sh-stats { margin-left: auto; }
}
/* very narrow: the connection badge keeps its dot; the text stays for screen readers */
@media (max-width: 420px) {
  .sh-conn { padding: 6px; }
  .sh-conn-t { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
}
.sh-sos { position: fixed; z-index: 999; top: var(--hdr); left: var(--sbw); right: 0; display: flex; align-items: center; gap: 10px; min-height: 44px; padding: 8px 24px; background: var(--crit); color: #fff; font-size: 14px; }
.sh-user-btn { border: 1px solid transparent; background: none; font: inherit; color: var(--text); cursor: pointer; padding: 4px 8px 4px 4px; border-radius: var(--r, 4px); text-align: left; }
.sh-user-btn:hover { border-color: var(--border2); background: var(--panel2); }
.sh-user-btn:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; }
.sh-user-btn > span:last-child { font-weight: 600; color: var(--text); line-height: 1.15; }
.sh-user-btn small { display: block; font-weight: 500; font-size: 11.5px; color: var(--muted); }
.sh-av { width: 32px; height: 32px; border-radius: 50%; background: var(--accent); color: var(--accent-fg); display: grid; place-items: center; font-weight: 700; font-size: 12.5px; flex: none; }
</style>
