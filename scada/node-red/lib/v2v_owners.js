'use strict';
// Vehicle-owner accounts, login sessions and the in-app Family SOS inbox for the V2V SCADA.
//
// Loaded by settings.js:
//   httpNodeAuth        -> middleware(): JSON API under /v2v/api/* and the login gate for the dashboard
//   dashboard.ioMiddleware -> ioGate(): the dashboard's live socket.io connection needs a login too
//   functionGlobalContext.V2V_OWNERS -> the alarm flow calls dispatchSos() on a new CRASH / ROLLOVER
//
// Storage: the historian SQLite file (V2V_DB). Passwords are salted scrypt hashes. Sessions live in
// memory (a Node-RED restart logs everyone out). SOS messages are IN-APP only: they are stored here
// and shown in the Family SOS Inbox on the landing page. No SMS is sent.

const crypto = require('crypto');
const express = require('express');
const sqlite3 = require('sqlite3');

const OBU_IDS = [1, 2];                         // hardware units that exist (OBU #1, OBU #2)
const SESSION_MS = 12 * 60 * 60 * 1000;         // login lifetime
const COOKIE = 'v2v_session';
const SOS_RECENT_MS = 30 * 60 * 1000;           // owner banner shows SOS messages from the last 30 min
const RELATIONS = ['Mother', 'Father', 'Spouse', 'Son', 'Daughter', 'Brother', 'Sister', 'Relative', 'Friend', 'Other'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const ADDRESS_MAX = 200;
const MEDICAL_MAX = 200;
const MIN_AGE_Y = 16;                            // youngest licence holder (gearless two-wheeler)
// Optional profile columns added after the first release: created on old databases at start-up.
const EXTRA_COLS = ['family1_name', 'family1_rel', 'family2_name', 'family2_rel', 'email', 'dob', 'blood_group', 'licence', 'address', 'medical'];

const SCHEMA = `CREATE TABLE IF NOT EXISTS owners (
  id INTEGER PRIMARY KEY AUTOINCREMENT, created_ts INTEGER NOT NULL,
  name TEXT NOT NULL, mobile TEXT NOT NULL UNIQUE, vehicle TEXT NOT NULL UNIQUE, obu_id INTEGER NOT NULL UNIQUE,
  family1 TEXT NOT NULL, family2 TEXT, pw_salt TEXT NOT NULL, pw_hash TEXT NOT NULL,
  family1_name TEXT, family1_rel TEXT, family2_name TEXT, family2_rel TEXT,
  email TEXT, dob TEXT, blood_group TEXT, licence TEXT, address TEXT, medical TEXT);
CREATE TABLE IF NOT EXISTS sos_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, owner_id INTEGER, obu_id INTEGER NOT NULL,
  owner_name TEXT, vehicle TEXT, alert_type TEXT NOT NULL, lat REAL, lon REAL, maps_url TEXT,
  recipient TEXT NOT NULL, read_ts INTEGER);
CREATE INDEX IF NOT EXISTS sos_recipient ON sos_messages (recipient, vehicle, ts);
`;

// ------------------------------------------------------------------ database (opened on first use)
let dbP = null;
function db () {
    if (dbP) return dbP;
    dbP = new Promise((resolve, reject) => {
        const file = process.env.V2V_DB;
        if (!file) return reject(new Error('V2V_DB is not set'));
        const d = new sqlite3.Database(file, (err) => {
            if (err) return reject(err);
            d.configure('busyTimeout', 3000);
            d.exec(SCHEMA, (e) => {
                if (e) return reject(e);
                d.all('PRAGMA table_info(owners)', [], (e2, cols) => {
                    if (e2) return reject(e2);
                    const have = new Set(cols.map((c) => c.name));
                    const add = EXTRA_COLS.filter((c) => !have.has(c)).map((c) => 'ALTER TABLE owners ADD COLUMN ' + c + ' TEXT;').join('\n');
                    if (!add) return resolve(d);
                    d.exec(add, (e3) => (e3 ? reject(e3) : resolve(d)));
                });
            });
        });
    });
    dbP.catch(() => { dbP = null; });
    return dbP;
}
const run = (sql, p) => db().then((d) => new Promise((res, rej) => d.run(sql, p, function (e) { return e ? rej(e) : res(this); })));
const get = (sql, p) => db().then((d) => new Promise((res, rej) => d.get(sql, p, (e, r) => (e ? rej(e) : res(r)))));
const all = (sql, p) => db().then((d) => new Promise((res, rej) => d.all(sql, p, (e, r) => (e ? rej(e) : res(r)))));

// ------------------------------------------------------------------ validation
// Indian mobile: 10 digits starting 6-9; "+91" / "91" / "0" prefixes and spaces are accepted and removed.
function normMobile (s) {
    let d = String(s || '').replace(/[\s-]/g, '');
    if (/^\+?91\d{10}$/.test(d)) d = d.slice(-10);
    else if (/^0\d{10}$/.test(d)) d = d.slice(1);
    return /^[6-9]\d{9}$/.test(d) ? d : null;
}
// Vehicle registration: state series (KA-01-AB-1234, DL-3C-AB-1234 style) or Bharat series (22-BH-1234-AA).
// Stored in one canonical dashed form so "ka 01 ab 1234" and "KA-01-AB-1234" match.
function normVehicle (s) {
    const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    let m = c.match(/^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{4})$/);
    if (m) return [m[1], m[2].padStart(2, '0'), m[3], m[4]].filter(Boolean).join('-');
    m = c.match(/^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/);
    if (m) return [m[1], m[2], m[3], m[4]].join('-');
    return null;
}
function normName (s) {
    const n = String(s || '').replace(/\s+/g, ' ').trim();
    return n.length >= 2 && n.length <= 60 && /^[\p{L} .'-]+$/u.test(n) ? n : null;
}
// Optional fields: '' (cleared) is valid; null means invalid.
const normRelation = (s) => { const r = String(s || '').trim(); return !r ? '' : (RELATIONS.find((x) => x.toLowerCase() === r.toLowerCase()) || null); };
const normBlood = (s) => { const b = String(s || '').toUpperCase().replace(/\s/g, ''); return !b ? '' : (BLOOD_GROUPS.includes(b) ? b : null); };
function normEmail (s) {
    const e = String(s || '').trim().toLowerCase();
    if (!e) return '';
    return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[a-z0-9-]{2,}$/.test(e) ? e : null;
}
// Date of birth "YYYY-MM-DD": a real date, age MIN_AGE_Y to 110 years at nowMs (local date of the SCADA PC).
function normDob (s, nowMs) {
    const d = String(s || '').trim();
    if (!d) return '';
    const m = d.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (t.getUTCFullYear() !== +m[1] || t.getUTCMonth() !== +m[2] - 1 || t.getUTCDate() !== +m[3]) return null;
    const now = new Date(nowMs === undefined ? Date.now() : nowMs);
    let age = now.getFullYear() - t.getUTCFullYear();
    if (now.getMonth() < t.getUTCMonth() || (now.getMonth() === t.getUTCMonth() && now.getDate() < t.getUTCDate())) age -= 1;
    return age >= MIN_AGE_Y && age <= 110 ? d : null;
}
// Indian driving licence: state code, RTO code, then the year and serial (e.g. KA01 20110012345). Stored compact.
function normLicence (s) {
    const c = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!c) return '';
    return /^[A-Z]{2}\d{2}[A-Z0-9]{7,12}$/.test(c) ? c : null;
}
// Free text (address, medical notes): one line per paragraph, no control characters, length-limited.
function normText (s, max) {
    const t = String(s || '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
    return t.length <= max ? t : null;
}

// ------------------------------------------------------------------ passwords
function hashPassword (pw, saltHex) {
    const salt = saltHex || crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(String(pw), salt, 64).toString('hex');
    return { salt, hash };
}
function checkPassword (pw, saltHex, hashHex) {
    const a = Buffer.from(hashPassword(pw, saltHex).hash, 'hex');
    const b = Buffer.from(hashHex, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const DUMMY = hashPassword('not-a-real-password');   // keeps login timing equal for unknown users

// ------------------------------------------------------------------ sessions (in memory)
const sessions = new Map();   // token -> { role: 'owner'|'operator', ownerId, exp }
function newSession (data) {
    const token = crypto.randomBytes(32).toString('hex');
    sessions.set(token, Object.assign({ exp: Date.now() + SESSION_MS }, data));
    return token;
}
function readCookie (req, name) {
    const raw = req.headers.cookie || '';
    for (const part of raw.split(';')) {
        const i = part.indexOf('=');
        if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
    }
    return null;
}
function sessionOf (req) {
    const t = readCookie(req, COOKIE);
    const s = t && sessions.get(t);
    if (!s) return null;
    if (s.exp < Date.now()) { sessions.delete(t); return null; }
    return Object.assign({ token: t }, s);
}
// maxAgeMs null = browser-session cookie (gone when the browser closes; the server session still expires after SESSION_MS)
function setCookie (res, token, maxAgeMs) {
    res.setHeader('Set-Cookie', COOKIE + '=' + (token || '') + '; Path=/; HttpOnly; SameSite=Lax' + (maxAgeMs === null ? '' : '; Max-Age=' + Math.floor(maxAgeMs / 1000)));
}
setInterval(() => { const now = Date.now(); for (const [t, s] of sessions) if (s.exp < now) sessions.delete(t); }, 10 * 60 * 1000).unref();

// ------------------------------------------------------------------ simple rate limit (per IP + bucket)
const hits = new Map();
function limited (req, bucket, max, windowMs) {
    const k = bucket + '|' + (req.socket.remoteAddress || '?');
    const now = Date.now();
    const h = hits.get(k);
    if (!h || h.reset < now) { hits.set(k, { n: 1, reset: now + windowMs }); return false; }
    h.n += 1;
    return h.n > max;
}
const isLoopback = (req) => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);

// ------------------------------------------------------------------ data access
const ownerById = (id) => get('SELECT * FROM owners WHERE id = ?', [id]);
async function plates () {
    const rows = await all('SELECT obu_id, vehicle FROM owners', []);
    const out = {};
    for (const r of rows) out[r.obu_id] = r.vehicle;
    return out;
}
function profile (o) {
    return {
        name: o.name, mobile: o.mobile, vehicle: o.vehicle, obuId: o.obu_id, createdTs: o.created_ts,
        family1: o.family1, family1Name: o.family1_name || '', family1Rel: o.family1_rel || '',
        family2: o.family2 || null, family2Name: o.family2_name || '', family2Rel: o.family2_rel || '',
        email: o.email || '', dob: o.dob || '', bloodGroup: o.blood_group || '', licence: o.licence || '',
        address: o.address || '', medical: o.medical || ''
    };
}
// Logged-in owner for a request, or a 401 already sent.
async function ownerOf (req, res) {
    const s = sessionOf(req);
    if (!s || s.role !== 'owner') { bad(res, 401, 'Log in first'); return null; }
    const o = await ownerById(s.ownerId);
    if (!o) { sessions.delete(s.token); bad(res, 401, 'Account no longer exists'); return null; }
    return { s, o };
}
function endSessionsOf (ownerId, exceptToken) {
    for (const [t, x] of sessions) if (x.ownerId === ownerId && t !== exceptToken) sessions.delete(t);
}

// Called by the alarm flow on the rising edge of a CRASH or ROLLOVER alarm for vehicle obuId.
// Writes one in-app message per registered family number. Resolves to the number of messages written.
async function dispatchSos ({ obuId, type, ts, lat, lon, gpsValid }) {
    const o = await get('SELECT * FROM owners WHERE obu_id = ?', [obuId]);
    if (!o) return 0;                                         // no owner registered for this unit
    const hasFix = gpsValid !== false && Number.isFinite(lat) && Number.isFinite(lon) && !(lat === 0 && lon === 0);
    const url = hasFix ? 'https://maps.google.com/?q=' + lat.toFixed(6) + ',' + lon.toFixed(6) : null;
    const alert = String(type).toUpperCase().includes('ROLL') ? 'ROLLOVER' : 'CRASH';
    const to = [o.family1, o.family2].filter(Boolean);
    for (const r of to) {
        await run('INSERT INTO sos_messages (ts, owner_id, obu_id, owner_name, vehicle, alert_type, lat, lon, maps_url, recipient) VALUES (?,?,?,?,?,?,?,?,?,?)',
            [ts || Date.now(), o.id, obuId, o.name, o.vehicle, alert, hasFix ? lat : null, hasFix ? lon : null, url, r]);
    }
    return to.length;
}

// ------------------------------------------------------------------ HTTP API
const api = express.Router();
api.use(express.json({ limit: '8kb' }));
const bad = (res, code, error, field) => res.status(code).json({ ok: false, error, field: field || null });
// State-changing calls must be JSON: a cross-site HTML form cannot send that without a CORS preflight.
const needJson = (req, res, next) => (req.is('application/json') ? next() : bad(res, 415, 'Send JSON'));

api.post('/register', needJson, async (req, res) => {
    try {
        if (limited(req, 'reg', 10, 10 * 60 * 1000)) return bad(res, 429, 'Too many attempts. Try again in a few minutes.');
        const b = req.body || {};
        const name = normName(b.name);
        const mobile = normMobile(b.mobile);
        const vehicle = normVehicle(b.vehicle);
        const obuId = Number(b.obuId);
        const family1 = normMobile(b.family1);
        const family2 = b.family2 ? normMobile(b.family2) : null;
        const pw = String(b.password || '');
        if (!name) return bad(res, 400, 'Enter your full name (letters only, 2–60 characters).', 'name');
        if (!mobile) return bad(res, 400, 'Enter a valid 10-digit Indian mobile number.', 'mobile');
        if (!vehicle) return bad(res, 400, 'Enter a valid vehicle number, for example KA-01-AB-1234.', 'vehicle');
        if (!OBU_IDS.includes(obuId)) return bad(res, 400, 'Choose OBU unit 1 or 2.', 'obuId');
        if (!family1) return bad(res, 400, 'Enter a valid 10-digit family emergency number.', 'family1');
        if (b.family2 && !family2) return bad(res, 400, 'Family number 2 is not a valid 10-digit mobile number.', 'family2');
        if (family1 === mobile || family2 === mobile) return bad(res, 400, 'A family number must be different from your own number.', family1 === mobile ? 'family1' : 'family2');
        if (pw.length < 8 || pw.length > 128) return bad(res, 400, 'Use a password of at least 8 characters.', 'password');
        const clash = await get('SELECT mobile, vehicle, obu_id FROM owners WHERE mobile = ? OR vehicle = ? OR obu_id = ?', [mobile, vehicle, obuId]);
        if (clash) {
            if (clash.mobile === mobile) return bad(res, 409, 'This mobile number is already registered. Log in instead.', 'mobile');
            if (clash.vehicle === vehicle) return bad(res, 409, 'This vehicle number is already registered.', 'vehicle');
            return bad(res, 409, 'OBU unit ' + obuId + ' is already linked to another vehicle.', 'obuId');
        }
        const { salt, hash } = hashPassword(pw);
        const r = await run('INSERT INTO owners (created_ts, name, mobile, vehicle, obu_id, family1, family2, pw_salt, pw_hash) VALUES (?,?,?,?,?,?,?,?,?)',
            [Date.now(), name, mobile, vehicle, obuId, family1, family2, salt, hash]);
        setCookie(res, newSession({ role: 'owner', ownerId: r.lastID }), SESSION_MS);
        res.json({ ok: true, profile: profile(await ownerById(r.lastID)) });
    } catch (e) { bad(res, 500, 'Registration failed: ' + e.message); }
});

api.post('/login', needJson, async (req, res) => {
    try {
        if (limited(req, 'login', 8, 5 * 60 * 1000)) return bad(res, 429, 'Too many login attempts. Wait 5 minutes and try again.');
        const b = req.body || {};
        const mobile = normMobile(b.mobile);
        const vehicle = normVehicle(b.vehicle);
        const pw = String(b.password || '');
        const o = mobile && vehicle ? await get('SELECT * FROM owners WHERE mobile = ? AND vehicle = ?', [mobile, vehicle]) : null;
        const ok = o ? checkPassword(pw, o.pw_salt, o.pw_hash) : (checkPassword(pw, DUMMY.salt, DUMMY.hash), false);
        if (!ok) return bad(res, 401, 'Mobile number, vehicle number or password is wrong.');
        // "Remember me" (default on): keep the login after the browser closes; off = browser-session cookie
        setCookie(res, newSession({ role: 'owner', ownerId: o.id }), b.remember === false ? null : SESSION_MS);
        res.json({ ok: true, profile: profile(o) });
    } catch (e) { bad(res, 500, 'Login failed: ' + e.message); }
});

api.post('/logout', (req, res) => {
    const s = sessionOf(req);
    if (s) sessions.delete(s.token);
    setCookie(res, '', 0);
    res.json({ ok: true });
});

// Control-room operator: full, unfiltered SCADA view. Only from a browser on this PC (localhost).
api.get('/operator', (req, res) => {
    if (!isLoopback(req)) return res.status(403).type('text').send('The operator console opens only on the SCADA PC itself (http://localhost:1880). Vehicle owners: log in on the start page.');
    setCookie(res, newSession({ role: 'operator', ownerId: null }), SESSION_MS);
    res.redirect('/dashboard/overview');
});

api.get('/me', async (req, res) => {
    try {
        const s = sessionOf(req);
        if (!s) return bad(res, 401, 'Not logged in');
        res.setHeader('Cache-Control', 'no-store');
        if (s.role === 'operator') return res.json({ ok: true, role: 'operator', plates: await plates() });
        const o = await ownerById(s.ownerId);
        if (!o) { sessions.delete(s.token); return bad(res, 401, 'Account no longer exists'); }
        const sos = await all('SELECT ts, alert_type, recipient, maps_url FROM sos_messages WHERE owner_id = ? AND ts > ? ORDER BY ts DESC LIMIT 10',
            [o.id, Date.now() - SOS_RECENT_MS]);
        res.json(Object.assign({ ok: true, role: 'owner', plates: await plates(), sosRecent: sos }, profile(o)));
    } catch (e) { bad(res, 500, e.message); }
});

// ---------- profile & settings (owner only)
// Partial update: only the fields present in the body change. family2 = '' removes contact 2.
api.post('/profile', needJson, async (req, res) => {
    try {
        const me = await ownerOf(req, res); if (!me) return;
        const b = req.body || {};
        const o = me.o;
        const has = (k) => Object.prototype.hasOwnProperty.call(b, k);
        const set = {};
        if (has('name')) {
            set.name = normName(b.name);
            if (!set.name) return bad(res, 400, 'Enter your full name (letters only, 2–60 characters).', 'name');
        }
        if (has('family1')) {
            set.family1 = normMobile(b.family1);
            if (!set.family1) return bad(res, 400, 'Enter a valid 10-digit family emergency number.', 'family1');
        }
        if (has('family2')) {
            set.family2 = b.family2 ? normMobile(b.family2) : null;
            if (b.family2 && !set.family2) return bad(res, 400, 'Family number 2 is not a valid 10-digit mobile number.', 'family2');
        }
        for (const i of [1, 2]) {
            const nk = 'family' + i + 'Name';
            const rk = 'family' + i + 'Rel';
            if (has(nk)) {
                const raw = String(b[nk] || '').trim();
                set['family' + i + '_name'] = raw ? normName(raw) : '';
                if (set['family' + i + '_name'] === null) return bad(res, 400, 'Contact name: letters only, 2–60 characters.', nk);
            }
            if (has(rk)) {
                set['family' + i + '_rel'] = normRelation(b[rk]);
                if (set['family' + i + '_rel'] === null) return bad(res, 400, 'Choose a relation from the list.', rk);
            }
        }
        const opt = [
            ['email', 'email', normEmail, 'Enter a valid email address, for example name@example.com.'],
            ['dob', 'dob', (v) => normDob(v), 'Enter a real date of birth (age ' + MIN_AGE_Y + ' or more).'],
            ['bloodGroup', 'blood_group', normBlood, 'Choose a blood group from the list.'],
            ['licence', 'licence', normLicence, 'Enter a driving licence number like KA01 20110012345.'],
            ['address', 'address', (v) => normText(v, ADDRESS_MAX), 'Address is too long (at most ' + ADDRESS_MAX + ' characters).'],
            ['medical', 'medical', (v) => normText(v, MEDICAL_MAX), 'Medical notes are too long (at most ' + MEDICAL_MAX + ' characters).']
        ];
        for (const [k, col, fn, msg] of opt) {
            if (!has(k)) continue;
            set[col] = fn(b[k]);
            if (set[col] === null) return bad(res, 400, msg, k);
        }
        // checks on the resulting contacts
        const f1 = 'family1' in set ? set.family1 : o.family1;
        const f2 = 'family2' in set ? set.family2 : o.family2;
        if (f1 === o.mobile || f2 === o.mobile) return bad(res, 400, 'A family number must be different from your own number.', f1 === o.mobile ? 'family1' : 'family2');
        if (f2 && f2 === f1) return bad(res, 400, 'Family number 2 is the same as number 1.', 'family2');
        if (!f2) {                                        // no contact 2: no name/relation either
            if (set.family2_name || set.family2_rel) return bad(res, 400, 'Enter a mobile number for contact 2, or remove the contact.', 'family2');
            set.family2 = null; set.family2_name = ''; set.family2_rel = '';
        }
        const cols = Object.keys(set);
        if (cols.length) {
            await run('UPDATE owners SET ' + cols.map((c) => c + ' = ?').join(', ') + ' WHERE id = ?',
                cols.map((c) => (set[c] === '' ? null : set[c])).concat([o.id]));
        }
        res.json({ ok: true, profile: profile(await ownerById(o.id)) });
    } catch (e) { bad(res, 500, 'Could not save: ' + e.message); }
});

api.post('/password', needJson, async (req, res) => {
    try {
        const me = await ownerOf(req, res); if (!me) return;
        if (limited(req, 'pw', 8, 5 * 60 * 1000)) return bad(res, 429, 'Too many attempts. Wait 5 minutes and try again.');
        const cur = String((req.body && req.body.current) || '');
        const next = String((req.body && req.body.next) || '');
        if (!checkPassword(cur, me.o.pw_salt, me.o.pw_hash)) return bad(res, 400, 'Current password is wrong.', 'current');
        if (next.length < 8 || next.length > 128) return bad(res, 400, 'Use a new password of at least 8 characters.', 'next');
        if (next === cur) return bad(res, 400, 'The new password must be different from the current one.', 'next');
        const { salt, hash } = hashPassword(next);
        await run('UPDATE owners SET pw_salt = ?, pw_hash = ? WHERE id = ?', [salt, hash, me.o.id]);
        endSessionsOf(me.o.id, me.s.token);              // other devices must log in again
        res.json({ ok: true });
    } catch (e) { bad(res, 500, 'Could not change the password: ' + e.message); }
});

api.post('/logout-all', async (req, res) => {
    const me = await ownerOf(req, res); if (!me) return;
    endSessionsOf(me.o.id, me.s.token);
    res.json({ ok: true });
});

api.get('/my-sos', async (req, res) => {
    try {
        const me = await ownerOf(req, res); if (!me) return;
        const rows = await all('SELECT ts, alert_type, recipient, maps_url, read_ts FROM sos_messages WHERE owner_id = ? ORDER BY ts DESC LIMIT 40', [me.o.id]);
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, messages: rows.map((r) => ({ ts: r.ts, alertType: r.alert_type, recipient: r.recipient, mapsUrl: r.maps_url, read: !!r.read_ts })) });
    } catch (e) { bad(res, 500, e.message); }
});

api.post('/delete-account', needJson, async (req, res) => {
    try {
        const me = await ownerOf(req, res); if (!me) return;
        if (limited(req, 'del', 5, 5 * 60 * 1000)) return bad(res, 429, 'Too many attempts. Wait 5 minutes and try again.');
        if (!checkPassword(String((req.body && req.body.password) || ''), me.o.pw_salt, me.o.pw_hash)) return bad(res, 400, 'Password is wrong.', 'password');
        await run('DELETE FROM sos_messages WHERE owner_id = ?', [me.o.id]);
        await run('DELETE FROM owners WHERE id = ?', [me.o.id]);
        endSessionsOf(me.o.id, null);
        setCookie(res, '', 0);
        res.json({ ok: true });
    } catch (e) { bad(res, 500, 'Could not delete the account: ' + e.message); }
});

// Family SOS inbox: the family member's mobile number AND the owner's vehicle number are both needed.
api.post('/sos-inbox', needJson, async (req, res) => {
    try {
        if (limited(req, 'inbox', 20, 5 * 60 * 1000)) return bad(res, 429, 'Too many lookups. Wait a few minutes.');
        const mobile = normMobile(req.body && req.body.mobile);
        const vehicle = normVehicle(req.body && req.body.vehicle);
        if (!mobile) return bad(res, 400, 'Enter your 10-digit mobile number.', 'mobile');
        if (!vehicle) return bad(res, 400, 'Enter the vehicle number of your family member.', 'vehicle');
        const rows = await all('SELECT id, ts, owner_name, vehicle, alert_type, lat, lon, maps_url, read_ts FROM sos_messages WHERE recipient = ? AND vehicle = ? ORDER BY ts DESC LIMIT 50',
            [mobile, vehicle]);
        if (rows.length) await run('UPDATE sos_messages SET read_ts = ? WHERE recipient = ? AND vehicle = ? AND read_ts IS NULL', [Date.now(), mobile, vehicle]);
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, messages: rows.map((r) => ({ id: r.id, ts: r.ts, ownerName: r.owner_name, vehicle: r.vehicle, alertType: r.alert_type, lat: r.lat, lon: r.lon, mapsUrl: r.maps_url, unread: !r.read_ts })) });
    } catch (e) { bad(res, 500, e.message); }
});

// ------------------------------------------------------------------ middleware for settings.js
// 1. /v2v/api/*  -> the API above
// 2. dashboard pages and the worldmap page need a login (owner or operator)
// 3. /v2v/status, /v2v/command, /v2v/export.csv: operator only
// The live data socket is gated separately by ioGate(). Every logged-in browser receives the same
// model; the per-owner view (own vehicle in full, others anonymous) is applied in shared.js.
const GATED = [/^\/dashboard(\/|$)/, /^\/worldmap(\/|$)/];
// fleet-wide raw data and vehicle commands: control-room operator only
const OPERATOR_ONLY = [/^\/v2v\/(status|command|export\.csv)$/];
function middleware (req, res, next) {
    const p = req.path || req.url;
    if (p.startsWith('/v2v/api/')) { req.url = req.url.slice('/v2v/api'.length); return api(req, res, () => { req.url = '/v2v/api' + req.url; next(); }); }
    if (OPERATOR_ONLY.some((re) => re.test(p))) {
        const s = sessionOf(req);
        if (s && s.role === 'operator') return next();
        return bad(res, s ? 403 : 401, s ? 'Operator only' : 'Log in first');
    }
    if (GATED.some((re) => re.test(p)) && !p.includes('/socket.io')) {
        if (sessionOf(req)) return next();
        if (req.method === 'GET' && req.accepts(['html', 'json']) === 'html') return res.redirect('/?next=' + encodeURIComponent(req.originalUrl || p));
        return bad(res, 401, 'Log in first');
    }
    next();
}

// socket.io middleware for Dashboard 2.0 (settings.dashboard.ioMiddleware)
function ioGate (socket, next) {
    const ok = sessionOf({ headers: socket.request.headers });
    if (ok) return next();
    const err = new Error('Log in first');
    err.data = { status: 401 };
    next(err);
}

module.exports = {
    middleware, ioGate, dispatchSos, SCHEMA, RELATIONS, BLOOD_GROUPS,
    normMobile, normVehicle, normName, normRelation, normBlood, normEmail, normDob, normLicence, normText,
    _sessions: sessions
};
