'use strict';
// Host test for the browser simulation in scada/node-red/ui/shared.js (simEngine, setSim/simSync, viewModel).
// shared.js is loaded the way build_flows.js loads it: V2V_CONFIG is replaced with the firmware constants
// parsed from firmware/v2v_obu/config.h (+ safety.h defaults), then the object is evaluated with new Function.
// window, localStorage, performance, timers, Date.now and Math.random are stubbed so ticks are deterministic.
// No dependencies. Run with:  node tests/host/test_sim_engine.js
const path = require('path');
const fs = require('fs');
const assert = require('assert');

const ROOT = path.join(__dirname, '..', '..');
const NR = path.join(ROOT, 'scada', 'node-red');
const FWDIR = path.join(ROOT, 'firmware', 'v2v_obu');
const BUILD = fs.readFileSync(path.join(NR, 'build_flows.js'), 'utf8');

let n = 0;
const ok = (cond, msg) => { assert.ok(cond, msg); n += 1; };
const must = (cond, msg) => { if (!cond) throw new Error(msg); };   // per-tick checks, summarised by one ok() per scenario

// ------------------------------------------------------------------ firmware constants, as build_flows.js
const FW = {};
for (const f of ['safety.h', 'config.h']) {
    for (const mm of fs.readFileSync(path.join(FWDIR, f), 'utf8').matchAll(/^\s*#define\s+([A-Z0-9_]+)\s+(-?[0-9]+(?:\.[0-9]+)?)\b/gm)) FW[mm[1]] = Number(mm[2]);
}
const keysSrc = BUILD.match(/const FW_KEYS = \[([\s\S]*?)\];/);
ok(keysSrc, 'FW_KEYS found in build_flows.js');
const FW_KEYS = [...keysSrc[1].matchAll(/'([A-Z0-9_]+)'/g)].map((x) => x[1]);
const CFG = {};
for (const k of FW_KEYS) { ok(k in FW, 'firmware constant ' + k + ' exists'); CFG[k] = FW[k]; }

// ------------------------------------------------------------------ stubbed browser
let clock = 1796400000000;   // Date.now()
let perf = 0;                // performance.now()
let rngState = 12345;
Math.random = () => { rngState = (rngState * 1103515245 + 12345) % 2147483648; return rngState / 2147483648; };
const timers = new Map(); let tid = 0;
const fakeSetInterval = (fn, ms) => { tid += 1; timers.set(tid, { fn, ms, next: perf + ms }); return tid; };
const fakeClearInterval = (id) => { timers.delete(id); };
// a browser never "catches up" missed interval runs: each due timer fires once per advance step
function advance (ms, stepMs = 250) {
    for (let e = 0; e < ms; e += stepMs) {
        clock += stepMs; perf += stepMs;
        for (const [id, t] of [...timers]) if (timers.has(id) && t.next <= perf) { t.next = perf + t.ms; t.fn(); }
    }
}
const store = {};
const localStorage = { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
const sstore = {};
const sessionStorage = { getItem: (k) => (k in sstore ? sstore[k] : null), setItem: (k, v) => { sstore[k] = String(v); }, removeItem: (k) => { delete sstore[k]; } };
const location = { search: '' };
const listeners = {};
const window = {
    addEventListener: (t, f) => { (listeners[t] = listeners[t] || []).push(f); },
    removeEventListener: (t, f) => { listeners[t] = (listeners[t] || []).filter((x) => x !== f); },
    dispatchEvent: (e) => { for (const f of (listeners[e.type] || []).slice()) f(e); return true; }
};
const performance = { now: () => perf };
class FakeDate extends Date { static now () { return clock; } }

function loadShared (cfg) {
    const src = fs.readFileSync(path.join(NR, 'ui', 'shared.js'), 'utf8').replace(/V2V_CONFIG/g, () => JSON.stringify(cfg));
    return new Function('window', 'localStorage', 'sessionStorage', 'location', 'performance', 'setInterval', 'clearInterval', 'Date',
        '"use strict"; return (' + src + ');')(window, localStorage, sessionStorage, location, performance, fakeSetInterval, fakeClearInterval, FakeDate);
}
const SHARED = loadShared(CFG);
// demo route from shared.js: every simulated vehicle must be on it (= on the road)
const ROUTE = JSON.parse(fs.readFileSync(path.join(NR, 'ui', 'shared.js'), 'utf8').match(/const ROUTE = (\[\[.*\]\])/)[1]);
const geoM = (a, b) => Math.hypot((b[0] - a[0]) * 111320, (b[1] - a[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));
function routeDist (lat, lon) {
    let best = Infinity;
    const kx = 111320 * Math.cos(lat * Math.PI / 180); const ky = 111320;
    for (let i = 0; i < ROUTE.length; i++) {
        const a = ROUTE[i]; const b = ROUTE[(i + 1) % ROUTE.length];
        const ax = (a[1] - lon) * kx; const ay = (a[0] - lat) * ky; const bx = (b[1] - lon) * kx; const by = (b[0] - lat) * ky;
        const dx = bx - ax; const dy = by - ay; const L = dx * dx + dy * dy || 1;
        const u = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L));
        best = Math.min(best, Math.hypot(ax + u * dx, ay + u * dy));
    }
    return best;
}

// a component instance: data + methods + computed getters, like Vue would build it
function makeComp (shared, me) {
    const c = Object.assign({}, shared.data.call({}));
    c.me = me;
    c.send = () => { throw new Error('send() must not be called by the simulation'); };
    for (const k of Object.keys(shared.methods)) c[k] = shared.methods[k];
    for (const k of Object.keys(shared.computed)) Object.defineProperty(c, k, { get: shared.computed[k].bind(c) });
    return c;
}
const OPERATOR = { ok: true, role: 'operator', plates: { 1: 'KA-01-AB-1234', 2: 'KA-02-CD-5678' } };
function freshEngine (shared, scn) {
    delete window.$v2vSim;
    const c = makeComp(shared, OPERATOR);
    const E = c.simEngine();
    if (scn) E.scenario(scn);
    return { c, E };
}
// run a scenario for `secs` seconds of 250 ms ticks; returns per-tick records
function runScenario (shared, scn, secs) {
    const { E } = freshEngine(shared, scn);
    const rec = [];
    const unsub = E.subscribe((s) => rec.push({ t: E.t, m: s.model, h: s.hist }));
    advance(secs * 1000);
    unsub();
    return { E, rec };
}

// ------------------------------------------------------------------ reference shapes from the real View model function
const vmSrc = BUILD.match(/const fnVM = func\('View model', body\(function \(\) \{([\s\S]*?)\n\}\), 2, 4\);/);
ok(vmSrc, 'View model function found in build_flows.js');
function liveModel () {
    const flowStore = {
        alarms: [{ key: '2:Crash / SOS', type: 'Crash / SOS', title: 'Crash detected · SOS sent', who: 'Vehicle 2', vehicle_id: 2, severity: 'CRITICAL', ts: 1, lat: 17.4, lon: 78.5, cleared: false, cleared_ts: null, acked: false, ack_ts: null, critical: true }],
        eventLog: [{ ts: 1, sev: 'CRITICAL', type: 'Crash / SOS', vid: 2, who: 'Vehicle 2', title: 'Crash detected · SOS sent', cleared: false }],
        hazards: [{ name: 'HAZ-1', lat: 17.4, lon: 78.5, count: 1 }]
    };
    const flow = { get: (k) => flowStore[k], set: (k, v) => { flowStore[k] = v; } };
    const veh = (id, slot) => ({ id, slot, lat: 17.4, lon: 78.5, speedKmh: 40, heading: 90, accel: -1.2, roll: 0.5, pitch: 0.2, gpsValid: true, sats: 9, hdop: 1.1, battery: 80, lowBattery: false, rssi: -70, snr: 8, pdr: 98, ageMs: 120, distance: 30, ttc: 3.2, warn: 1, hardBrake: true, crash: true, rollover: false, hazard: true, flags: 0 });
    const payload = { gateway: { gatewayId: 1, fw: 'x', uptime: 10, status: 7, neighbors: 1, rx: 10, tx: 12, crcErr: 0, rttMs: 30, acks: 1 }, vehicles: [veh(1, 0), veh(2, 1)] };
    const fn = new Function('msg', 'node', 'flow', 'global', 'env', vmSrc[1]);
    const out = fn({ topic: 'decoded', payload }, { log () {}, warn () {}, error () {} }, flow, { get: () => true }, { get: () => 'COM5' });
    return { model: out[0].payload, hist: out[1].payload };
}
const LIVE = liveModel();
// real time shows only OBUs that report now: a stale neighbour is dropped, and no vehicle at all while the gateway is offline
{
    const store = {};
    const flow = { get: (k) => store[k], set: (k, v) => { store[k] = v; } };
    const fn = new Function('msg', 'node', 'flow', 'global', 'env', vmSrc[1]);
    const nodeStub = { log () {}, warn () {}, error () {} };
    const v = (id, slot, ageMs) => ({ id, slot, lat: 17.4, lon: 78.5, speedKmh: 40, heading: 90, accel: 0, roll: 0, pitch: 0, gpsValid: true, sats: 9, hdop: 1, battery: 80, lowBattery: false, rssi: -70, snr: 8, pdr: 98, ageMs, distance: 30, ttc: null, warn: 0, hardBrake: false, crash: false, rollover: false, hazard: false, flags: 64 });
    const gw = { gatewayId: 2, fw: 'x', uptime: 10, status: 7, neighbors: 2, rx: 10, tx: 12, crcErr: 0, rttMs: 30, acks: 1 };
    const run = (msg) => fn(msg, nodeStub, flow, { get: () => true }, { get: () => 'COM5' });
    const on = run({ topic: 'decoded', payload: { gateway: gw, vehicles: [v(2, 0, 0), v(1, 1, 150), v(3, 2, 5000)] } })[0].payload;
    ok(on.vehicles.map((x) => x.id).join() === '1,2', 'live: only OBUs heard now are shown (stale neighbour dropped)');
    const off = run({ topic: 'status', payload: { online: false, errorSince: 1, lastOkTs: 1 } })[0].payload;
    ok(off.vehicles.length === 0 && off.link === null, 'live: gateway offline -> no vehicles and no link');
    const none = run({ topic: 'decoded', payload: { gateway: gw, vehicles: [] } })[0].payload;
    ok(none.vehicles.length === 0 && none.link === null, 'live: gateway online without OBU data -> no vehicles');
}
const sortedKeys = (o) => Object.keys(o).sort().join(',');
function sameKeys (sim, live, where, allowExtra) {
    must(sim && typeof sim === 'object', where + ' is an object');
    const missing = Object.keys(live).filter((k) => !(k in sim));
    must(!missing.length, where + ': missing ' + missing.join(','));
    if (!allowExtra) {
        const extra = Object.keys(sim).filter((k) => !(k in live));
        must(!extra.length, where + ': unexpected ' + extra.join(','));
    }
}
function sameTypes (sim, live, where) {
    for (const k of Object.keys(live)) {
        const lv = live[k]; const sv = sim[k];
        if (lv === null || sv === null || Array.isArray(lv)) continue;
        must(typeof sv === typeof lv, where + '.' + k + ': ' + typeof sv + ' vs live ' + typeof lv);
    }
}
function checkShape (m, h) {
    const L = LIVE.model;
    sameKeys(m, L, 'model');
    sameKeys(m.conn, L.conn, 'conn'); sameTypes(m.conn, L.conn, 'conn');
    sameKeys(m.gateway, L.gateway, 'gateway'); sameTypes(m.gateway, L.gateway, 'gateway');
    sameKeys(m.source, L.source, 'source', true);
    // a convoy of OBU vehicles, never more than the gateway register map can report (GW_NUM_SLOTS)
    must(m.vehicles.length === Math.min(4, CFG.GW_NUM_SLOTS), CFG.GW_NUM_SLOTS + ' vehicles (one per gateway slot)');
    must(m.vehicles.map((v) => v.slot).join() === m.vehicles.map((v, i) => i).join(), 'slots 0..n-1, slot 0 = gateway');
    must(m.gateway.neighbors === m.vehicles.length - 1, 'gateway.neighbors');
    for (const v of m.vehicles) {
        sameKeys(v, L.vehicles[0], 'vehicle ' + v.id); sameTypes(v, L.vehicles[0], 'vehicle ' + v.id);
        for (const e of v.events) sameKeys(e, L.vehicles[0].events[0], 'vehicle event');
        must(new Set(v.events.map((e) => e.text)).size === v.events.length, 'vehicle event texts unique (used as Vue keys)');
    }
    sameKeys(m.link, L.link, 'link'); sameTypes(m.link, L.link, 'link');
    sameKeys(m.linkQuality, L.linkQuality, 'linkQuality');
    sameKeys(m.safety, L.safety, 'safety');
    for (const i of m.safety.items) sameKeys(i, L.safety.items[0], 'safety item');
    sameKeys(m.alarms, L.alarms, 'alarms');
    for (const a of m.alarms.list) { sameKeys(a, L.alarms.list[0], 'alarm'); sameTypes(a, L.alarms.list[0], 'alarm'); }
    for (const e of m.events) { sameKeys(e, L.events[0], 'event'); sameTypes(e, L.events[0], 'event'); }
    for (const z of m.hazards) { sameKeys(z, L.hazards[0], 'hazard'); sameTypes(z, L.hazards[0], 'hazard'); }
    must(m.system.length === L.system.length && m.system.map((s) => s.k).join() === L.system.map((s) => s.k).join(), 'system rows match');
    for (const s of m.system) sameKeys(s, L.system[0], 'system row');
    sameKeys(h, LIVE.hist, 'hist');
    for (const id of Object.keys(h.v)) sameKeys(h.v[id], LIVE.hist.v[Object.keys(LIVE.hist.v)[0]], 'hist.v.' + id);
}
// walk everything: no NaN / Infinity / undefined anywhere
function walk (x, where) {
    if (typeof x === 'number') { if (!Number.isFinite(x)) throw new Error('non-finite number at ' + where); return; }
    if (x === undefined) throw new Error('undefined at ' + where);
    if (x && typeof x === 'object') for (const k of Object.keys(x)) walk(x[k], where + '.' + k);
}
function checkSane (m, h) {
    walk(m, 'model'); walk(h, 'hist');
    for (const v of m.vehicles) {
        if (v.speed < 0) throw new Error('negative speed ' + v.speed);
        if (v.pdr !== null && (v.pdr < 0 || v.pdr > 100)) throw new Error('pdr out of range ' + v.pdr);
        if (v.distance !== null && v.distance < 3) throw new Error('vehicles closer than 3 m: ' + v.distance);
        if (![0, 1, 2].includes(v.warn)) throw new Error('bad warn ' + v.warn);
    }
    if (m.link.pdr < 0 || m.link.pdr > 100) throw new Error('link pdr ' + m.link.pdr);
    for (const p of h.pdr) if (p !== null && (p < 0 || p > 100)) throw new Error('hist pdr ' + p);
    for (const id of Object.keys(h.v)) for (const s of h.v[id].spd) if (s < 0) throw new Error('hist speed ' + s);
    const len = h.t.length;
    for (const k of ['txr', 'rxr', 'pdr', 'rssi', 'snr', 'dist']) if (h[k].length !== len) throw new Error('hist.' + k + ' length');
    for (const id of Object.keys(h.v)) if (h.v[id].spd.length !== len || h.v[id].acc.length !== len) throw new Error('hist.v length');
}
const dedupe = (a) => a.filter((x, i) => i === 0 || x !== a[i - 1]);
const isSubseq = (want, seq) => { let i = 0; for (const s of seq) if (s === want[i]) i += 1; return i === want.length; };

// ------------------------------------------------------------------ per-scenario checks
const SCN = ['normal', 'closing', 'brake', 'hazard', 'crash'];
const runs = {};
for (const scn of SCN) {
    const { E, rec } = runScenario(SHARED, scn, 85);   // two full 40 s cycles plus a bit
    runs[scn] = rec;
    ok(E.name === scn, scn + ': engine runs the scenario');
    ok(rec.length >= 335, scn + ': one model per 250 ms tick (' + rec.length + ')');
    let badShape = null; let badSane = null;
    for (const r of rec) {
        try { checkShape(r.m, r.h); } catch (e) { badShape = badShape || e.message; }
        try { checkSane(r.m, r.h); } catch (e) { badSane = badSane || e.message; }
    }
    ok(!badShape, scn + ': model shape matches the View model on every tick: ' + badShape);
    ok(!badSane, scn + ': values sane on every tick: ' + badSane);

    // warnings follow the firmware FCW rule (safety.cpp): critical if TTC <= TTC_CRITICAL_S, caution if TTC <=
    // TTC_CAUTION_S or headway < HEADWAY_MIN_S, none below MIN_SPEED_FCW; a drop waits WARN_HOLD_MS (fcw_hyst_update
    // keeps the highest pending level, so 2 -> 1 -> 0 can take up to two hold periods)
    const holdTicks = Math.ceil(CFG.WARN_HOLD_MS / 250) + 1;
    const raws = [];
    let warnErr = null;
    rec.forEach((r, i) => {
        const [v1, v2] = r.m.vehicles;
        const s1 = v1.speed / 3.6; const ttc = v2.ttc; const gap = v2.distance;
        const near = Math.abs(s1 - CFG.MIN_SPEED_FCW) < 0.05 || (s1 > 0 && Math.abs(gap / s1 - CFG.HEADWAY_MIN_S) < 0.03);
        const raw = s1 < CFG.MIN_SPEED_FCW ? 0 : (ttc !== null && ttc <= CFG.TTC_CRITICAL_S ? 2 : ((ttc !== null && ttc <= CFG.TTC_CAUTION_S) || gap / s1 < CFG.HEADWAY_MIN_S ? 1 : 0));
        raws.push(raw);
        if (near) return;
        const recent = Math.max(...raws.slice(Math.max(0, i - 2 * holdTicks), i + 1));
        const recent1 = Math.max(...raws.slice(Math.max(0, i - holdTicks), i + 1));
        if (v1.warn < raw) warnErr = warnErr || ('t=' + r.t.toFixed(2) + ' warn ' + v1.warn + ' below raw ' + raw + ' (ttc ' + ttc + ')');
        if (v1.warn > recent) warnErr = warnErr || ('t=' + r.t.toFixed(2) + ' warn ' + v1.warn + ' held too long');
        if (ttc !== null && ttc <= CFG.TTC_CRITICAL_S && v1.warn !== 2) warnErr = warnErr || ('ttc ' + ttc + ' but warn ' + v1.warn);
        if (v1.warn === 2 && recent1 !== 2) warnErr = warnErr || ('warn 2 without ttc <= ' + CFG.TTC_CRITICAL_S);
        if (v2.warn !== 0) warnErr = warnErr || 'the vehicle ahead must not get a forward collision warning';
        if (r.m.link.warn !== Math.max(v1.warn, v2.warn)) warnErr = warnErr || 'link.warn';
        if (v1.ttc !== null || v1.distance !== null) warnErr = warnErr || 'gateway vehicle carries no ttc/distance';
    });
    ok(!warnErr, scn + ': warn agrees with the TTC thresholds from config.h: ' + warnErr);

    // hard braking flag follows the simulated deceleration (HARD_BRAKE_MS2 for HARD_BRAKE_TIME_MS, held FLAG_HOLD_MS)
    const holdHb = Math.ceil(CFG.FLAG_HOLD_MS / 250) + 2;
    let hbErr = null;
    for (const id of [1, 2]) {
        const vs = rec.map((r) => r.m.vehicles[id - 1]);
        vs.forEach((v, i) => {
            const decel = (k) => k >= 0 && vs[k].accel < CFG.HARD_BRAKE_MS2 + 0.15;
            if (v.hardBrake) {
                let seen = false;
                for (let k = i; k >= Math.max(0, i - holdHb); k--) if (decel(k)) seen = true;
                if (!seen) hbErr = hbErr || ('v' + id + ' hardBrake without deceleration at t=' + rec[i].t.toFixed(2));
            }
            const strong = (k) => k >= 0 && vs[k].accel < CFG.HARD_BRAKE_MS2 - 0.3 && vs[k].speed / 3.6 > CFG.HARD_BRAKE_MIN_SPEED_MS + 0.2;
            if (strong(i) && strong(i - 1) && !v.hardBrake) hbErr = hbErr || ('v' + id + ' decelerating ' + v.accel + ' m/s² without hardBrake at t=' + rec[i].t.toFixed(2));
        });
    }
    ok(!hbErr, scn + ': hardBrake consistent with the deceleration: ' + hbErr);

    // alarms: one per key, active alarm <=> its condition, events alternate raise/clear per key (no spam)
    let alErr = null;
    const cond = (v, type) => ({ 'Crash / SOS': v.crash, 'Collision risk': v.warn === 2, 'Hard braking': v.hardBrake, 'Road hazard': v.hazard })[type];
    const lastEv = {};
    let prevTopTs = -1; const seenEv = new Set();
    for (const r of rec) {
        const m = r.m;
        const keys = m.alarms.list.map((a) => a.key);
        if (new Set(keys).size !== keys.length) alErr = alErr || 'duplicate alarm keys';
        if (m.alarms.active !== m.alarms.list.length) alErr = alErr || 'alarms.active';
        if (m.alarms.critical !== m.alarms.list.filter((a) => a.sev === 'CRITICAL').length) alErr = alErr || 'alarms.critical';
        for (const a of m.alarms.list) {
            const v = m.vehicles.find((x) => x.id === a.vid);
            if (!cond(v, a.type)) alErr = alErr || ('alarm ' + a.key + ' active without its condition');
            if (a.key !== a.vid + ':' + a.type) alErr = alErr || 'alarm key format';
        }
        for (const v of m.vehicles) for (const type of ['Crash / SOS', 'Collision risk', 'Hard braking', 'Road hazard']) {
            if (cond(v, type) && !keys.includes(v.id + ':' + type)) alErr = alErr || ('condition ' + type + ' on vehicle ' + v.id + ' without alarm');
        }
        // new events this tick (events are newest first; walk oldest -> newest)
        const evId = (e) => e.ts + '|' + e.vid + ':' + e.type + '|' + e.cleared;
        const fresh = m.events.filter((e) => !seenEv.has(evId(e)));
        for (const e of fresh.slice().reverse()) {
            const k = e.vid + ':' + e.type;
            if (lastEv[k] !== undefined && lastEv[k] === e.cleared) alErr = alErr || ('event spam: ' + k + ' cleared=' + e.cleared + ' twice');
            if (lastEv[k] === undefined && e.cleared) alErr = alErr || ('cleared before raised: ' + k);
            lastEv[k] = e.cleared;
        }
        m.events.forEach((e) => seenEv.add(evId(e)));
        if (m.events.length > 50) alErr = alErr || 'events capped at 50';
        if (m.events.length && m.events[0].ts < prevTopTs) alErr = alErr || 'events newest first';
        if (m.events.length) prevTopTs = m.events[0].ts;
    }
    ok(!alErr, scn + ': alarm/event bookkeeping: ' + alErr);

    // continuity: no jumps in gap or speed (cycle wrap included); x jumps only at the 2 km road wrap
    let ctErr = null;
    for (let i = 1; i < rec.length; i++) {
        const a = rec[i - 1].m; const b = rec[i].m; const dt = rec[i].t - rec[i - 1].t;
        const g0 = a.vehicles[1].distance; const g1 = b.vehicles[1].distance;
        const vmax = Math.max(a.vehicles[0].speed, a.vehicles[1].speed, b.vehicles[0].speed, b.vehicles[1].speed) / 3.6;
        if (Math.abs(g1 - g0) > vmax * dt + 0.3) ctErr = ctErr || ('gap jump ' + g0 + ' -> ' + g1 + ' at t=' + rec[i].t.toFixed(2));
        for (let k = 0; k < b.vehicles.length; k++) {
            const dv = Math.abs(b.vehicles[k].speed - a.vehicles[k].speed) / 3.6 / dt;
            if (dv > 4.5 * 9.81) ctErr = ctErr || ('speed jump v' + (k + 1) + ' ' + a.vehicles[k].speed + ' -> ' + b.vehicles[k].speed + ' at t=' + rec[i].t.toFixed(2));
        }
        // the route is a closed loop: consecutive positions are never further apart than the distance driven
        const dx = geoM([a.vehicles[0].lat, a.vehicles[0].lon], [b.vehicles[0].lat, b.vehicles[0].lon]);
        const vmax0 = Math.max(a.vehicles[0].speed, b.vehicles[0].speed) / 3.6;
        if (dx > vmax0 * dt + 1) ctErr = ctErr || ('position jump ' + dx.toFixed(1) + ' m');
        for (const v of b.vehicles) {
            const p = a.vehicles.find((x) => x.id === v.id); const d = geoM([p.lat, p.lon], [v.lat, v.lon]);
            if (d > Math.max(p.speed, v.speed) / 3.6 * dt + 1) ctErr = ctErr || ('vehicle ' + v.id + ' position jump ' + d.toFixed(1) + ' m');
            if (v.distance !== null && p.distance !== null && Math.abs(v.distance - p.distance) > 25 * dt + 0.5) ctErr = ctErr || ('vehicle ' + v.id + ' distance jump');
        }
        for (const v of b.vehicles) { const off = routeDist(v.lat, v.lon); if (off > 1.5) ctErr = ctErr || ('vehicle ' + v.id + ' off the road by ' + off.toFixed(1) + ' m'); }
    }
    ok(!ctErr, scn + ': motion continuous: ' + ctErr);
}

// no spinning: a vehicle's heading never turns faster than a car through a junction (the route has no U-turn)
{
    const ROUTE_TURN_DEG_S = 75;
    for (const scn of Object.keys(runs)) {
        let e = null; let worst = 0;
        const rec = runs[scn];
        for (let i = 1; i < rec.length; i++) {
            const dt = rec[i].t - rec[i - 1].t;
            for (const v of rec[i].m.vehicles) {
                const p = rec[i - 1].m.vehicles.find((x) => x.id === v.id);
                const d = Math.abs(((v.heading - p.heading + 540) % 360) - 180);
                const rate = d / dt; worst = Math.max(worst, rate);
                if (rate > ROUTE_TURN_DEG_S) e = e || ('vehicle ' + v.id + ' turns ' + rate.toFixed(0) + ' deg/s at t=' + rec[i].t.toFixed(2));
            }
        }
        ok(!e, scn + ': no vehicle spins (max ' + worst.toFixed(0) + ' deg/s): ' + e);
    }
}
// GPS heading is held while a vehicle (almost) stands still, so it does not spin on the map
{
    window.$v2vHd = {};
    const sh = (h, spd) => SHARED.methods.steadyHeadings({ source: { kind: 'live' }, vehicles: [{ id: 7, heading: h, speed: spd, dir: 'x' }] }).vehicles[0];
    sh(90, 40);
    ok(sh(250, 2).heading === 90 && sh(10, 0).heading === 90, 'slow vehicle keeps its last good heading');
    ok(sh(180, 30).heading === 180, 'moving vehicle reports its heading again');
    ok(SHARED.methods.steadyHeadings(null) === null, 'steadyHeadings(null)');
}

// the extra vehicles keep a safe distance: no forward collision warning on Vehicle 3 or 4, convoy order kept
for (const scn of Object.keys(runs)) {
    let e = null;
    for (const r of runs[scn]) {
        const [v1, v2, v3, v4] = r.m.vehicles;
        if (v3 && v3.warn !== 0) e = e || 'Vehicle 3 warn ' + v3.warn;
        if (v4 && v4.warn !== 0) e = e || 'Vehicle 4 warn ' + v4.warn + ' at t=' + r.t.toFixed(2);
        if (v3 && !(v3.distance > v2.distance + 30)) e = e || 'Vehicle 3 not well ahead of Vehicle 2 (' + v3.distance + ' vs ' + v2.distance + ')';
        if (v4 && !(v4.distance >= 20)) e = e || 'Vehicle 4 too close behind Vehicle 1 (' + v4.distance + ' m)';
    }
    ok(!e, scn + ': Vehicles 3 and 4 drive safely in the convoy: ' + e);
}
ok(runs.crash.some((r) => r.m.vehicles[3] && r.m.vehicles[3].speed === 0), 'crash: Vehicle 4 stops behind Vehicle 1');

// expected safety states per scenario
const states = (scn) => dedupe(runs[scn].map((r) => r.m.safety.state));
ok(states('normal').join() === 'SAFE', 'normal: always SAFE (' + states('normal').join('>') + ')');
ok(runs.normal.every((r) => r.m.alarms.list.length === 0), 'normal: no alarms');
ok(isSubseq(['SAFE', 'WARNING', 'CRITICAL', 'SAFE', 'WARNING', 'CRITICAL'], states('closing')), 'closing: SAFE -> WARNING -> CRITICAL each cycle (' + states('closing').join('>') + ')');
ok(runs.closing.some((r) => r.m.safety.state === 'CRITICAL' && /Collision risk: critical/.test(r.m.safety.title) && r.m.vehicles[0].events.some((e) => e.text === 'COLLISION RISK: CRITICAL')), 'closing: critical collision risk shown');
ok(runs.closing.some((r) => r.m.safety.state === 'WARNING' && r.m.vehicles[0].events.some((e) => e.text === 'COLLISION RISK: CAUTION')), 'closing: caution shown');
ok(runs.brake.some((r) => r.m.vehicles[1].hardBrake && r.m.vehicles[1].events.some((e) => e.text === 'HARD BRAKING') && /Emergency braking by Vehicle 2/.test(r.m.safety.title) && r.m.alarms.list.some((a) => a.key === '2:Hard braking')), 'brake: HARD BRAKING on Vehicle 2');
ok(runs.brake.every((r) => !r.m.vehicles[0].hardBrake), 'brake: Vehicle 1 does not brake hard');
ok(runs.hazard.some((r) => r.m.vehicles[0].hazard && r.m.vehicles[0].events.some((e) => e.text === 'ROAD HAZARD') && /Road hazard reported by Vehicle 1/.test(r.m.safety.title) && r.m.alarms.list.some((a) => a.key === '1:Road hazard')), 'hazard: ROAD HAZARD on Vehicle 1');
const hzLast = runs.hazard[runs.hazard.length - 1].m.hazards;
ok(hzLast.length >= 1 && hzLast.every((z) => /^HAZ-\d+$/.test(z.name) && z.count >= 1), 'hazard: hazards[] entry (' + JSON.stringify(hzLast[0]) + ')');
ok(new Set(hzLast.map((z) => z.name)).size === hzLast.length && hzLast.length <= 8, 'hazard: unique names, capped');
ok(runs.crash.some((r) => r.m.vehicles[1].crash && r.m.vehicles[1].speed === 0 && r.m.vehicles[1].events.some((e) => e.text === 'CRASH · SOS') && r.m.safety.state === 'CRITICAL' && /^SOS: crash detected on Vehicle 2/.test(r.m.safety.title) && r.m.alarms.list.some((a) => a.key === '2:Crash / SOS' && a.sev === 'CRITICAL' && a.critical)), 'crash: CRASH SOS + CRITICAL');
ok(runs.crash.some((r) => r.m.vehicles[1].crash) && runs.crash.some((r, i) => i > 0 && runs.crash[i - 1].m.vehicles[1].crash && !r.m.vehicles[1].crash), 'crash: SOS ends within the cycle');

// alarms clear when their condition ends, with a "cleared" event
for (const [scn, key] of [['closing', '1:Collision risk'], ['brake', '2:Hard braking'], ['hazard', '1:Road hazard'], ['crash', '2:Crash / SOS']]) {
    const rec = runs[scn];
    const iOn = rec.findIndex((r) => r.m.alarms.list.some((a) => a.key === key));
    const iOff = rec.findIndex((r, i) => i > iOn && !r.m.alarms.list.some((a) => a.key === key));
    ok(iOn >= 0 && iOff > iOn, scn + ': alarm ' + key + ' raised and cleared');
    ok(rec[iOff].m.events.some((e) => e.cleared && e.vid + ':' + e.type === key && e.ts === rec[iOff].m.ts), scn + ': cleared event logged for ' + key);
    const cleared = rec[iOff].m.events.find((e) => e.cleared && e.vid + ':' + e.type === key);
    const raised = rec[iOn].m.alarms.list.find((a) => a.key === key);
    ok(cleared.sev === raised.sev && cleared.title === raised.title, scn + ': cleared event keeps severity/title (as the Alarm logic)');
}

// ------------------------------------------------------------------ the engine uses V2V_CONFIG, not literals
{
    const alt = Object.assign({}, CFG, { TTC_CRITICAL_S: 3.0, TTC_CAUTION_S: 6.0 });
    const { rec } = runScenario(loadShared(alt), 'closing', 41);
    const ttc = (r) => r.m.vehicles[1].ttc; const w = (r) => r.m.vehicles[0].warn;
    ok(rec.every((r) => !(ttc(r) !== null && ttc(r) <= 3.0) || w(r) === 2), 'alt config: ttc <= 3.0 -> critical');
    ok(rec.some((r) => ttc(r) !== null && ttc(r) > CFG.TTC_CRITICAL_S && ttc(r) <= 3.0 && w(r) === 2), 'alt config: thresholds come from V2V_CONFIG, not literals');
    ok(rec.some((r) => ttc(r) !== null && ttc(r) > CFG.TTC_CAUTION_S && ttc(r) <= 6.0 && w(r) === 1), 'alt config: caution threshold from V2V_CONFIG');
}

// ------------------------------------------------------------------ history cap
{
    const { E } = freshEngine(SHARED, 'normal');
    let last = null;
    const unsub = E.subscribe((s) => { last = s; });
    ok(last.h === undefined && last.hist.t.length === 60, 'pre-filled 2 min of history (60 samples)');
    advance(700 * 1000);
    ok(last.hist.t.length === 300, 'history capped at 300 samples (' + last.hist.t.length + ')');
    checkSane(last.model, last.hist);
    ok(last.hist.t.every((t, i) => i === 0 || t > last.hist.t[i - 1]), 'history timestamps increase');
    unsub();
}

// ------------------------------------------------------------------ subscribe / unsubscribe and timers
{
    for (const id of [...timers.keys()]) timers.delete(id);
    const { E } = freshEngine(SHARED, 'closing');
    let a = 0; let b = 0;
    const ua = E.subscribe(() => { a += 1; });
    const ub = E.subscribe(() => { b += 1; });
    ok(timers.size === 1 && E.timer !== null, 'one engine timer for two subscribers');
    advance(1000);
    ok(a >= 5 && b >= 5, 'both subscribers get ticks');
    ua();
    ok(timers.size === 1, 'timer stays while a subscriber is left');
    const a0 = a; advance(1000);
    ok(a === a0 && b > 5, 'unsubscribed callback gets nothing');
    ub(); ub();
    ok(timers.size === 0 && E.timer === null, 'last unsubscribe stops the timer (double unsubscribe is harmless)');
    const b0 = b; advance(2000);
    ok(b === b0, 'no ticks after unsubscribe');
    // resumed after a long pause: scenario restarts (fresh event times), no stale snapshot
    advance(10000);
    let snap = null;
    const uc = E.subscribe((s) => { snap = s; });
    ok(snap && snap.model.ts === clock && snap.model.events.every((e) => e.ts === clock), 'resubscribe after a pause starts fresh');
    // hidden tab: one late tick (60 s) moves simulated time by at most 1 s
    const t0 = E.t; perf += 60000; clock += 60000;
    for (const t of timers.values()) { t.next = perf + t.ms; t.fn(); }
    ok(E.t - t0 <= 1.0001 && E.t > t0, 'large dt is capped at 1 s (' + (E.t - t0).toFixed(3) + ')');
    checkSane(snap.model, snap.hist);
    uc();
    ok(timers.size === 0, 'timer stopped again');
}

// ------------------------------------------------------------------ scenario switch resets state
{
    const { E } = freshEngine(SHARED, 'hazard');
    let s = null;
    const u = E.subscribe((x) => { s = x; });
    advance(60000);
    ok(s.model.hazards.length >= 1 && s.model.events.length >= 1, 'hazard run has hazards and events');
    const tSwitch = clock;
    E.scenario('crash');
    ok(E.name === 'crash' && s.model.hazards.length === 0, 'switch: hazards cleared');
    ok(s.model.events.every((e) => e.ts >= tSwitch) && s.model.alarms.list.every((a) => a.ts >= tSwitch), 'switch: events and alarms start afresh');
    ok(s.hist.t.length === 60 && s.hist.t[s.hist.t.length - 1] <= tSwitch, 'switch: history re-filled');
    E.scenario('crash');
    ok(E.name === 'crash', 'same scenario again is a no-op');
    E.scenario('bogus');
    ok(E.name === 'closing', 'unknown scenario falls back to closing');
    u();
}

// ------------------------------------------------------------------ component lifecycle: setSim, storage sync, guards, leaks
{
    for (const id of [...timers.keys()]) timers.delete(id);
    delete window.$v2vSim;
    for (const k of Object.keys(store)) delete store[k];
    const shell = makeComp(SHARED, OPERATOR);
    const page = makeComp(SHARED, OPERATOR);
    SHARED.mounted.call(shell); SHARED.mounted.call(page);
    ok(timers.size === 2 && !window.$v2vSim, 'live mode: only the two clock timers, no engine');
    // a live frame is shown
    SHARED.watch.msg.handler.call(page, { topic: 'v2v/model', payload: LIVE.model });
    ok(page.mRaw === LIVE.model && page.canSend, 'live frame shown, commands allowed');
    shell.setSim(true, 'brake');
    ok(sstore['v2v-sim'] === '1' && sstore['v2v-sim-scn'] === 'brake' && !('v2v-sim' in store), 'setSim stores the choice for this window only (sessionStorage)');
    ok(shell.simOn && page.simOn && window.$v2vSim.name === 'brake', 'both components switch to the brake simulation');
    ok(timers.size === 3, 'one engine timer shared by both components');
    ok(page.mRaw && page.mRaw.source.kind === 'sim' && page.mRaw !== LIVE.model, 'page shows the simulated model');
    ok(page.canSend === false && page.online === true, 'canSend is false while the simulation runs');
    SHARED.watch.msg.handler.call(page, { topic: 'v2v/model', payload: LIVE.model });
    ok(page.mRaw !== LIVE.model, 'live frames are ignored during the simulation');
    advance(1000);
    ok(page.mRaw === shell.mRaw && page.hRaw === shell.hRaw, 'shell and page see the same simulated world');
    // another window (e.g. the live window) changing its own mode must not affect this one
    window.dispatchEvent({ type: 'storage', key: 'v2v-sim' });
    ok(shell.simOn && page.simOn && window.$v2vSim.name === 'brake' && timers.size === 3, 'storage events from other windows change nothing (per-window mode)');
    shell.setSim(true, 'crash');
    ok(window.$v2vSim.name === 'crash' && page.simScenario === 'crash' && timers.size === 3, 'scenario change reaches every component of this window');
    // page navigates away
    SHARED.unmounted.call(page);
    ok(timers.size === 2 && window.$v2vSim.subs.length === 1, 'unmounted page: its clock and subscription are gone, engine still runs for the shell');
    // this window turns the simulation off
    shell.setSim(false);
    ok(!shell.simOn && shell.mRaw === null && timers.size === 1 && window.$v2vSim.timer === null, 'simulation off: engine timer stopped, model cleared until the next live frame');
    ok(shell.streamOk === false, 'no stale simulated data after switching back to live');
    SHARED.unmounted.call(shell);
    ok(timers.size === 0, 'all timers released');
    ok(Object.values(listeners).every((l) => l.length === 0), 'all window listeners removed');
}

// ------------------------------------------------------------------ owner view of a simulated model
{
    // a crash-scenario moment with alarms on both vehicles
    const rec = runs.crash;
    const r = rec.find((x) => x.m.alarms.list.some((a) => a.vid === 1) && x.m.alarms.list.some((a) => a.vid === 2));
    ok(r, 'crash run has alarms on both vehicles at once');
    for (const own of [1, 2]) {
        const other = own === 1 ? 2 : 1;
        const me = { ok: true, role: 'owner', obuId: own, vehicle: 'KA-0' + own, plates: { 1: 'KA-01', 2: 'KA-02' } };
        const c = makeComp(SHARED, me);
        const vm = c.viewModel(r.m);
        const mine = vm.vehicles.find((v) => v.id === own); const oth = vm.vehicles.find((v) => v.id === other);
        ok(mine.mine && !mine.anon && mine.plate === 'KA-0' + own && (own === 1 ? mine.battery === 84 : mine.rssi !== null), 'owner ' + own + ': own vehicle in full');
        ok(oth.anon && oth.battery === null && oth.accel === null && oth.rssi === null && oth.snr === null && oth.pdr === null && oth.ttc === null && oth.roll === null, 'owner ' + own + ': other vehicle anonymous (no battery/accel/rssi)');
        ok(oth.speed !== null && oth.lat === r.m.vehicles[other - 1].lat, 'owner ' + own + ': other vehicle keeps position and speed');
        ok(vm.alarms.list.length > 0 && vm.alarms.list.every((a) => a.vid === own) && vm.alarms.active === vm.alarms.list.length, 'owner ' + own + ': alarms only for own vehicle');
        ok(vm.events.every((e) => e.vid === own || e.vid === 0), 'owner ' + own + ': events only for own vehicle');
        ok(!JSON.stringify(vm.safety).includes('Vehicle ' + other), 'owner ' + own + ': safety texts do not name the other vehicle');
        const vh = c.viewHist(r.h);
        ok(Object.keys(vh.v).join() === String(own), 'owner ' + own + ': history only for own vehicle');
    }
    ok(r.m.alarms.list.some((a) => a.vid === 1) && makeComp(SHARED, OPERATOR).viewModel(r.m) === r.m, 'operator sees the model unchanged');
}

console.log('sim engine: ' + n + ' checks passed');
process.exit(0);
