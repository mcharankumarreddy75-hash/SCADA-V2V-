// Sign-in page logic: sign in / create account, field validation, show-password, password strength,
// remember me, signed-in box, Family SOS inbox. Talks to lib/v2v_owners.js (/v2v/api/*).
// No framework, no external scripts. Passwords are never stored in the browser.
(function () {
  'use strict'
  const $ = (s, el) => (el || document).querySelector(s)
  const $$ = (s, el) => [...(el || document).querySelectorAll(s)]
  const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const REMEMBER_KEY = 'v2v-login'
  const THEME_KEY = 'v2v-theme' // shared with the dashboard (ui/shell.vue)

  // ---------- light / dark theme: saved choice, else the system setting (index.html sets it before first paint)
  const root = document.documentElement
  const darkMq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null
  function savedTheme () { try { const t = localStorage.getItem(THEME_KEY); return t === 'dark' || t === 'light' ? t : null } catch (e) { return null } }
  function applyTheme (t) {
    root.setAttribute('data-theme', t)
    const btn = $('#themeBtn')
    const label = t === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
    btn.setAttribute('aria-label', label); btn.title = label
    $('#themeColor').setAttribute('content', t === 'dark' ? '#0b1019' : '#eef1f5')
  }
  applyTheme(savedTheme() || (darkMq && darkMq.matches ? 'dark' : 'light'))
  $('#themeBtn').addEventListener('click', () => {
    const t = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'
    try { localStorage.setItem(THEME_KEY, t) } catch (e) { /* storage unavailable: still switch for this visit */ }
    applyTheme(t)
  })
  if (darkMq && darkMq.addEventListener) darkMq.addEventListener('change', (e) => { if (!savedTheme()) applyTheme(e.matches ? 'dark' : 'light') })
  window.addEventListener('storage', (e) => { if (e.key === THEME_KEY) applyTheme(savedTheme() || (darkMq && darkMq.matches ? 'dark' : 'light')) })

  async function api (path, body) {
    const opt = body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' } : { credentials: 'same-origin', cache: 'no-store' }
    let res
    try { res = await fetch('/v2v/api' + path, opt) } catch (e) { return { ok: false, error: 'The SCADA server is not reachable. Check that Node-RED is running, then try again.' } }
    let data = {}
    try { data = await res.json() } catch (e) { /* not JSON */ }
    if (!res.ok && !data.error) data.error = 'Request failed (' + res.status + '). Try again.'
    return Object.assign({ ok: res.ok, status: res.status }, data)
  }
  // Only redirect back into the dashboard (no open redirect).
  function nextUrl () {
    const n = new URLSearchParams(location.search).get('next') || ''
    return /^\/dashboard\/[a-z]+$/.test(n) ? n : '/dashboard/overview'
  }

  // ---------- validation (same rules as the server: lib/v2v_owners.js normMobile / normVehicle)
  function normMobile (s) {
    let d = String(s || '').replace(/[\s-]/g, '')
    if (/^\+?91\d{10}$/.test(d)) d = d.slice(-10)
    else if (/^0\d{10}$/.test(d)) d = d.slice(1)
    return /^[6-9]\d{9}$/.test(d) ? d : null
  }
  function normVehicle (s) {
    const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
    return /^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/.test(c) || /^\d{2}BH\d{4}[A-Z]{1,2}$/.test(c)
  }
  const MSG = {
    mobileReq: 'Enter your mobile number.',
    mobileBad: 'Enter a valid 10-digit Indian mobile number (it starts with 6, 7, 8 or 9).',
    vehicleReq: 'Enter your vehicle number.',
    vehicleBad: 'Enter a valid vehicle number, for example KA-01-AB-1234 or 22-BH-1234-AA.',
    pwReq: 'Enter your password.',
    pwShort: 'Use at least 8 characters.',
    nameReq: 'Enter your full name.',
    famReq: 'Enter at least one family number for SOS messages.',
    famBad: 'Enter a valid 10-digit Indian mobile number.',
    obuReq: 'Choose the on-board unit fitted in your vehicle.'
  }
  // field name -> check(value, form) returning an error message or ''
  const rules = {
    mobile: (v) => !v ? MSG.mobileReq : (normMobile(v) ? '' : MSG.mobileBad),
    vehicle: (v) => !v ? MSG.vehicleReq : (normVehicle(v) ? '' : MSG.vehicleBad),
    password: (v, f) => !v ? MSG.pwReq : (f.id === 'panelReg' && v.length < 8 ? MSG.pwShort : ''),
    name: (v) => v ? '' : MSG.nameReq,
    family1: (v) => !v ? MSG.famReq : (normMobile(v) ? '' : MSG.famBad),
    family2: (v) => !v || normMobile(v) ? '' : MSG.famBad,
    obuId: (v) => v ? '' : MSG.obuReq
  }
  function fieldErrEl (form, name) {
    const el = form.querySelector('[name="' + name + '"]')
    if (!el) return null
    if (el.type === 'radio') return form.querySelector('[role=radiogroup] .ferr')
    return el.closest('.field').querySelector('.ferr')
  }
  function setFieldError (form, name, msg) {
    const box = fieldErrEl(form, name)
    if (box) box.textContent = msg || ''
    $$('[name="' + name + '"]', form).forEach((el) => {
      if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid')
    })
  }
  function values (form) {
    const o = {}
    new FormData(form).forEach((v, k) => { o[k] = typeof v === 'string' ? v.trim() : v })
    return o
  }
  // Validates every ruled field in the form; focuses the first invalid one. Returns true when all pass.
  function validate (form) {
    const v = values(form)
    let first = null
    const names = new Set($$('[name]', form).map((el) => el.name).filter((n) => rules[n]))
    for (const n of names) {
      const msg = rules[n](v[n] || '', form)
      setFieldError(form, n, msg)
      if (msg && !first) first = form.querySelector('[name="' + n + '"]')
    }
    if (first) first.focus()
    return !first
  }
  // Re-check a field when the user leaves it, once the form has been submitted (or the field already shows an error).
  $$('form').forEach((form) => {
    form.addEventListener('focusout', (e) => {
      const el = e.target
      if (!el.name || !rules[el.name] || el.type === 'radio') return
      if (!form.dataset.tried && !el.getAttribute('aria-invalid')) return
      setFieldError(form, el.name, rules[el.name](el.value.trim(), form))
    })
    form.addEventListener('input', (e) => {
      const el = e.target
      if (el.getAttribute && el.getAttribute('aria-invalid') && rules[el.name] && !rules[el.name](el.value.trim(), form)) setFieldError(form, el.name, '')
      if (el.type === 'radio') setFieldError(form, el.name, '')
    })
  })

  // ---------- messages + button states
  function showMsg (form, kind, text) {
    const box = $('.msg-' + kind, form)
    if (!box) return
    box.replaceChildren()
    if (!text) return
    const ns = 'http://www.w3.org/2000/svg'
    const svg = document.createElementNS(ns, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true')
    const p = document.createElementNS(ns, 'path')
    p.setAttribute('d', kind === 'ok' ? 'M5 12.5l4.5 4.5L19 7.5' : 'M12 8v5M12 16h.01M10.3 3.9L2.6 17.2A2 2 0 0 0 4.3 20h15.4a2 2 0 0 0 1.7-2.8L13.7 3.9a2 2 0 0 0-3.4 0z')
    svg.append(p)
    const span = document.createElement('span'); span.textContent = text
    box.append(svg, span)
  }
  function setBusy (form, state, label) {
    const btn = $('.submit', form)
    if (!btn) return
    if (!btn.dataset.label) btn.dataset.label = $('.btn-l', btn).textContent
    btn.classList.toggle('loading', state === 'loading')
    btn.classList.toggle('done', state === 'done')
    btn.disabled = state === 'loading' || state === 'done'
    btn.setAttribute('aria-busy', String(state === 'loading'))
    $('.btn-l', btn).textContent = label || btn.dataset.label
  }
  async function submit (form, path, body, busyLabel) {
    setBusy(form, 'loading', busyLabel)
    showMsg(form, 'err', '')
    const r = await api(path, body)
    if (!r.ok) {
      setBusy(form, null)
      if (r.field && rules[r.field]) { setFieldError(form, r.field, r.error); const el = form.querySelector('[name="' + r.field + '"]'); if (el) el.focus() }
      else showMsg(form, 'err', r.error)
      return null
    }
    return r
  }
  function succeed (form, label, text, url) {
    setBusy(form, 'done', label)
    showMsg(form, 'ok', text)
    setTimeout(() => location.assign(url), reduce ? 200 : 700)
  }

  // ---------- views: sign in (#signin, default) / create account (#register)
  const views = { login: $('#panelLogin'), reg: $('#panelReg') }
  function showView (name, focus) {
    views.login.hidden = name !== 'login'
    views.reg.hidden = name !== 'reg'
    $('#card').classList.toggle('wide', name === 'reg')
    document.title = (name === 'reg' ? 'Create account' : 'Sign in') + ' · V2V Road Safety'
    if (focus) { const f = $('input', views[name]); if (f) f.focus() }
  }
  const fromHash = (focus) => showView(location.hash === '#register' ? 'reg' : 'login', focus)
  // only the two form hashes switch the card; section links (#features, #hardware …) just scroll
  window.addEventListener('hashchange', () => { if (location.hash === '#register' || location.hash === '#signin') fromHash(true) })
  fromHash(false)

  // ---------- show / hide password
  $$('.eye').forEach((b) => b.addEventListener('click', () => {
    const inp = document.getElementById(b.dataset.for)
    const show = inp.type === 'password'
    inp.type = show ? 'text' : 'password'
    b.setAttribute('aria-pressed', String(show))
    b.setAttribute('aria-label', show ? 'Hide password' : 'Show password')
  }))

  // ---------- forgot password (no reset service exists: explain instead of pretending)
  $('#forgotBtn').addEventListener('click', (e) => {
    const box = $('#forgotNote')
    box.hidden = !box.hidden
    e.currentTarget.setAttribute('aria-expanded', String(!box.hidden))
  })

  // ---------- password strength (length + character variety; a guide, not a rule)
  $('#rPassword').addEventListener('input', (e) => {
    const v = e.target.value
    let s = 0
    if (v.length >= 8) s++
    if (v.length >= 12) s++
    if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++
    if (/\d/.test(v) && /[^A-Za-z0-9]/.test(v)) s++
    const lv = !v ? null : (v.length < 8 ? ['Too short', '#FF4545', 15] : [['Weak', '#FF4545', 30], ['Fair', '#FFB547', 55], ['Good', '#36A9FF', 80], ['Strong', '#35D49A', 100]][Math.min(3, s - 1)] || ['Weak', '#FF4545', 30])
    $('#pwBar').style.transform = 'scaleX(' + (lv ? lv[2] / 100 : 0) + ')'
    $('#pwBar').style.backgroundColor = lv ? lv[1] : ''
    $('#pwText').textContent = lv ? 'Strength: ' + lv[0] + '.' : ''
  })

  // ---------- remember me: mobile + vehicle number on this device (never the password)
  try {
    const saved = JSON.parse(localStorage.getItem(REMEMBER_KEY) || 'null')
    if (saved && saved.mobile) { $('#lMobile').value = saved.mobile; $('#lVehicle').value = saved.vehicle || '' }
  } catch (e) { /* storage unavailable */ }

  // ---------- sign in
  views.login.addEventListener('submit', async (e) => {
    e.preventDefault()
    const form = e.target
    form.dataset.tried = '1'
    showMsg(form, 'err', '')
    if (!validate(form)) return
    const v = values(form)
    const remember = $('#lRemember').checked
    const r = await submit(form, '/login', { mobile: v.mobile, vehicle: v.vehicle, password: v.password, remember }, 'Signing in…')
    if (!r) { $('#lPassword').select(); return }
    try {
      if (remember) localStorage.setItem(REMEMBER_KEY, JSON.stringify({ mobile: v.mobile, vehicle: v.vehicle }))
      else localStorage.removeItem(REMEMBER_KEY)
    } catch (err) { /* storage unavailable */ }
    const first = r.profile && r.profile.name ? r.profile.name.split(' ')[0] : ''
    succeed(form, 'Signed in', 'Welcome back' + (first ? ', ' + first : '') + '. Opening your dashboard…', nextUrl())
  })

  // ---------- create account
  views.reg.addEventListener('submit', async (e) => {
    e.preventDefault()
    const form = e.target
    form.dataset.tried = '1'
    showMsg(form, 'err', '')
    if (!validate(form)) return
    const v = values(form)
    v.obuId = Number(v.obuId)
    if (await submit(form, '/register', v, 'Creating account…')) succeed(form, 'Account created', 'Account created. Opening your dashboard…', '/dashboard/overview')
  })

  // ---------- already signed in
  async function refreshSession () {
    const me = await api('/me')
    const logged = me.ok && me.role === 'owner'
    $('#sessionBox').hidden = !logged
    $('#authBox').hidden = logged
    $('#card').classList.toggle('wide', !logged && location.hash === '#register')
    if (logged) {
      $('#sessName').textContent = me.name.split(' ')[0]
      $('#sessVehicle').textContent = me.vehicle
      $('#sessObu').textContent = me.obuId
      $('#sessInitials').textContent = me.name.split(' ').filter(Boolean).slice(0, 2).map((x) => x[0].toUpperCase()).join('')
    }
    // came here from a dashboard page without a valid session (never signed in, signed out, or expired)
    $('#nextNote').hidden = logged || !new URLSearchParams(location.search).get('next')
  }
  $('#logoutBtn').addEventListener('click', async () => { await api('/logout', {}); refreshSession() })
  refreshSession()

  // ---------- Family SOS inbox
  const dlg = $('#inbox')
  $('#openInbox').addEventListener('click', () => { dlg.showModal(); $('#iMobile').focus() })
  $('#closeInbox').addEventListener('click', () => dlg.close())
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close() })

  const fmt = new Intl.DateTimeFormat([], { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text !== undefined) x.textContent = text; return x }
  function renderInbox (list) {
    const box = $('#inboxList')
    box.replaceChildren()
    if (!list.length) { box.append(el('p', 'empty', 'No emergency messages for this mobile number and vehicle.')); return }
    for (const m of list) {
      const card = el('article', 'msg' + (m.unread ? ' unread' : ''))
      const h = el('div', 'msg-h')
      const t = el('span', 'msg-t', (m.alertType === 'ROLLOVER' ? 'Rollover' : 'Crash') + ' SOS')
      if (m.unread) t.append(el('span', 'new', 'New'))
      const time = el('time', '', fmt.format(new Date(m.ts))); time.dateTime = new Date(m.ts).toISOString()
      h.append(t, time)
      const p = el('p', '', m.ownerName + ' · vehicle ' + m.vehicle + ' · ' + (m.alertType === 'ROLLOVER' ? 'a rollover' : 'a crash') + ' was detected by the on-board unit.')
      const loc = el('p')
      if (m.mapsUrl) {
        const a = el('a', '', 'Open location in Google Maps (' + m.lat.toFixed(5) + ', ' + m.lon.toFixed(5) + ')')
        a.href = m.mapsUrl; a.target = '_blank'; a.rel = 'noopener noreferrer'
        loc.append(a)
      } else loc.textContent = 'Location unavailable: the vehicle had no GPS fix.'
      card.append(h, p, loc)
      box.append(card)
    }
  }
  $('#inboxForm').addEventListener('submit', async (e) => {
    e.preventDefault()
    const form = e.target
    form.dataset.tried = '1'
    if (!validate(form)) return
    const r = await submit(form, '/sos-inbox', values(form), 'Loading…')
    if (r) { setBusy(form, null); renderInbox(r.messages) }
  })

  // ---------- project sections: fade in on scroll, highlight the current section in the header
  if ('IntersectionObserver' in window) {
    document.documentElement.classList.add('js')
    const items = $$('.sec .panel, .steps li, .feat, .hw article, .node, .spec-t, .timeline, .film')
    items.forEach((x) => x.classList.add('reveal'))
    const ro = new IntersectionObserver((es) => es.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('in'); ro.unobserve(e.target) }
    }), { rootMargin: '0px 0px -8% 0px' })
    items.forEach((x) => ro.observe(x))
    const links = $$('.sections a')
    const so = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return
      links.forEach((a) => {
        const on = a.getAttribute('href') === '#' + e.target.id
        a.classList.toggle('on', on)
        if (on) a.setAttribute('aria-current', 'true')
        else a.setAttribute('aria-current', 'false')
      })
    }), { rootMargin: '-45% 0px -50% 0px' })
    $$('.sec').forEach((x) => so.observe(x))
  }
})()
