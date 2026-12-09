<template>
  <div class="vx stx">
    <div class="vx-h1">Settings</div>
    <p class="vx-sub" v-if="isOwner">Your account, your vehicle and how this dashboard looks. Account changes are saved on the SCADA server; display preferences are saved in this browser.</p>
    <p class="vx-sub" v-else>Display preferences are saved in this browser. System and safety settings are read-only here: they come from the SCADA start-up configuration and the OBU firmware.</p>

    <!-- ================= account (vehicle owners) ================= -->
    <template v-if="isOwner">
      <div class="vx-card pfx-head">
        <span class="pfx-av" aria-hidden="true">{{ initials }}</span>
        <div style="min-width:0;flex:1">
          <div class="pfx-name">{{ me.name }}</div>
          <div class="vx-muted">{{ me.vehicle }} · OBU unit {{ me.obuId }} · member since {{ since }}</div>
        </div>
        <span class="vx-badge" :class="mineOnline ? 's-ok' : 's-unk'">{{ mineOnline ? 'Vehicle online' : 'Vehicle not reporting' }}</span>
      </div>

      <h2 class="stx-sec">Account</h2>
      <div class="vx-grid">
        <!-- personal details -->
        <form class="vx-card c6" @submit.prevent="saveDetails" novalidate>
          <div class="vx-card-h"><v-icon icon="mdi-account-outline"></v-icon>Personal details</div>
          <div class="vx-card-b">
            <div class="pfx-f"><label for="pfName">Full name</label>
              <input id="pfName" name="name" v-model="f.name" class="vx-input" autocomplete="name" maxlength="60" v-bind="fa('details', 'name')"></div>
            <div class="pfx-two">
              <div class="pfx-f"><label for="pfMobile">Mobile number <small>· login ID</small></label>
                <input id="pfMobile" :value="'+91 ' + me.mobile" class="vx-input" readonly aria-describedby="pfMobileHint"></div>
              <div class="pfx-f"><label for="pfEmail">Email <small>· optional</small></label>
                <input id="pfEmail" name="email" v-model="f.email" class="vx-input" type="email" autocomplete="email" maxlength="254" spellcheck="false" placeholder="name@example.com…" v-bind="fa('details', 'email')"></div>
            </div>
            <p id="pfMobileHint" class="pfx-hint" style="margin-top:-8px">The mobile number is your login ID and cannot be changed here.</p>
            <div class="pfx-two">
              <div class="pfx-f"><label for="pfDob">Date of birth <small>· optional</small></label>
                <input id="pfDob" name="dob" v-model="f.dob" class="vx-input" type="date" autocomplete="bday" :max="dobMax" min="1916-01-01" v-bind="fa('details', 'dob')"></div>
              <div class="pfx-f"><label for="pfLic">Driving licence no. <small>· optional</small></label>
                <input id="pfLic" name="licence" v-model="f.licence" class="vx-input" autocomplete="off" maxlength="20" spellcheck="false" placeholder="KA01 20110012345…" style="text-transform:uppercase" v-bind="fa('details', 'licence')"></div>
            </div>
            <div class="pfx-f"><label for="pfAddr">Address <small>· optional</small></label>
              <textarea id="pfAddr" name="address" v-model="f.address" class="vx-input" rows="2" autocomplete="street-address" :maxlength="ADDR_MAX" v-bind="fa('details', 'address')"></textarea>
              <div class="pfx-count vx-num" aria-hidden="true">{{ f.address.length }}/{{ ADDR_MAX }}</div></div>
            <p v-if="err.form === 'details'" id="errDetails" class="pfx-err" role="alert">{{ err.text }}</p>
            <p v-if="done === 'details'" class="pfx-ok" role="status">Personal details saved.</p>
            <div class="pfx-act"><button type="submit" class="vx-btn primary" :disabled="busy === 'details' || !detailsChanged">{{ busy === 'details' ? 'Saving…' : 'Save details' }}</button>
              <button type="button" class="vx-btn" :disabled="!detailsChanged" @click="resetDetails">Cancel</button></div>
          </div>
        </form>

        <!-- emergency contacts + medical -->
        <form class="vx-card c6" @submit.prevent="saveContacts" novalidate>
          <div class="vx-card-h"><v-icon icon="mdi-account-heart-outline"></v-icon>Emergency contacts</div>
          <div class="vx-card-b">
            <p class="pfx-hint" style="margin-top:0">On a crash or rollover of your vehicle, these numbers get an in-app SOS message with your location (Family SOS inbox on the start page). No SMS is sent.</p>
            <fieldset v-for="i in [1, 2]" :key="i" class="pfx-contact">
              <legend>Contact {{ i }} <small v-if="i === 1">· required</small><small v-else>· optional</small>
                <button v-if="i === 2 && c.family2" type="button" class="vx-link pfx-rm" @click="clearContact2">Remove</button></legend>
              <div class="pfx-three">
                <div class="pfx-f"><label :for="'cN' + i">Name</label>
                  <input :id="'cN' + i" :name="'family' + i + 'Name'" v-model="c['family' + i + 'Name']" class="vx-input" autocomplete="off" maxlength="60" placeholder="e.g. Lakshmi…" v-bind="fa('contacts', 'family' + i + 'Name')"></div>
                <div class="pfx-f"><label :for="'cR' + i">Relation</label>
                  <select :id="'cR' + i" :name="'family' + i + 'Rel'" v-model="c['family' + i + 'Rel']" class="vx-select" v-bind="fa('contacts', 'family' + i + 'Rel')">
                    <option value="">Choose…</option>
                    <option v-for="r in RELATIONS" :key="r" :value="r">{{ r }}</option>
                  </select></div>
                <div class="pfx-f"><label :for="'cM' + i">Mobile number</label>
                  <div class="pfx-pre"><span aria-hidden="true">+91</span>
                    <input :id="'cM' + i" :name="'family' + i" v-model="c['family' + i]" class="vx-input" type="tel" inputmode="numeric" autocomplete="off" maxlength="14" placeholder="98765 43210…" v-bind="fa('contacts', 'family' + i)"></div></div>
              </div>
            </fieldset>
            <div class="pfx-sub">Medical information</div>
            <p class="pfx-hint">Helps responders after an accident. Stored on the SCADA server with your account.</p>
            <div class="pfx-two pfx-med">
              <div class="pfx-f"><label for="cBlood">Blood group</label>
                <select id="cBlood" name="bloodGroup" v-model="c.bloodGroup" class="vx-select" v-bind="fa('contacts', 'bloodGroup')">
                  <option value="">Not set</option>
                  <option v-for="g in BLOOD_GROUPS" :key="g" :value="g">{{ g }}</option>
                </select></div>
              <div class="pfx-f"><label for="cMed">Allergies, conditions, medicines <small>· optional</small></label>
                <textarea id="cMed" name="medical" v-model="c.medical" class="vx-input" rows="2" autocomplete="off" :maxlength="MED_MAX" placeholder="e.g. Diabetic; allergic to penicillin…" v-bind="fa('contacts', 'medical')"></textarea>
                <div class="pfx-count vx-num" aria-hidden="true">{{ c.medical.length }}/{{ MED_MAX }}</div></div>
            </div>
            <p v-if="err.form === 'contacts'" id="errContacts" class="pfx-err" role="alert">{{ err.text }}</p>
            <p v-if="done === 'contacts'" class="pfx-ok" role="status">Emergency contacts saved.</p>
            <div class="pfx-act"><button type="submit" class="vx-btn primary" :disabled="busy === 'contacts' || !contactsChanged">{{ busy === 'contacts' ? 'Saving…' : 'Save contacts' }}</button>
              <button type="button" class="vx-btn" :disabled="!contactsChanged" @click="resetContacts">Cancel</button></div>
          </div>
        </form>

        <!-- vehicle -->
        <div class="vx-card c6">
          <div class="vx-card-h"><v-icon icon="mdi-car-outline"></v-icon>My vehicle</div>
          <div class="vx-card-b">
            <div class="vx-kv">
              <div>Vehicle number</div><div>{{ me.vehicle }}</div>
              <div>On-board unit</div><div>Unit {{ me.obuId }}{{ mine && mine.isGateway ? ' · SCADA gateway' : '' }}</div>
              <div>Status</div><div><span class="vx-badge" :class="mineOnline ? 's-ok' : 's-unk'">{{ mineOnline ? 'Online' : 'Not reporting' }}</span></div>
              <div>GPS</div><div>{{ mine ? (mine.gpsValid ? 'Fix · ' + mine.sats + ' satellites' : 'No fix') : '—' }}</div>
              <div>Battery</div><div :class="mine && mine.lowBattery ? 't-crit' : ''">{{ mine ? mine.battery + ' %' + (mine.lowBattery ? ' · low' : '') : '—' }}</div>
              <div>Last update</div><div>{{ mine ? (mine.isGateway ? clock(mAt) : ago(mAt - mine.ageMs)) : '—' }}</div>
            </div>
            <p class="pfx-hint" style="margin-top:12px">The vehicle number and unit are fixed for this account. To move to another unit, delete this account and register again.</p>
          </div>
        </div>

        <!-- password -->
        <form class="vx-card c6" @submit.prevent="savePassword" novalidate>
          <div class="vx-card-h"><v-icon icon="mdi-lock-outline"></v-icon>Change password</div>
          <div class="vx-card-b">
            <input type="text" autocomplete="username" :value="me.mobile" hidden aria-hidden="true">
            <div class="pfx-f"><label for="pwCur">Current password</label>
              <input id="pwCur" name="current" v-model="pw.current" class="vx-input" :type="showPw ? 'text' : 'password'" autocomplete="current-password" v-bind="fa('password', 'current')"></div>
            <div class="pfx-two">
              <div class="pfx-f"><label for="pwNew">New password</label>
                <input id="pwNew" name="next" v-model="pw.next" class="vx-input" :type="showPw ? 'text' : 'password'" autocomplete="new-password" aria-describedby="pwHint" v-bind="fa('password', 'next')"></div>
              <div class="pfx-f"><label for="pwRep">Repeat new password</label>
                <input id="pwRep" name="repeat" v-model="pw.repeat" class="vx-input" :type="showPw ? 'text' : 'password'" autocomplete="new-password" v-bind="fa('password', 'repeat')"></div>
            </div>
            <div class="pfx-pwrow">
              <p id="pwHint" class="pfx-hint" style="margin:0">At least 8 characters. Your other devices will be signed out.</p>
              <label class="pfx-chk"><input type="checkbox" v-model="showPw"> Show passwords</label>
            </div>
            <div v-if="pw.next" class="pfx-meter" :data-s="pwStrength.level" aria-live="polite"><span class="pfx-meter-bar"><i></i></span>{{ pwStrength.label }}</div>
            <p v-if="err.form === 'password'" id="errPassword" class="pfx-err" role="alert">{{ err.text }}</p>
            <p v-if="done === 'password'" class="pfx-ok" role="status">Password changed.</p>
            <div class="pfx-act"><button type="submit" class="vx-btn primary" :disabled="busy === 'password'">{{ busy === 'password' ? 'Saving…' : 'Change password' }}</button></div>
          </div>
        </form>

        <!-- SOS history -->
        <div class="vx-card c12">
          <div class="vx-card-h"><v-icon icon="mdi-alarm-light-outline"></v-icon>Family SOS messages sent <div class="vx-right"><button class="vx-link" @click="loadSos">Refresh</button></div></div>
          <div class="vx-card-b">
            <div v-if="sos === null" class="vx-faint">Loading…</div>
            <div v-else-if="!sos.length" class="vx-empty" style="padding:16px"><v-icon icon="mdi-shield-check-outline" size="28"></v-icon>No SOS has been sent for your vehicle.</div>
            <table v-else class="vx-table">
              <thead><tr><th scope="col">Time</th><th scope="col">Alert</th><th scope="col">To</th><th scope="col">Status</th></tr></thead>
              <tbody><tr v-for="(x, i) in sos" :key="i">
                <td class="vx-num">{{ when(x.ts) }}</td>
                <td><span class="vx-badge s-crit">{{ x.alertType === 'ROLLOVER' ? 'Rollover' : 'Crash' }}</span></td>
                <td class="vx-num">{{ contactLabel(x.recipient) }}</td>
                <td>{{ x.read ? 'Seen' : 'Not seen yet' }}<a v-if="x.mapsUrl" :href="x.mapsUrl" target="_blank" rel="noopener noreferrer" style="margin-left:8px">map</a></td>
              </tr></tbody>
            </table>
          </div>
        </div>

        <!-- security -->
        <div class="vx-card c12">
          <div class="vx-card-h"><v-icon icon="mdi-shield-account-outline"></v-icon>Account &amp; security</div>
          <div class="vx-card-b">
            <div class="stx-row"><div><b>Sign out of other devices</b><div class="vx-faint">Ends every other session of this account.</div></div>
              <button class="vx-btn" :disabled="busy === 'all'" @click="logoutAll">{{ busy === 'all' ? 'Working…' : 'Sign out others' }}</button></div>
            <p v-if="done === 'all'" class="pfx-ok" role="status">Other devices are signed out.</p>
            <div class="stx-row"><div><b>Sign out</b><div class="vx-faint">Back to the start page.</div></div>
              <button class="vx-btn" @click="logoutHere">Sign out</button></div>
            <div class="pfx-danger">
              <div class="stx-row" style="border:0;padding:0"><div><b>Delete account</b><div class="vx-faint">Removes your profile, emergency contacts and SOS history, and frees OBU unit {{ me.obuId }}. This cannot be undone.</div></div>
                <button v-if="!delOpen" class="vx-btn danger" @click="delOpen = true">Delete…</button></div>
              <form v-if="delOpen" class="pfx-del" @submit.prevent="deleteAccount" novalidate>
                <label for="delPw">Enter your password to confirm</label>
                <div class="pfx-act" style="margin-top:6px">
                  <input id="delPw" v-model="delPw" class="vx-input" type="password" autocomplete="current-password" style="flex:1" v-bind="fa('del', 'password')">
                  <button type="submit" class="vx-btn danger" :disabled="!delPw || busy === 'del'">{{ busy === 'del' ? 'Deleting…' : 'Delete account' }}</button>
                  <button type="button" class="vx-btn" @click="delOpen = false; delPw = ''">Cancel</button>
                </div>
                <p v-if="err.form === 'del'" id="errDel" class="pfx-err" role="alert">{{ err.text }}</p>
              </form>
            </div>
          </div>
        </div>
      </div>

      <h2 class="stx-sec">App</h2>
    </template>

    <!-- ================= display + system (everyone) ================= -->
    <div class="vx-grid">
      <div class="vx-card c6">
        <div class="vx-card-h"><v-icon icon="mdi-palette-outline"></v-icon>Display <div class="vx-right vx-faint">this browser only</div></div>
        <div class="vx-card-b">
          <div class="stx-row"><div><b>Theme</b><div class="vx-faint">Dark suits a control room; light suits daylight and printing.</div></div>
            <div class="vx-seg" role="group" aria-label="Theme"><button :class="{ on: pref.theme === 'dark' }" :aria-pressed="pref.theme === 'dark'" @click="setPref('v2v-theme', 'dark')">Dark</button><button :class="{ on: pref.theme === 'light' }" :aria-pressed="pref.theme === 'light'" @click="setPref('v2v-theme', 'light')">Light</button></div></div>
          <div class="stx-row"><div><b>Compact sidebar</b><div class="vx-faint">Show icons only in the menu.</div></div>
            <button class="vx-switch" :class="{ on: pref.collapsed }" role="switch" :aria-checked="pref.collapsed" aria-label="Compact sidebar" @click="setPref('v2v-collapsed', pref.collapsed ? '0' : '1')"></button></div>
          <div class="stx-row"><div><b>Pop-up alarm notices</b><div class="vx-faint">Corner pop-ups for HIGH and CRITICAL alarms.</div></div>
            <button class="vx-switch" :class="{ on: pref.popups }" role="switch" :aria-checked="pref.popups" aria-label="Pop-up alarm notices" @click="setPref('v2v-popups', pref.popups ? 'off' : 'on')"></button></div>
          <div class="stx-row"><div><b>Warning sounds</b><div class="vx-faint">Beep in the Driver View when a warning starts.</div></div>
            <button class="vx-switch" :class="{ on: pref.sound }" role="switch" :aria-checked="pref.sound" aria-label="Warning sounds" @click="setPref('v2v-sound', pref.sound ? 'off' : 'on')"></button></div>
          <div class="stx-row"><div><b>Default map view</b><div class="vx-faint">Base layer for the Overview and Live Map.</div></div>
            <div class="vx-seg" role="group" aria-label="Default map view"><button v-for="l in ['Satellite', 'Streets', 'Dark']" :key="l" :class="{ on: pref.map === l }" :aria-pressed="pref.map === l" @click="setPref('v2v-maplayer', l)">{{ l }}</button></div></div>
          <div v-if="!isOwner" class="stx-row"><div><b>Driver View vehicle</b><div class="vx-faint">Which vehicle the Driver View shows.</div></div>
            <div class="vx-seg" role="group" aria-label="Driver View vehicle"><button v-for="id in [1, 2]" :key="id" :class="{ on: pref.driver === id }" :aria-pressed="pref.driver === id" @click="setPref('v2v-driver', String(id))">Vehicle {{ id }}</button></div></div>
        </div>
      </div>

      <div v-if="!isOwner" class="vx-card c6">
        <div class="vx-card-h"><v-icon icon="mdi-lan"></v-icon>Connection <div class="vx-right vx-faint">set when SCADA starts</div></div>
        <div class="vx-card-b">
          <div class="vx-kv">
            <div>Data source</div><div>Real gateway, OBU #2 (live hardware)</div>
            <div>Serial port</div><div>{{ m ? m.source.port + ' (Modbus RTU)' : '—' }}</div>
            <div>Serial settings</div><div>115200 baud, 8N1</div>
            <div>Modbus slave ID</div><div>1</div>
            <div>Polling</div><div>registers 0–109 every 250 ms</div>
            <div>Command registers</div><div>100–103 (FC16)</div>
            <div>Historian</div><div>SQLite, scada/historian/v2v.db</div>
            <div>Gateway firmware</div><div>{{ m && m.gateway ? 'v' + (m.gateway.fw / 100).toFixed(2) : '—' }}</div>
          </div>
          <p class="vx-faint" style="font-size:12.5px;margin:10px 0 0">Start: <code>scada\start_scada.bat COMx</code> with the gateway's COM port.</p>
        </div>
      </div>

      <div class="vx-card" :class="isOwner ? 'c6' : 'c12'">
        <div class="vx-card-h"><v-icon icon="mdi-shield-car"></v-icon>Safety thresholds <div class="vx-right vx-faint">{{ isOwner ? 'set in the OBU firmware' : 'read from firmware/v2v_obu/config.h · change there and re-flash the OBUs' }}</div></div>
        <div class="vx-card-b stx-th">
          <div v-for="t in thresholds" :key="t.k" class="stx-th-i">
            <div class="vx-faint" style="font-size:12px">{{ t.f }}</div>
            <div class="stx-th-v vx-num">{{ t.v }}</div>
            <div style="font-size:12.5px">{{ t.d }}</div>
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
      cfg: V2V_CONFIG,
      pref: { theme: 'light', collapsed: false, popups: true, sound: false, map: 'Satellite', driver: 2 },
      RELATIONS: ['Mother', 'Father', 'Spouse', 'Son', 'Daughter', 'Brother', 'Sister', 'Relative', 'Friend', 'Other'],
      BLOOD_GROUPS: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'],
      ADDR_MAX: 200, MED_MAX: 200, MIN_AGE_Y: 16,
      f: { name: '', email: '', dob: '', licence: '', address: '' },
      c: { family1: '', family1Name: '', family1Rel: '', family2: '', family2Name: '', family2Rel: '', bloodGroup: '', medical: '' },
      showPw: false,
      pw: { current: '', next: '', repeat: '' },
      err: { form: '', field: '', text: '' },
      busy: '', done: '', sos: null, delOpen: false, delPw: ''
    }
  },
  mounted () {
    this.readPrefs()
    this.$_pf = () => this.readPrefs()
    window.addEventListener('v2v-prefs', this.$_pf)
    this.$_bu = (e) => { if (this.detailsChanged || this.contactsChanged) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', this.$_bu)
    if (this.me) this.resetForm()
    if (this.isOwner) this.loadSos()
  },
  unmounted () { window.removeEventListener('v2v-prefs', this.$_pf); window.removeEventListener('beforeunload', this.$_bu) },
  watch: {
    me (v, old) {
      const fresh = !old || old.role !== 'owner' || old.mobile !== v.mobile
      if (v && (fresh || !this.detailsChanged)) this.resetDetails()
      if (v && (fresh || !this.contactsChanged)) this.resetContacts()
      if (v && v.role === 'owner' && this.sos === null) this.loadSos()
    }
  },
  computed: {
    thresholds () {
      const c = this.cfg
      return [
        { k: 'c', f: 'Collision warning', v: c.TTC_CAUTION_S + ' s', d: 'Caution when time to collision is below this' },
        { k: 'cr', f: 'Collision warning', v: c.TTC_CRITICAL_S + ' s', d: 'Critical (brake now) below this' },
        { k: 'hb', f: 'Emergency braking', v: c.HARD_BRAKE_MS2 + ' m/s²', d: 'Deceleration for ' + c.HARD_BRAKE_TIME_MS + ' ms triggers a brake alert' },
        { k: 'cg', f: 'Crash detection', v: c.CRASH_G + ' g', d: 'Impact that starts an SOS' },
        { k: 'ro', f: 'Rollover detection', v: c.ROLLOVER_DEG + '°', d: 'Tilt held for ' + c.ROLLOVER_TIME_MS + ' ms starts an SOS' },
        { k: 'ph', f: 'Pothole (experimental)', v: c.POTHOLE_G + ' g', d: 'Vertical shock reported as a hazard' }
      ]
    },
    mine () { return this.isOwner ? this.vs.find((v) => v.id === this.me.obuId) || null : null },
    mineOnline () { return !!(this.mine && this.mine.online && this.online) },
    initials () { return this.me ? this.me.name.split(' ').filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('') : '' },
    since () { return this.me && this.me.createdTs ? new Intl.DateTimeFormat([], { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(this.me.createdTs)) : '—' },
    detailsChanged () {
      if (!this.isOwner) return false
      const m = this.me, f = this.f
      return f.name.trim() !== m.name || f.email.trim().toLowerCase() !== (m.email || '') || f.dob !== (m.dob || '') ||
        f.licence.toUpperCase().replace(/[^A-Z0-9]/g, '') !== (m.licence || '') || f.address.trim() !== (m.address || '')
    },
    contactsChanged () {
      if (!this.isOwner) return false
      const m = this.me, c = this.c
      return this.digits(c.family1) !== m.family1 || this.digits(c.family2) !== (m.family2 || '') ||
        c.family1Name.trim() !== (m.family1Name || '') || c.family1Rel !== (m.family1Rel || '') ||
        c.family2Name.trim() !== (m.family2Name || '') || c.family2Rel !== (m.family2Rel || '') ||
        c.bloodGroup !== (m.bloodGroup || '') || c.medical.trim() !== (m.medical || '')
    },
    // latest date of birth allowed (MIN_AGE_Y years ago), for the date picker
    dobMax () { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return (d.getFullYear() - this.MIN_AGE_Y) + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) },
    pwStrength () {
      const p = this.pw.next
      let n = 0
      if (p.length >= 8) n++
      if (p.length >= 12) n++
      if (/[a-z]/.test(p) && /[A-Z]/.test(p)) n++
      if (/\d/.test(p)) n++
      if (/[^A-Za-z0-9]/.test(p)) n++
      if (p.length < 8) return { level: 0, label: 'Too short' }
      return n <= 2 ? { level: 1, label: 'Weak' } : n <= 3 ? { level: 2, label: 'Fair' } : { level: 3, label: 'Strong' }
    }
  },
  methods: {
    // ---- display preferences (localStorage, shared with the shell and other pages via the v2v-prefs event)
    readPrefs () {
      this.pref = {
        theme: localStorage.getItem('v2v-theme') === 'dark' ? 'dark' : 'light',
        collapsed: localStorage.getItem('v2v-collapsed') === '1',
        popups: localStorage.getItem('v2v-popups') !== 'off',
        sound: localStorage.getItem('v2v-sound') === 'on',
        map: localStorage.getItem('v2v-maplayer') || 'Satellite',
        driver: Number(localStorage.getItem('v2v-driver') || 2)
      }
    },
    setPref (k, v) {
      localStorage.setItem(k, v)
      document.documentElement.classList.toggle('v2v-nopop', localStorage.getItem('v2v-popups') === 'off')
      window.dispatchEvent(new Event('v2v-prefs'))
      this.readPrefs()
    },
    // ---- account (owner API in lib/v2v_owners.js)
    digits (s) { const d = String(s || '').replace(/\D/g, ''); return d.length > 10 ? d.slice(-10) : d },
    resetForm () { this.resetDetails(); this.resetContacts() },
    resetDetails () {
      if (!this.isOwner) return
      const m = this.me
      this.f = { name: m.name, email: m.email || '', dob: m.dob || '', licence: this.fmtLicence(m.licence), address: m.address || '' }
    },
    resetContacts () {
      if (!this.isOwner) return
      const m = this.me
      this.c = { family1: m.family1, family1Name: m.family1Name || '', family1Rel: m.family1Rel || '',
        family2: m.family2 || '', family2Name: m.family2Name || '', family2Rel: m.family2Rel || '',
        bloodGroup: m.bloodGroup || '', medical: m.medical || '' }
    },
    clearContact2 () { this.c.family2 = ''; this.c.family2Name = ''; this.c.family2Rel = '' },
    fmtLicence (l) { return l ? String(l).replace(/^([A-Z]{2}\d{2})/, '$1 ') : '' },
    // aria attributes for a field: invalid + pointing at the form's error message
    fa (form, field) {
      const bad = this.err.form === form && this.err.field === field
      const id = { details: 'errDetails', contacts: 'errContacts', password: 'errPassword', del: 'errDel' }[form]
      return { 'aria-invalid': bad ? 'true' : null, 'aria-errormessage': bad ? id : null }
    },
    // SOS table: "Lakshmi (Mother)" for a known contact, else the masked number
    contactLabel (num) {
      const m = this.me || {}
      for (const i of [1, 2]) {
        if (m['family' + i] === num && m['family' + i + 'Name']) return m['family' + i + 'Name'] + (m['family' + i + 'Rel'] ? ' (' + m['family' + i + 'Rel'] + ')' : '')
      }
      return this.mask(num)
    },
    mask (m) { return String(m).replace(/^(\d{2})\d{6}(\d{2})$/, '+91 $1******$2') },
    when (ts) { return new Intl.DateTimeFormat([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts)) },
    fail (form, r) {
      this.err = { form, field: r.field || '', text: r.error || 'Something went wrong. Try again.' }
      this.$nextTick(() => { const el = this.$el && this.$el.querySelector('[aria-invalid="true"]'); if (el) el.focus() })
    },
    async post (path, body) {
      try {
        const res = await fetch('/v2v/api' + path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
        const j = await res.json().catch(() => ({}))
        if (res.status === 401) { location.assign('/'); return { ok: false } }
        return Object.assign({ ok: res.ok }, j)
      } catch (e) { return { ok: false, error: 'The SCADA server is not reachable.' } }
    },
    async saveProfile (form, body) {
      this.err = { form: '', field: '', text: '' }; this.done = ''; this.busy = form
      const r = await this.post('/profile', body)
      this.busy = ''
      if (!r.ok) return this.fail(form, r)
      this.me = Object.assign({}, this.me, r.profile)
      window.$v2vMeVal = this.me; window.$v2vMe = Promise.resolve(this.me)
      if (form === 'details') this.resetDetails(); else this.resetContacts()
      this.done = form
    },
    saveDetails () {
      const f = this.f
      return this.saveProfile('details', { name: f.name, email: f.email, dob: f.dob, licence: f.licence, address: f.address })
    },
    saveContacts () {
      const c = this.c
      if (!this.digits(c.family2) && (c.family2Name.trim() || c.family2Rel)) {
        return this.fail('contacts', { field: 'family2', error: 'Enter a mobile number for contact 2, or remove the contact.' })
      }
      return this.saveProfile('contacts', Object.assign({}, c))
    },
    async savePassword () {
      this.err = { form: '', field: '', text: '' }; this.done = ''
      if (this.pw.next !== this.pw.repeat) return this.fail('password', { field: 'repeat', error: 'The two new passwords do not match.' })
      this.busy = 'password'
      const r = await this.post('/password', { current: this.pw.current, next: this.pw.next })
      this.busy = ''
      if (!r.ok) return this.fail('password', r)
      this.pw = { current: '', next: '', repeat: '' }; this.showPw = false; this.done = 'password'
    },
    async loadSos () {
      try {
        const res = await fetch('/v2v/api/my-sos', { credentials: 'same-origin', cache: 'no-store' })
        const j = await res.json()
        this.sos = j.ok ? j.messages : []
      } catch (e) { this.sos = [] }
    },
    async logoutAll () { this.busy = 'all'; const r = await this.post('/logout-all'); this.busy = ''; if (r.ok) this.done = 'all' },
    async logoutHere () { await this.post('/logout'); window.$v2vMe = null; window.$v2vMeVal = null; location.assign('/') },
    async deleteAccount () {
      this.err = { form: '', field: '', text: '' }; this.busy = 'del'
      const r = await this.post('/delete-account', { password: this.delPw })
      this.busy = ''
      if (!r.ok) return this.fail('del', r)
      window.$v2vMe = null; window.$v2vMeVal = null
      location.assign('/')
    }
  }
}
</script>

<style>
.stx-sec { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .1em; color: var(--muted); margin: 24px 0 10px; }
.stx-row { display: flex; justify-content: space-between; align-items: center; gap: 16px; padding: 12px 0; border-bottom: 1px solid var(--border); }
.stx-row:last-child { border-bottom: 0; }
.stx-row b { font-size: 14px; }
.stx-row .vx-faint { font-size: 12.5px; }
.stx-th { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; }
.stx-th-i { background: var(--panel2); border: 1px solid var(--border); border-radius: 12px; padding: 12px 14px; }
.stx-th-v { font-size: 24px; font-weight: 800; margin: 2px 0; }
.vx code { background: var(--panel2); border: 1px solid var(--border); border-radius: 5px; padding: 0 5px; font-size: 12px; }
.pfx-head { display: flex; align-items: center; gap: 16px; padding: 18px 20px; flex-wrap: wrap; margin-top: 4px; }
.pfx-av { width: 56px; height: 56px; border-radius: 50%; background: var(--accent); color: var(--accent-fg); display: grid; place-items: center; font-weight: 700; font-size: 20px; flex: none; }
.pfx-name { font-size: 20px; font-weight: 700; letter-spacing: -.01em; }
.pfx-f { margin-bottom: 14px; min-width: 0; }
.pfx-f label { display: block; font-weight: 600; font-size: 13px; margin-bottom: 6px; }
.pfx-f label small { font-weight: 500; color: var(--muted); }
.pfx-f .vx-input, .pfx-del .vx-input { width: 100%; min-height: 42px; background: var(--input-bg); }
.pfx-f .vx-input[readonly] { background: var(--panel2); color: var(--muted); }
.pfx-f .vx-input[aria-invalid="true"] { border-color: var(--crit); box-shadow: 0 0 0 1px var(--crit); }
.pfx-f textarea.vx-input { resize: vertical; min-height: 64px; line-height: 1.45; }
.pfx-f .vx-select { width: 100%; min-height: 42px; background: var(--input-bg); }
.pfx-f .vx-select[aria-invalid="true"] { border-color: var(--crit); box-shadow: 0 0 0 1px var(--crit); }
.pfx-count { text-align: right; font-size: 11.5px; color: var(--muted); margin-top: 4px; }
.pfx-pre { display: flex; align-items: stretch; }
.pfx-pre span { display: grid; place-items: center; padding: 0 10px; border: 1px solid var(--border2); border-right: 0; border-radius: var(--r) 0 0 var(--r); background: var(--panel2); color: var(--muted); font-size: 13.5px; font-weight: 600; }
.pfx-pre .vx-input { border-radius: 0 var(--r) var(--r) 0; }
.pfx-contact { border: 1px solid var(--border); border-radius: 10px; padding: 10px 14px 0; margin: 0 0 12px; min-width: 0; }
.pfx-contact legend { font-size: 13px; font-weight: 700; padding: 0 6px; display: flex; align-items: center; gap: 8px; }
.pfx-contact legend small { font-weight: 500; color: var(--muted); }
.pfx-rm { font-size: 12.5px; }
.pfx-three { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1.4fr); gap: 0 12px; }
.pfx-med { grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); }
.pfx-pwrow { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin: 0 0 12px; }
.pfx-chk { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 600; cursor: pointer; min-height: 32px; }
.pfx-chk input { width: 16px; height: 16px; accent-color: var(--accent); }
.pfx-meter { display: flex; align-items: center; gap: 10px; font-size: 12.5px; font-weight: 600; color: var(--muted); margin: -4px 0 12px; }
.pfx-meter-bar { flex: 1; max-width: 160px; height: 6px; border-radius: 3px; background: var(--panel2); border: 1px solid var(--border); overflow: hidden; }
.pfx-meter-bar i { display: block; height: 100%; width: 100%; transform: scaleX(.1); transform-origin: left; background: var(--crit); transition: transform .2s cubic-bezier(.2,0,0,1); }
.pfx-meter[data-s="1"] .pfx-meter-bar i { transform: scaleX(.34); background: var(--crit); }
.pfx-meter[data-s="2"] .pfx-meter-bar i { transform: scaleX(.67); background: #d9a400; }
.pfx-meter[data-s="3"] .pfx-meter-bar i { transform: none; background: var(--ok); }
@media (prefers-reduced-motion: reduce) { .pfx-meter-bar i { transition: none; } }
@media (max-width: 900px) { .pfx-three { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); } .pfx-three > :last-child { grid-column: 1 / -1; } }
@media (max-width: 640px) { .pfx-three, .pfx-med { grid-template-columns: 1fr; } }
.pfx-two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 12px; }
@media (max-width: 640px) { .pfx-two { grid-template-columns: 1fr; } .stx-row { flex-wrap: wrap; } .pfx-head > div { flex: 1 1 calc(100% - 72px) !important; } }
.pfx-sub { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); border-top: 1px solid var(--border); padding-top: 14px; margin-top: 4px; }
.pfx-hint { color: var(--muted); font-size: 12.5px; margin: 6px 0 12px; }
.pfx-err { color: var(--crit); background: var(--crit-bg); border-radius: var(--r, 4px); padding: 8px 10px; font-weight: 600; font-size: 13.5px; margin: 0 0 12px; }
.pfx-ok { color: var(--ok); background: var(--ok-bg); border-radius: var(--r, 4px); padding: 8px 10px; font-weight: 600; font-size: 13.5px; margin: 0 0 12px; }
.pfx-act { display: flex; gap: 8px; flex-wrap: wrap; align-items: center; }
.pfx-danger { margin-top: 12px; padding: 14px; border: 1px solid color-mix(in srgb, var(--crit) 45%, var(--border)); border-radius: var(--r, 4px); background: color-mix(in srgb, var(--crit-bg) 45%, transparent); }
.pfx-del { margin-top: 12px; }
.pfx-del label { font-weight: 600; font-size: 13px; }
</style>
