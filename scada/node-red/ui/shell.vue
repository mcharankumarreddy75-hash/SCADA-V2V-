<template>
  <div class="sh">
    <div v-if="mobileOpen" class="sh-scrim" @click="mobileOpen = false"></div>
    <aside class="sh-side" :class="{ open: mobileOpen }">
      <div class="sh-brand" @click="nav('/overview')">
        <svg viewBox="0 0 48 40" class="sh-logo" aria-hidden="true">
          <path d="M6 26l3-8c.8-2.2 2.6-3.6 5-3.6h20c2.4 0 4.2 1.4 5 3.6l3 8v7a2 2 0 0 1-2 2h-3a2 2 0 0 1-2-2v-1H13v1a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z" fill="#2f8cff"/>
          <circle cx="14" cy="27" r="2.6" fill="#0a1430"/><circle cx="34" cy="27" r="2.6" fill="#0a1430"/>
          <path d="M18 8a9 9 0 0 1 12 0M15 4.5a14 14 0 0 1 18 0" stroke="#22d3ee" stroke-width="2.4" fill="none" stroke-linecap="round"/>
        </svg>
        <div class="sh-brand-t">
          <div class="sh-brand-n">V2V<span>-SCADA</span></div>
          <div class="sh-brand-s">Safer Roads · Smarter India</div>
        </div>
      </div>
      <nav class="sh-nav">
        <a v-for="it in items" :key="it.p" class="sh-item" :class="{ on: active(it.p) }" :title="collapsed ? it.t : ''" @click="nav(it.p)">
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
        <span class="vx-badge" :class="'s-' + conn.cls" :title="conn.tip">{{ conn.text }}</span>
        <span class="sh-src" :class="modeCls" :title="modeTip">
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
        <span class="sh-user" title="Local operator station (no login)"><v-icon icon="mdi-account-circle" size="26"></v-icon><span>Operator</span></span>
      </div>
    </header>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  data () {
    return {
      dark: localStorage.getItem('v2v-theme') !== 'light',
      collapsed: localStorage.getItem('v2v-collapsed') === '1',
      mobileOpen: false,
      items: [
        { p: '/overview', t: 'Overview', i: 'mdi-view-dashboard-outline' },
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
    pageName () { const it = this.items.find((i) => this.active(i.p)); return it ? it.t : 'V2V-SCADA' },
    alarmCount () { return this.m && this.streamOk ? this.m.alarms.active : 0 },
    conn () {
      if (!this.m) return { cls: 'unk', text: 'Connecting', tip: 'Waiting for the SCADA server' }
      if (!this.streamOk) return { cls: 'crit', text: 'SCADA offline', tip: 'This browser is not receiving live data from Node-RED' }
      if (this.m.conn.online) return { cls: 'ok', text: 'System online', tip: 'Modbus polling is working' }
      if (this.m.conn.connecting) return { cls: 'unk', text: 'Connecting', tip: 'Opening the Modbus connection' }
      return { cls: 'crit', text: 'Gateway offline', tip: 'No Modbus answer from the gateway' }
    },
    // LIVE = real gateway with real sensors; SIM = PC simulator, or real gateway running firmware SIM_MODE
    mode () { return !this.m ? '?' : (this.m.source.kind === 'live' ? 'LIVE' : 'SIM') },
    modeCls () { return this.mode === 'LIVE' ? 'src-live' : (this.mode === 'SIM' ? 'src-sim' : 'src-unk') },
    modeSub () {
      if (!this.m) return ''
      if (this.m.source.mode === 'SIM') return 'simulator'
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
    },
    toggleTheme () { this.dark = !this.dark; localStorage.setItem('v2v-theme', this.dark ? 'dark' : 'light'); this.applyHtml(); window.dispatchEvent(new Event('v2v-prefs')) },
    toggleCollapse () { this.collapsed = !this.collapsed; localStorage.setItem('v2v-collapsed', this.collapsed ? '1' : '0'); this.applyHtml() }
  },
  mounted () {
    this.applyHtml()
    this.$_prefs = () => { this.dark = localStorage.getItem('v2v-theme') !== 'light'; this.collapsed = localStorage.getItem('v2v-collapsed') === '1'; this.applyHtml() }
    window.addEventListener('v2v-prefs', this.$_prefs)
  },
  unmounted () { window.removeEventListener('v2v-prefs', this.$_prefs) }
}
</script>

<style>
.sh-side { position: fixed; z-index: 1010; top: 0; left: 0; bottom: 0; width: var(--sbw); background: var(--sb-bg); border-right: 1px solid rgba(110, 150, 230, .16); display: flex; flex-direction: column; transition: width .2s ease, transform .2s ease; overflow: hidden; color: #e8eef8; font-family: var(--font); }
.sh-brand { display: flex; align-items: center; gap: 12px; padding: 18px 16px 16px; cursor: pointer; border-bottom: 1px solid rgba(110, 150, 230, .14); min-height: var(--hdr); }
.sh-logo { width: 44px; height: 38px; flex: none; filter: drop-shadow(0 0 10px rgba(47, 140, 255, .5)); }
.sh-brand-n { font-size: 21px; font-weight: 850; letter-spacing: .02em; color: #fff; white-space: nowrap; }
.sh-brand-n span { color: #2f8cff; }
.sh-brand-s { font-size: 11.5px; color: #8a9bb8; white-space: nowrap; }
.sh-nav { padding: 14px 10px; display: flex; flex-direction: column; gap: 4px; flex: 1; overflow-y: auto; }
.sh-item { position: relative; display: flex; align-items: center; gap: 14px; padding: 11px 14px; border-radius: 12px; color: #b5c3dc !important; cursor: pointer; font-weight: 550; font-size: 14.5px; white-space: nowrap; transition: background .15s, color .15s; text-decoration: none !important; }
.sh-item:hover { background: rgba(47, 140, 255, .10); color: #fff !important; }
.sh-item.on { background: linear-gradient(90deg, #1f6fe5, #2f8cff); color: #fff !important; box-shadow: 0 6px 18px rgba(47, 140, 255, .35); }
.sh-item.on::before { content: ""; position: absolute; left: -10px; top: 8px; bottom: 8px; width: 4px; border-radius: 0 4px 4px 0; background: #22d3ee; }
.sh-count { margin-left: auto; background: #ef4444; color: #fff; font-size: 11.5px; font-weight: 750; min-width: 20px; height: 20px; border-radius: 10px; display: grid; place-items: center; padding: 0 6px; }
.sh-foot { padding: 14px 16px 16px; border-top: 1px solid rgba(110, 150, 230, .14); position: relative; }
.sh-foot-t { font-weight: 700; font-size: 13px; color: #dbe6f7; white-space: nowrap; }
.sh-foot-s { font-size: 11px; color: #7487a6; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding-right: 34px; }
.sh-collapse { position: absolute; right: 12px; bottom: 14px; width: 30px; height: 30px; border-radius: 8px; border: 1px solid rgba(110, 150, 230, .3); background: rgba(47, 140, 255, .08); color: #b5c3dc; cursor: pointer; display: grid; place-items: center; }
html.v2v-collapsed .sh-brand-t, html.v2v-collapsed .sh-item-t, html.v2v-collapsed .sh-foot-t, html.v2v-collapsed .sh-foot-s { display: none; }
html.v2v-collapsed .sh-brand { justify-content: center; padding: 16px 6px; }
html.v2v-collapsed .sh-item { justify-content: center; padding: 11px 0; }
html.v2v-collapsed .sh-count { position: absolute; top: 3px; right: 6px; min-width: 16px; height: 16px; font-size: 10px; }
html.v2v-collapsed .sh-collapse { position: static; margin: 0 auto; }

.sh-hdr { position: fixed; z-index: 1000; top: 0; right: 0; left: var(--sbw); height: var(--hdr); display: flex; align-items: center; gap: 16px; padding: 0 20px; background: var(--hdr-bg); border-bottom: 1px solid var(--border); backdrop-filter: blur(14px); transition: left .2s ease; color: var(--text); font-family: var(--font); }
.sh-burger { display: none; border: 0; background: none; color: var(--text); cursor: pointer; }
.sh-title { min-width: 0; flex: 1; }
.sh-title-m { font-size: 18px; font-weight: 750; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.sh-title-m span { color: var(--accent); }
.sh-title-s { font-size: 12px; color: var(--muted); }
.sh-short { display: none; }
.sh-short span, .sh-long span { color: var(--accent); }
.sh-stats { display: flex; align-items: center; gap: 12px; flex: none; }
.sh-src { display: inline-flex; align-items: center; gap: 6px; padding: 5px 12px; border-radius: 999px; font-size: 13.5px; font-weight: 850; letter-spacing: .08em; color: #fff; white-space: nowrap; }
.sh-src small { font-size: 11px; font-weight: 600; letter-spacing: 0; opacity: .9; padding-left: 6px; border-left: 1px solid rgba(255, 255, 255, .45); }
.sh-src.src-live { background: #16a34a; box-shadow: 0 0 0 3px rgba(22, 163, 74, .25); }
.sh-src.src-sim { background: #ea7a0c; box-shadow: 0 0 0 3px rgba(234, 122, 12, .28); }
.sh-src.src-unk { background: #64748b; }
.sh-gw { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; padding-left: 12px; border-left: 1px solid var(--border); }
.sh-gw small { display: block; font-size: 10.5px; color: var(--muted); font-weight: 500; line-height: 1; }
.sh-clock { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--muted); padding-left: 12px; border-left: 1px solid var(--border); white-space: nowrap; }
.sh-theme { width: 36px; height: 36px; border-radius: 10px; border: 1px solid var(--border2); background: var(--panel2); color: var(--text); cursor: pointer; display: grid; place-items: center; }
.sh-user { display: flex; align-items: center; gap: 6px; font-size: 13px; font-weight: 600; color: var(--muted); }
@media (max-width: 1400px) { .sh-clock, .sh-user span { display: none; } }
@media (max-width: 1100px) { .sh-gw { display: none; } .sh-title-s { display: none; } }
@media (max-width: 900px) {
  .sh-side { width: 260px; transform: translateX(-100%); }
  .sh-side.open { transform: none; }
  html.v2v-collapsed .sh-brand-t, html.v2v-collapsed .sh-item-t, html.v2v-collapsed .sh-foot-t, html.v2v-collapsed .sh-foot-s { display: block; }
  html.v2v-collapsed .sh-item { justify-content: flex-start; padding: 11px 14px; }
  .sh-scrim { position: fixed; inset: 0; z-index: 1005; background: rgba(0, 0, 0, .45); }
  .sh-burger { display: block; }
  .sh-title-m { font-size: 15px; }
  .sh-long, .sh-user, .sh-conn-text { display: none; }
  .sh-short { display: inline !important; }
}
</style>
