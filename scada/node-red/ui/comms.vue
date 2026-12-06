<template>
  <div class="vx">
    <div class="vx-h1">Communication</div>
    <p class="vx-sub">The direct vehicle-to-vehicle radio link: 2.4 GHz LoRa (SX1281), each vehicle broadcasting 5 status messages per second plus instant event alerts. Counters come from the gateway OBU. Charts show live samples recorded since the SCADA started; long-term data is in History & Reports.</p>

    <div v-if="m && !online" class="vx-banner crit"><v-icon icon="mdi-lan-disconnect"></v-icon><div><b>Gateway not connected.</b> Values are the last known data.</div></div>

    <div class="vx-card cmx-link" style="margin-bottom:16px">
      <div class="vx-card-h"><v-icon icon="mdi-access-point-network"></v-icon>Vehicle-to-vehicle link
        <div class="vx-right"><span v-if="link" class="vx-muted">Vehicle {{ link.a }} ↔ Vehicle {{ link.b }}</span></div></div>
      <div class="vx-card-b">
        <div v-if="!link" class="vx-empty"><v-icon icon="mdi-access-point-network-off" size="30"></v-icon>{{ online ? 'No second vehicle heard by the gateway.' : 'Gateway not connected.' }}</div>
        <div v-else class="cmx-lk">
          <div><div class="cmx-lk-l"><span class="vx-tip" data-tip="Calculated by the gateway OBU from both GPS positions.">Distance</span></div>
            <div class="cmx-lk-v vx-num">{{ fx(link.distance, 1) }}<small>m</small></div></div>
          <div><div class="cmx-lk-l"><span class="vx-tip" data-tip="Time to collision at the current closing speed, computed by the gateway OBU. Shown only while closing in.">Time to collision</span></div>
            <div class="cmx-lk-v cmx-ttc vx-num" :class="['', 't-warn', 't-crit'][link.warn]">{{ link.ttc === null ? '—' : fx(link.ttc, 1) }}<small v-if="link.ttc !== null">s</small></div>
            <div class="vx-faint" style="font-size:12px">{{ link.ttc === null ? 'not closing in' : 'at current closing speed' }}</div></div>
          <div><div class="cmx-lk-l">Warning</div>
            <div class="cmx-warn" :class="['w0', 'w1', 'w2'][link.warn]">{{ ['SAFE', 'CAUTION', 'CRITICAL'][link.warn] }}</div></div>
          <div><div class="cmx-lk-l"><span class="vx-tip" data-tip="Half of the last PING round trip.">Latency (RTT/2)</span></div>
            <div class="cmx-lk-v vx-num" style="font-size:30px">{{ gw && gw.rttMs ? fx(gw.rttMs / 2, 1) : '—' }}<small v-if="gw && gw.rttMs">ms</small></div></div>
        </div>
      </div>
    </div>

    <div class="vx-grid">
      <div v-for="k in kpis" :key="k.t" class="vx-card vx-kpi c3" :style="{ '--kc': k.c }">
        <div class="vx-kpi-ic"><v-icon :icon="k.i" size="26"></v-icon></div>
        <div class="vx-kpi-main">
          <div class="vx-kpi-t"><span class="vx-tip" :data-tip="k.tip">{{ k.t }}</span></div>
          <div class="vx-kpi-v vx-num">{{ k.v }}<small>{{ k.u }}</small></div>
          <div class="vx-kpi-s">{{ k.s }}</div>
        </div>
      </div>
    </div>

    <div class="vx-grid" style="margin-top:16px">
      <div v-for="c in charts" :key="c.k" class="vx-card c6">
        <div class="vx-card-h"><v-icon :icon="c.i"></v-icon>{{ c.t }}<div class="vx-right vx-faint">{{ span }}</div></div>
        <div class="vx-card-b">
          <div v-if="!c.ok" class="vx-empty" style="height:180px"><v-icon icon="mdi-chart-line" size="30"></v-icon>{{ c.empty }}</div>
          <template v-else>
            <div class="cmx-chart">
              <div class="cmx-y vx-faint vx-num"><span>{{ c.hi }}</span><span>{{ c.mid }}</span><span>{{ c.lo }}</span></div>
              <svg viewBox="0 0 600 170" preserveAspectRatio="none" class="vx-chart" style="height:170px">
                <line v-for="y in [1, 85, 169]" :key="y" class="gl" x1="0" x2="600" :y1="y" :y2="y"></line>
                <path v-for="s in c.series" :key="s.n" :d="s.d" fill="none" :stroke="s.col" stroke-width="2.2" vector-effect="non-scaling-stroke"></path>
              </svg>
            </div>
            <div class="vx-legend" style="margin-top:8px"><span v-for="s in c.series" :key="s.n"><i :style="{ background: s.col }"></i>{{ s.n }}</span></div>
          </template>
        </div>
      </div>
    </div>

    <div class="vx-grid" style="margin-top:16px">
      <div class="vx-card c6">
        <div class="vx-card-h"><v-icon icon="mdi-timer-outline"></v-icon>Latency test</div>
        <div class="vx-card-b">
          <p class="vx-muted" style="margin:0 0 12px;font-size:13.5px">Ping makes the gateway send a PING over the radio; the other vehicle answers with a PONG. One-way latency is estimated as half the round trip.</p>
          <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">
            <button class="vx-btn primary" :disabled="!canSend" @click="ping"><v-icon icon="mdi-radar" size="18"></v-icon>Send ping</button>
            <div><div class="vx-faint" style="font-size:12px">Last round trip</div><b class="vx-num" style="font-size:20px">{{ gw && gw.rttMs ? gw.rttMs + ' ms' : 'not measured' }}</b></div>
            <div><div class="vx-faint" style="font-size:12px">One-way estimate</div><b class="vx-num" style="font-size:20px">{{ gw && gw.rttMs ? fx(gw.rttMs / 2, 1, ' ms') : '—' }}</b></div>
          </div>
          <div v-if="pinged" class="vx-faint" style="font-size:12px;margin-top:8px">Ping sent at {{ clock(pinged) }}.</div>
        </div>
      </div>
      <div class="vx-card c6">
        <div class="vx-card-h"><v-icon icon="mdi-radio-tower"></v-icon>Radio configuration <div class="vx-right vx-faint">from firmware config.h</div></div>
        <div class="vx-card-b">
          <div class="vx-kv">
            <div>Band / chip</div><div>2.4 GHz ISM · Semtech SX1281 (E28-2G4M20SX)</div>
            <div>Frequency</div><div>{{ cfg.RF_FREQ_MHZ }} MHz</div>
            <div>Bandwidth · spreading factor</div><div>{{ cfg.RF_BW_KHZ }} kHz · SF{{ cfg.RF_SF }}</div>
            <div>Status message period</div><div>{{ cfg.BSM_PERIOD_MS }} ms (+ up to {{ cfg.BSM_JITTER_MS }} ms jitter)</div>
            <div>Event copies</div><div>{{ cfg.EVENT_COPIES }} per event</div>
            <div><span class="vx-tip" data-tip="A neighbour is dropped when nothing is heard from it for this long.">Neighbour timeout</span></div><div>{{ cfg.NEIGHBOR_TIMEOUT_MS }} ms</div>
            <div>Vehicles in range</div><div>{{ gw ? gw.neighbors : '—' }}</div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  data () { return { pinged: 0, cfg: V2V_CONFIG } },
  computed: {
    gw () { return this.m && this.m.gateway },
    link () { return this.m && this.m.link },
    span () {
      if (!this.h || this.h.t.length < 2) return 'live'
      const s = Math.round((this.h.t[this.h.t.length - 1] - this.h.t[0]) / 1000)
      return 'last ' + (s < 120 ? s + ' s' : Math.round(s / 60) + ' min') + ' (live)'
    },
    kpis () {
      const g = this.gw; const l = this.link
      const crcRate = g && (g.rx + g.crc) ? (g.crc / (g.rx + g.crc) * 100) : null
      return [
        { t: 'Packets transmitted', v: g ? g.tx : '—', u: '', s: 'by the gateway OBU', i: 'mdi-upload-network-outline', c: '#38bdf8', tip: 'TX_TOTAL counter of the gateway. It is a 16-bit counter and wraps at 65 535.' },
        { t: 'Packets received', v: g ? g.rx : '—', u: '', s: 'valid packets', i: 'mdi-download-network-outline', c: 'var(--ok)', tip: 'RX_TOTAL: packets that passed CRC and freshness checks (16-bit, wraps at 65 535).' },
        { t: 'Packet delivery ratio', v: l ? this.fx(l.pdr, 1) : '—', u: l ? '%' : '', s: l ? 'Vehicle ' + l.b + ' → gateway' : 'no link', i: 'mdi-check-network-outline', c: 'var(--accent)', tip: 'Share of the other vehicle\'s expected messages that arrived.' },
        { t: 'Packet loss', v: l ? this.fx(100 - l.pdr, 1) : '—', u: l ? '%' : '', s: '100 % − PDR', i: 'mdi-close-network-outline', c: 'var(--warn)', tip: 'Messages expected but not received.' },
        { t: 'Latency', v: g && g.rttMs ? this.fx(g.rttMs / 2, 1) : '—', u: g && g.rttMs ? 'ms' : '', s: g && g.rttMs ? 'one way, last ping' : 'press Send ping', i: 'mdi-timer-outline', c: '#b48cf2', tip: 'Half of the last PING round-trip time.' },
        { t: 'RSSI', v: l ? l.rssi : '—', u: l ? 'dBm' : '', s: 'last packet', i: 'mdi-signal', c: 'var(--cyan)', tip: 'Received signal strength. Closer to 0 is stronger.' },
        { t: 'SNR', v: l ? this.fx(l.snr, 1) : '—', u: l ? 'dB' : '', s: 'last packet', i: 'mdi-sine-wave', c: '#14b8a6', tip: 'Signal-to-noise ratio. LoRa can still decode below 0 dB.' },
        { t: 'CRC errors', v: g ? g.crc : '—', u: '', s: crcRate === null ? '—' : this.fx(crcRate, 2) + ' % of packets', i: 'mdi-alert-octagon-outline', c: 'var(--crit)', tip: 'Packets dropped because their CRC-16 did not match (corrupted on air).' }
      ]
    },
    charts () {
      const h = this.h
      const ok = (arrs) => h && arrs.some((a) => a && a.filter((x) => x !== null).length > 1)
      const build = (k, t, i, series, fixed, empty, d = 0) => {
        if (!ok(series.map((s) => s.a))) return { k, t, i, ok: false, empty }
        const [lo, hi] = fixed || this.range(series.map((s) => s.a), 0.12)
        return { k, t, i, ok: true, hi: this.fx(hi, d), mid: this.fx((hi + lo) / 2, d), lo: this.fx(lo, d), series: series.map((s) => ({ n: s.n, col: s.col, d: this.spark(s.a, 600, 168, lo, hi) })) }
      }
      if (!h) return []
      const rmax = Math.max(8, ...h.txr.filter((x) => x !== null), ...h.rxr.filter((x) => x !== null)) * 1.15
      return [
        build('rate', 'Packet rate (packets / s)', 'mdi-swap-vertical', [{ n: 'Transmitted', col: '#38bdf8', a: h.txr }, { n: 'Received', col: '#22c55e', a: h.rxr }], [0, rmax], 'Waiting for two samples…'),
        build('pdr', 'Packet delivery ratio (%)', 'mdi-check-network-outline', [{ n: 'PDR', col: '#2b6cc4', a: h.pdr }], [Math.min(80, ...h.pdr.filter((x) => x !== null)), 100], 'No link samples yet.'),
        build('sig', 'Signal strength (RSSI, dBm)', 'mdi-signal', [{ n: 'RSSI', col: '#6aa8d8', a: h.rssi }], null, 'No link samples yet.'),
        build('snr', 'Signal-to-noise ratio (dB)', 'mdi-sine-wave', [{ n: 'SNR', col: '#14b8a6', a: h.snr }], null, 'No link samples yet.', 1)
      ]
    }
  },
  methods: {
    ping () { if (!this.canSend) return; this.send({ topic: 'ui_cmd', payload: { name: 'ping', target: 0 } }); this.pinged = Date.now() }
  }
}
</script>

<style>
.cmx-lk { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 18px; align-items: center; }
@media (max-width: 900px) { .cmx-lk { grid-template-columns: 1fr 1fr; } }
.cmx-lk-l { font-size: 12px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); font-weight: 700; margin-bottom: 4px; }
.cmx-lk-v { font-size: 38px; font-weight: 800; line-height: 1.05; }
.cmx-lk-v small { font-size: 15px; color: var(--muted); margin-left: 4px; font-weight: 600; }
.cmx-ttc { font-size: 56px; }
.cmx-warn { display: inline-block; font-size: 22px; font-weight: 850; letter-spacing: .06em; color: #fff; padding: 8px 18px; border-radius: 12px; }
.cmx-warn.w0 { background: var(--ok); } .cmx-warn.w1 { background: var(--warn); } .cmx-warn.w2 { background: var(--crit); animation: vx-sosp 1s infinite; }
.cmx-chart { display: grid; grid-template-columns: 42px 1fr; gap: 6px; }
.cmx-y { display: flex; flex-direction: column; justify-content: space-between; font-size: 10.5px; text-align: right; height: 170px; }
</style>
