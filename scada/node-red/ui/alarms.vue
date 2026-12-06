<template>
  <div class="vx">
    <div class="vx-h1">Alarms & Events</div>
    <p class="vx-sub">Alarms are raised automatically when a vehicle reports a safety event and clear when it ends. <b>CRITICAL</b> alarms (crash, rollover, gateway offline) stay until an operator acknowledges them. Every alarm is stored in the SQLite historian; see History & Reports for older records.</p>

    <div class="vx-grid">
      <div v-for="k in counters" :key="k.t" class="vx-card vx-kpi c3" :style="{ '--kc': k.c }">
        <div class="vx-kpi-ic"><v-icon :icon="k.i" size="28"></v-icon></div>
        <div class="vx-kpi-main"><div class="vx-kpi-t">{{ k.t }}</div><div class="vx-kpi-v vx-num">{{ k.v }}</div><div class="vx-kpi-s">{{ k.s }}</div></div>
      </div>
    </div>

    <div class="vx-card" style="margin-top:16px">
      <div class="vx-card-h"><v-icon icon="mdi-bell-alert-outline"></v-icon>Active alarms
        <div class="vx-right">
          <div class="vx-seg"><button v-for="f in filters" :key="f" :class="{ on: filter === f }" @click="filter = f">{{ f }}</button></div>
          <button class="vx-btn sm primary" :disabled="!unacked || simOn" :title="simOn ? 'Turn simulation off to acknowledge real alarms' : ''" @click="ackAll"><v-icon icon="mdi-check-all" size="16"></v-icon>Acknowledge all</button>
        </div>
      </div>
      <div class="vx-card-b vx-scroll">
        <div v-if="!m" class="vx-skel" style="height:80px"></div>
        <div v-else-if="!shown.length" class="vx-empty"><v-icon icon="mdi-shield-check-outline" size="34"></v-icon>{{ filter === 'All' ? 'No active alarms.' : 'No active ' + filter.toLowerCase() + ' alarms.' }}</div>
        <table v-else class="vx-table">
          <tr><th>Time</th><th>Severity</th><th>Vehicle</th><th>Event</th><th>Location</th><th>State</th><th></th></tr>
          <tr v-for="a in shown" :key="a.ts + a.key">
            <td class="vx-num">{{ clock(a.ts) }}</td>
            <td><span class="vx-badge" :class="'s-' + sevCls(a.sev)">{{ a.sev }}</span></td>
            <td>{{ a.who }}</td>
            <td><b>{{ a.title }}</b></td>
            <td class="vx-faint vx-num" style="font-size:12px">{{ a.lat || a.lon ? a.lat.toFixed(5) + ', ' + a.lon.toFixed(5) : '—' }}</td>
            <td><span :class="a.cleared ? 'vx-faint' : 't-crit'">{{ a.cleared ? 'Cleared' : 'Active' }}</span><span class="vx-faint">{{ a.acked ? ' · acknowledged' : '' }}</span></td>
            <td style="text-align:right"><button v-if="!a.acked" class="vx-btn sm" :disabled="simOn" @click="ack(a)"><v-icon icon="mdi-check" size="15"></v-icon>Acknowledge</button></td>
          </tr>
        </table>
      </div>
    </div>

    <div class="vx-card" style="margin-top:16px">
      <div class="vx-card-h"><v-icon icon="mdi-format-list-bulleted"></v-icon>Event log <div class="vx-right vx-faint">last {{ events.length }} events since SCADA start</div></div>
      <div class="vx-card-b">
        <div v-if="!events.length" class="vx-empty"><v-icon icon="mdi-bell-check-outline" size="30"></v-icon>No events yet.</div>
        <div v-for="(e, i) in events" :key="i" class="vx-ev" :class="['e-' + e.sev.toLowerCase(), { cleared: e.cleared }]">
          <v-icon class="vx-ev-ic" :class="'t-' + sevCls(e.sev)" :icon="e.cleared ? 'mdi-check-circle-outline' : (e.sev === 'LOW' ? 'mdi-information-outline' : 'mdi-alert')" size="19"></v-icon>
          <div><div class="vx-ev-t">{{ e.cleared ? 'Cleared: ' : '' }}{{ e.title }}</div><div class="vx-ev-d">{{ e.who }} · {{ e.sev }}</div></div>
          <span class="vx-ev-time">{{ clock(e.ts) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
export default {
  mixins: [V2V_SHARED],
  data () { return { filter: 'All', filters: ['All', 'Critical', 'High', 'Medium', 'Low'] } },
  computed: {
    list () { return (this.m && this.m.alarms.list) || [] },
    shown () { return this.filter === 'All' ? this.list : this.list.filter((a) => a.sev === this.filter.toUpperCase()) },
    unacked () { return this.list.filter((a) => !a.acked).length },
    events () { return (this.m && this.m.events) || [] },
    counters () {
      const n = (s) => this.list.filter((a) => a.sev === s && !a.cleared).length
      return [
        { t: 'Critical', v: n('CRITICAL'), s: 'crash, rollover, gateway', i: 'mdi-alarm-light-outline', c: 'var(--crit)' },
        { t: 'High', v: n('HIGH'), s: 'critical collision warning', i: 'mdi-car-brake-alert', c: '#f97316' },
        { t: 'Medium', v: n('MEDIUM'), s: 'braking, hazard, link lost', i: 'mdi-alert-outline', c: 'var(--warn)' },
        { t: 'Awaiting acknowledgement', v: this.unacked, s: 'operator action needed', i: 'mdi-account-check-outline', c: 'var(--accent)' }
      ]
    }
  },
  methods: {
    // simulated alarms are not in the flow: never acknowledge real ones from the simulation view
    ack (a) { if (this.simOn) return; this.send({ topic: 'ack_one', payload: { ts: a.ts, key: a.key } }) },
    ackAll () { if (this.simOn) return; this.send({ topic: 'ack_all', payload: true }) }
  }
}
</script>
