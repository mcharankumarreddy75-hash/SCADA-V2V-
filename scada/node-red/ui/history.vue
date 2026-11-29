<template>
  <div class="vx">
    <div class="hsx-top">
      <div>
        <div class="vx-h1">History & Reports</div>
        <p class="vx-sub" style="margin:0">Recorded data from the SQLite historian: telemetry once per second per vehicle, and every alarm. Nothing on this page is estimated.</p>
      </div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">
        <div class="vx-seg"><button v-for="r in ranges" :key="r.k" :class="{ on: rng === r.k }" @click="load(r.k)">{{ r.t }}</button></div>
        <button class="vx-btn sm" @click="load(rng)" :disabled="loading"><v-icon icon="mdi-refresh" size="16"></v-icon>Refresh</button>
      </div>
    </div>

    <div v-if="error" class="vx-banner crit" style="margin-top:16px"><v-icon icon="mdi-database-alert-outline"></v-icon><div><b>Report failed.</b> {{ error }}</div></div>

    <div class="vx-grid" style="margin-top:16px">
      <div v-for="k in tiles" :key="k.t" class="vx-card vx-kpi c3" :style="{ '--kc': k.c }">
        <div class="vx-kpi-ic"><v-icon :icon="k.i" size="26"></v-icon></div>
        <div class="vx-kpi-main"><div class="vx-kpi-t">{{ k.t }}</div>
          <div v-if="loading" class="vx-skel" style="height:30px;width:70%;margin-top:6px"></div>
          <template v-else><div class="vx-kpi-v vx-num" style="font-size:26px">{{ k.v }}</div><div class="vx-kpi-s">{{ k.s }}</div></template>
        </div>
      </div>
    </div>

    <div class="vx-grid" style="margin-top:16px">
      <div v-for="c in charts" :key="c.k" class="vx-card c6">
        <div class="vx-card-h"><v-icon :icon="c.i"></v-icon>{{ c.t }}<div class="vx-right vx-faint">{{ bucketText }}</div></div>
        <div class="vx-card-b">
          <div v-if="loading" class="vx-skel" style="height:170px"></div>
          <div v-else-if="!c.ok" class="vx-empty" style="height:170px"><v-icon icon="mdi-database-off-outline" size="30"></v-icon>No recorded data in this period.</div>
          <template v-else>
            <div class="cmx-chart">
              <div class="cmx-y vx-faint vx-num"><span>{{ c.hi }}</span><span>{{ c.mid }}</span><span>{{ c.lo }}</span></div>
              <svg viewBox="0 0 600 170" preserveAspectRatio="none" class="vx-chart" style="height:170px">
                <line v-for="y in [1, 85, 169]" :key="y" class="gl" x1="0" x2="600" :y1="y" :y2="y"></line>
                <path v-for="s in c.series" :key="s.n" :d="s.d" fill="none" :stroke="s.col" stroke-width="2.2" vector-effect="non-scaling-stroke"></path>
              </svg>
            </div>
            <div class="hsx-x vx-faint vx-num"><span>{{ c.x0 }}</span><span>{{ c.x1 }}</span></div>
            <div class="vx-legend" style="margin-top:6px"><span v-for="s in c.series" :key="s.n"><i :style="{ background: s.col }"></i>{{ s.n }}</span></div>
          </template>
        </div>
      </div>
    </div>

    <div class="vx-grid" style="margin-top:16px">
      <div class="vx-card c4">
        <div class="vx-card-h"><v-icon icon="mdi-chart-bar"></v-icon>Alarms by type</div>
        <div class="vx-card-b">
          <div v-if="loading" class="vx-skel" style="height:140px"></div>
          <div v-else-if="!byType.length" class="vx-empty">No alarms in this period.</div>
          <div v-for="b in byType" :key="b.type + b.severity" class="hsx-bar">
            <div class="hsx-bar-t"><span>{{ b.type }}</span><b class="vx-num">{{ b.n }}</b></div>
            <div class="hsx-bar-b"><i :style="{ width: (b.n / maxType * 100) + '%', background: sevColor(b.severity) }"></i></div>
          </div>
        </div>
      </div>
      <div class="vx-card c8">
        <div class="vx-card-h"><v-icon icon="mdi-history"></v-icon>Alarm records<div class="vx-right">
          <a class="vx-btn sm" href="/v2v/export.csv?table=alarms" target="_blank"><v-icon icon="mdi-download" size="16"></v-icon>Alarms CSV</a>
          <a class="vx-btn sm" href="/v2v/export.csv?table=telemetry" target="_blank"><v-icon icon="mdi-download" size="16"></v-icon>Telemetry CSV</a></div></div>
        <div class="vx-card-b vx-scroll" style="max-height:420px">
          <div v-if="loading" class="vx-skel" style="height:140px"></div>
          <div v-else-if="!rows.length" class="vx-empty">No alarms in this period.</div>
          <table v-else class="vx-table">
            <tr><th>#</th><th>Raised</th><th>Severity</th><th>Vehicle</th><th>Event</th><th>Acknowledged</th><th>Cleared</th></tr>
            <tr v-for="r in rows" :key="r.id">
              <td class="vx-faint">{{ r.id }}</td>
              <td class="vx-num">{{ dt(r.ts) }}</td>
              <td><span class="vx-badge" :class="'s-' + sevCls(r.severity)">{{ r.severity }}</span></td>
              <td>{{ r.vehicle_id ? 'Vehicle ' + r.vehicle_id : 'Gateway' }}</td>
              <td>{{ r.type }}</td>
              <td class="vx-num">{{ r.acked ? dt(r.ack_ts) : '—' }}</td>
              <td class="vx-num">{{ r.cleared_ts ? dt(r.cleared_ts) : 'still active' }}</td>
            </tr>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  data () {
    return {
      rng: '1h', loading: true, error: '', rep: null, reqAt: 0,
      ranges: [{ k: '1h', t: '1 hour' }, { k: '6h', t: '6 hours' }, { k: '24h', t: '24 hours' }, { k: '7d', t: '7 days' }, { k: 'all', t: 'All' }]
    }
  },
  mounted () { this.load('1h') },
  computed: {
    totals () { return (this.rep && this.rep.totals) || {} },
    byType () { return (this.rep && this.rep.byType) || [] },
    maxType () { return Math.max(1, ...this.byType.map((b) => b.n)) },
    rows () { return (this.rep && this.rep.alarms) || [] },
    bucketText () { return this.rep ? 'averaged per ' + this.rep.bucketLabel : '' },
    tiles () {
      const t = this.totals
      const crit = this.byType.filter((b) => b.severity === 'CRITICAL').reduce((s, b) => s + b.n, 0)
      const all = this.byType.reduce((s, b) => s + b.n, 0)
      const span = t.first && t.last ? Math.round((t.last - t.first) / 60000) : 0
      return [
        { t: 'Telemetry records', v: t.rows || 0, s: t.first ? 'from ' + this.dt(t.first) : 'no data', i: 'mdi-database-outline', c: 'var(--accent)' },
        { t: 'Recorded time', v: span >= 120 ? Math.round(span / 60) + ' h' : span + ' min', s: 'between first and last record', i: 'mdi-clock-outline', c: 'var(--cyan)' },
        { t: 'Alarms raised', v: all, s: 'in this period', i: 'mdi-bell-outline', c: 'var(--warn)' },
        { t: 'Critical alarms', v: crit, s: 'crash, rollover, gateway', i: 'mdi-alarm-light-outline', c: 'var(--crit)' }
      ]
    },
    charts () {
      const tl = (this.rep && this.rep.trend) || []
      const ids = [...new Set(tl.map((r) => r.vehicle_id))].sort()
      const ts = [...new Set(tl.map((r) => r.t))].sort((a, b) => a - b)
      const col = (id, f) => ts.map((t) => { const r = tl.find((x) => x.t === t && x.vehicle_id === id); return r && r[f] !== null ? r[f] : null })
      const make = (k, t, i, field, onlyNb, d = 0) => {
        const series = ids.map((id) => ({ n: 'Vehicle ' + id, col: this.vHex(id), a: col(id, field) }))
          .filter((s) => s.a.some((x) => x !== null) && (!onlyNb || s.a.some((x) => x !== 0)))
        if (!series.length || ts.length < 2) return { k, t, i, ok: false }
        const [lo, hi] = this.range(series.map((s) => s.a), 0.1)
        return { k, t, i, ok: true, hi: this.fx(hi, d), mid: this.fx((lo + hi) / 2, d), lo: this.fx(lo, d), x0: this.dt(ts[0]), x1: this.dt(ts[ts.length - 1]), series: series.map((s) => ({ n: s.n, col: s.col, d: this.spark(s.a, 600, 168, lo, hi) })) }
      }
      return [
        make('spd', 'Average speed (km/h)', 'mdi-speedometer', 'speed'),
        make('dist', 'Closest distance between vehicles (m)', 'mdi-arrow-left-right', 'dist', false, 1),
        make('pdr', 'Packet delivery ratio (%)', 'mdi-check-network-outline', 'pdr', true, 1),
        make('rssi', 'Signal strength RSSI (dBm)', 'mdi-signal', 'rssi', true)
      ]
    }
  },
  methods: {
    onMsg (x) {
      if (x.topic !== 'v2v/report') return
      if (x.payload.error) { this.error = x.payload.error; this.loading = false; return }
      if (x.payload.range !== this.rng) return
      this.rep = x.payload; this.loading = false; this.error = ''
    },
    load (r) {
      this.rng = r; this.loading = true; this.error = ''; this.reqAt = Date.now()
      this.send({ topic: 'report', payload: { range: r } })
      setTimeout(() => { if (this.loading && Date.now() - this.reqAt >= 15000) { this.loading = false; this.error = 'No answer from the historian within 15 s.' } }, 15100)
    },
    dt (ms) { if (!ms) return '—'; const d = new Date(ms); return d.toLocaleDateString([], { day: '2-digit', month: 'short' }) + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) },
    sevColor (s) { return { CRITICAL: 'var(--crit)', HIGH: '#f97316', MEDIUM: 'var(--warn)', LOW: 'var(--info)' }[s] || 'var(--unk)' }
  }
}
</script>

<style>
.hsx-top { display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; flex-wrap: wrap; }
.hsx-x { display: flex; justify-content: space-between; font-size: 11px; padding-left: 48px; margin-top: 2px; }
.hsx-bar { margin-bottom: 10px; }
.hsx-bar-t { display: flex; justify-content: space-between; font-size: 13px; margin-bottom: 4px; }
.hsx-bar-b { height: 8px; border-radius: 4px; background: var(--border); overflow: hidden; }
.hsx-bar-b i { display: block; height: 100%; border-radius: 4px; }
.cmx-chart { display: grid; grid-template-columns: 42px 1fr; gap: 6px; }
.cmx-y { display: flex; flex-direction: column; justify-content: space-between; font-size: 10.5px; text-align: right; height: 170px; }
</style>
