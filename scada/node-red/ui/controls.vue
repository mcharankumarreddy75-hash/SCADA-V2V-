<template>
  <div class="vx">
    <div class="vx-h1">System Controls</div>
    <p class="vx-sub">Commands go from SCADA to the gateway (OBU #2) over Modbus. The gateway broadcasts each command over the V2V radio {{ cfg.EVENT_COPIES }} times; vehicles act on it and reply with an acknowledgement (ACK).</p>

    <div v-if="m && !online" class="vx-banner crit"><v-icon icon="mdi-lan-disconnect"></v-icon><div><b>Gateway not connected.</b> Commands cannot be sent until the gateway answers again.</div></div>

    <div class="vx-grid">
      <div class="vx-card c8">
        <div class="vx-card-h"><v-icon icon="mdi-target"></v-icon>1 · Choose the target</div>
        <div class="vx-card-b">
          <div class="vx-seg ctx-target">
            <button :class="{ on: target === 0 }" @click="target = 0"><v-icon icon="mdi-car-multiple" size="16"></v-icon> All vehicles</button>
            <button v-for="id in ids" :key="id" :class="{ on: target === id }" @click="target = id"><v-icon icon="mdi-car-side" size="16"></v-icon> Vehicle {{ id }}</button>
          </div>
        </div>
        <div class="vx-card-h" style="padding-top:6px"><v-icon icon="mdi-gesture-tap-button"></v-icon>2 · Send a command</div>
        <div class="vx-card-b ctx-cmds">
          <div v-for="c in cmds" :key="c.k" class="ctx-cmd" :style="{ '--cc': c.c }">
            <div class="ctx-cmd-ic"><v-icon :icon="c.i" size="26"></v-icon></div>
            <div class="ctx-cmd-b">
              <div class="ctx-cmd-t">{{ c.t }}</div>
              <div class="ctx-cmd-d">{{ c.d }}</div>
            </div>
            <template v-if="confirm === c.k">
              <button class="vx-btn sm danger" :disabled="!canSend" @click="send1(c.k)">Confirm</button>
              <button class="vx-btn sm" @click="confirm = ''">Cancel</button>
            </template>
            <button v-else class="vx-btn" :disabled="!canSend" @click="c.confirm ? confirm = c.k : send1(c.k)">Send</button>
          </div>
          <div class="ctx-cmd" style="--cc:#b48cf2">
            <div class="ctx-cmd-ic"><v-icon icon="mdi-car-speed-limiter" size="26"></v-icon></div>
            <div class="ctx-cmd-b">
              <div class="ctx-cmd-t">Speed advisory</div>
              <div class="ctx-cmd-d">A vehicle faster than the limit gets a 3 s caution alert (beeps + yellow LED); a slower one beeps once.</div>
            </div>
            <input class="vx-input" type="number" min="5" max="200" v-model.number="speed" style="width:86px" aria-label="Speed limit in km/h"><span class="vx-muted">km/h</span>
            <button class="vx-btn" :disabled="!canSend || !validSpeed" @click="send1('advisory')">Send</button>
          </div>
        </div>
      </div>

      <div class="vx-card c4">
        <div class="vx-card-h"><v-icon icon="mdi-clipboard-text-clock-outline"></v-icon>Command log</div>
        <div class="vx-card-b">
          <div class="vx-kv" style="margin-bottom:12px">
            <div><span class="vx-tip" data-tip="ACK packets received by the gateway from vehicles (CMD_ACK_COUNT register). It rises when a vehicle confirms a command.">ACKs received</span></div><div class="vx-num">{{ gw ? gw.acks : '—' }}</div>
            <div>Last ping round trip</div><div class="vx-num">{{ gw && gw.rttMs ? gw.rttMs + ' ms' : '—' }}</div>
          </div>
          <div v-if="!log.length" class="vx-empty"><v-icon icon="mdi-send-clock-outline" size="28"></v-icon>No commands sent from this screen yet.</div>
          <div v-for="(l, i) in log" :key="i" class="vx-ev" :class="l.ok === false ? 'e-critical' : (l.ok ? 'e-low' : '')">
            <v-icon class="vx-ev-ic" :icon="l.ok === false ? 'mdi-close-circle' : (l.ok ? 'mdi-check-circle' : 'mdi-timer-sand')" :class="l.ok === false ? 't-crit' : (l.ok ? 't-ok' : 't-unk')" size="18"></v-icon>
            <div style="min-width:0"><div class="vx-ev-t">{{ l.t }}</div><div class="vx-ev-d">{{ l.d }}</div></div>
            <span class="vx-ev-time">{{ clock(l.ts) }}</span>
          </div>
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
      cfg: V2V_CONFIG, target: 0, speed: 50, confirm: '', log: [],
      cmds: [
        { k: 'hazard', t: 'Hazard alert', d: 'Warns drivers of a danger ahead: 2 beeps and the yellow LED flashes for 3 s.', i: 'mdi-alert', c: 'var(--warn)' },
        { k: 'clearsos', t: 'Clear SOS', d: 'Ends the SOS state after a crash or rollover has been dealt with (same as holding the vehicle button 3 s).', i: 'mdi-lifebuoy', c: 'var(--crit)', confirm: true },
        { k: 'buzzer', t: 'Buzzer test', d: 'Sounds the vehicle buzzer for 2 s to check that it hears SCADA.', i: 'mdi-volume-high', c: 'var(--accent)' },
        { k: 'ping', t: 'Ping (latency test)', d: 'Measures the radio round-trip time; the result shows on the Communication page.', i: 'mdi-radar', c: 'var(--cyan)' }
      ]
    }
  },
  computed: {
    gw () { return this.m && this.m.gateway },
    ids () { const s = new Set([1, 2]); this.vs.forEach((v) => s.add(v.id)); return [...s].sort() },
    validSpeed () { return Number.isInteger(this.speed) && this.speed >= 5 && this.speed <= 200 }
  },
  methods: {
    send1 (name) {
      this.confirm = ''
      if (!this.canSend) return   // link lost or simulation switched on after the Send/Confirm was armed
      const names = { hazard: 'Hazard alert', clearsos: 'Clear SOS', buzzer: 'Buzzer test', ping: 'Ping', advisory: 'Speed advisory ' + this.speed + ' km/h' }
      this.send({ topic: 'ui_cmd', payload: { name, target: this.target, speed: this.speed } })
      this.log.unshift({ ts: Date.now(), t: names[name], d: 'to ' + (this.target ? 'Vehicle ' + this.target : 'all vehicles') + ' · waiting for the gateway', ok: null })
      this.log = this.log.slice(0, 12)
    },
    onMsg (x) {
      if (x.topic !== 'cmdResult') return
      const p = this.log.find((l) => l.ok === null)
      if (p) { p.ok = x.ok; p.d = x.payload }
      else this.log.unshift({ ts: Date.now(), t: x.ok ? 'Command sent' : 'Command failed', d: x.payload, ok: x.ok })
    }
  }
}
</script>

<style>
.ctx-target button { display: inline-flex; align-items: center; gap: 6px; padding: 8px 16px; }
.ctx-cmds { display: grid; gap: 10px; }
.ctx-cmd { display: flex; align-items: center; gap: 14px; padding: 12px 14px; border-radius: 12px; background: var(--panel2); border: 1px solid var(--border); flex-wrap: wrap; }
.ctx-cmd-ic { width: 46px; height: 46px; border-radius: 12px; display: grid; place-items: center; color: var(--cc); background: color-mix(in srgb, var(--cc) 15%, transparent); flex: none; }
.ctx-cmd-b { flex: 1; min-width: 200px; }
.ctx-cmd-t { font-weight: 700; font-size: 14.5px; }
.ctx-cmd-d { color: var(--muted); font-size: 13px; margin-top: 2px; }
</style>
