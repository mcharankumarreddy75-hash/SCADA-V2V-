'use strict';
// Generates scada/node-red/flows.json and scada/historian/schema.sql for the V2V SCADA.
// Run from anywhere:  node scada/node-red/build_flows.js
// Function-node bodies are written as normal JavaScript functions below and embedded as text
// (Node-RED runs each body with msg, node, flow, global, env available).
// Dashboard pages are Vue templates in ./ui (design system: ui/theme.css, shared mixin: ui/shared.js).
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DIR = __dirname;
const TAB = 'v2v-tab';
const nodes = [];
let slot = 0;

const hid = (key) => crypto.createHash('md5').update('v2v:' + key).digest('hex').slice(0, 16);
const body = (fn) => { const s = fn.toString(); return s.slice(s.indexOf('{') + 1, s.lastIndexOf('}')); };
const place = (col) => { slot += 1; return { x: 60 + col * 230, y: 40 + slot * 45 }; };

// Flow node (lives on the V2V SCADA tab). outputs = number of wire arrays.
function add(key, type, props, outputs, col = 0) {
    const pos = place(col);
    const n = { id: hid(key), type, z: TAB, x: pos.x, y: pos.y, ...props };
    n.wires = Array.from({ length: outputs }, () => []);
    nodes.push(n);
    return n;
}
// Configuration node (no position, no wires).
function config(key, type, props) {
    const n = { id: hid(key), type, ...props };
    nodes.push(n);
    return n;
}
function wire(src, dst, out = 0) {
    const n = nodes.find((x) => x.id === src.id);
    if (!n || !n.wires || !n.wires[out]) throw new Error('bad wire from ' + src.id + ' output ' + out);
    if (!n.wires[out].includes(dst.id)) n.wires[out].push(dst.id);
}
function func(key, code, outputs, col) {
    return add(key, 'function', {
        name: key, func: code, outputs, libs: [], initialize: '', finalize: '', timeout: 0, noerr: 0
    }, outputs, col);
}

// ------------------------------------------------------------------ firmware constants (read-only display)
// Safety and radio settings shown on the Settings / Communication pages come straight from config.h.
const CONFIG_H = path.join(DIR, '..', '..', 'firmware', 'v2v_obu', 'config.h');
// safety.h names a few detector timings with #ifndef defaults; config.h is read last so it wins, as in the firmware.
const SAFETY_H = path.join(DIR, '..', '..', 'firmware', 'v2v_obu', 'safety.h');
const FW = {};
for (const file of [SAFETY_H, CONFIG_H]) {
    for (const mm of fs.readFileSync(file, 'utf8').matchAll(/^\s*#define\s+([A-Z0-9_]+)\s+(-?[0-9]+(?:\.[0-9]+)?)\b/gm)) FW[mm[1]] = Number(mm[2]);
}
const FW_KEYS = ['RF_FREQ_MHZ', 'RF_BW_KHZ', 'RF_SF', 'BSM_PERIOD_MS', 'BSM_JITTER_MS', 'EVENT_COPIES', 'NEIGHBOR_TIMEOUT_MS',
    'TTC_CAUTION_S', 'TTC_CRITICAL_S', 'HARD_BRAKE_MS2', 'HARD_BRAKE_TIME_MS', 'CRASH_G', 'ROLLOVER_DEG', 'ROLLOVER_TIME_MS', 'POTHOLE_G',
    // used by the browser simulation (ui/shared.js) so its warnings follow the firmware rules
    'HEADWAY_MIN_S', 'MIN_SPEED_FCW', 'WARN_HOLD_MS', 'FLAG_HOLD_MS', 'HARD_BRAKE_LOCKOUT_MS', 'HARD_BRAKE_MIN_SPEED_MS', 'GW_NUM_SLOTS'];
const UI_CONFIG = {};
for (const k of FW_KEYS) {
    if (!(k in FW)) throw new Error('config.h: ' + k + ' not found');
    UI_CONFIG[k] = FW[k];
}

// ------------------------------------------------------------------ dashboard config
nodes.push({ id: TAB, type: 'tab', label: 'V2V SCADA', disabled: false, info: 'V2V Communication System for Indian Roads: Modbus poller, decoder, view model, dashboard, alarms, historian, reports, commands.' });
// Our own shell (ui/shell.vue) draws the sidebar and header, so Dashboard 2.0's are hidden.
const base = config('ui-base', 'ui-base', {
    name: 'V2V-SCADA · V2V Communication System for Indian Roads', path: '/dashboard', appIcon: '', includeClientData: true,
    acceptsClientConfig: ['ui-notification', 'ui-control'], showPathInSidebar: false, headerContent: 'none',
    navigationStyle: 'none', titleBarStyle: 'hidden', showReconnectNotification: true, notificationDisplayTime: 1,
    showDisconnectNotification: true, allowInstall: false
});
const theme = config('ui-theme', 'ui-theme', {
    name: 'V2V theme',
    colors: { surface: '#0c0f14', primary: '#4f8ff0', bgPage: '#0c0f14', groupBg: '#151a21', groupOutline: '#242a34' },
    sizes: { density: 'default', pagePadding: '20px', groupGap: '16px', groupBorderRadius: '16px', widgetGap: '16px' }
});
const PAGES = [
    ['overview', 'Overview', 1], ['twin', 'Live Twin', 2], ['map', 'Live Map', 3], ['vehicles', 'Vehicles', 4], ['driver', 'Driver View', 5],
    ['alarms', 'Alarms & Events', 6], ['communication', 'Communication', 7], ['history', 'History & Reports', 8],
    ['controls', 'System Controls', 9], ['settings', 'Settings', 10], ['about', 'About', 11]
];
const pages = {};
PAGES.forEach(([k, name, order]) => {
    pages[k] = config('page-' + k, 'ui-page', { name, ui: base.id, path: '/' + k, icon: '', layout: 'grid', theme: theme.id, order, className: '' });
});

// Templates: ui/<file>.vue. Dashboard 2.0 ui-templates accept only data, computed, methods, watch,
// mounted and unmounted (no mixins), so a page that declares  mixins: [V2V_SHARED]  gets the shared
// object (ui/shared.js) merged into its own component here, at build time.
const SFC_KEYS = ['name', 'data', 'computed', 'methods', 'watch', 'mounted', 'unmounted'];
const evalObj = (src, what) => {
    try { return new Function('V2V_SHARED', '"use strict"; return (' + src + ');')(null); } catch (e) { throw new Error(what + ': ' + e.message); }
};
const SHARED = evalObj(fs.readFileSync(path.join(DIR, 'ui', 'shared.js'), 'utf8').replace(/V2V_CONFIG/g, () => JSON.stringify(UI_CONFIG)), 'ui/shared.js');
const isIdent = (k) => /^[A-Za-z_$][\w$]*$/.test(k);
function fnExpr(f) {
    const s = f.toString();
    if (/^(async\s+)?function\b/.test(s) || /^(async\s*)?(\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>/.test(s)) return s;
    const mm = s.match(/^(async\s+)?([A-Za-z_$][\w$]*)\s*\(/);       // shorthand method  name (args) { ... }
    if (mm) return (mm[1] || '') + 'function ' + s.slice((mm[1] || '').length);
    throw new Error('cannot serialise function: ' + s.slice(0, 60));
}
function ser(v) {
    if (typeof v === 'function') return fnExpr(v);
    if (Array.isArray(v)) return '[' + v.map(ser).join(', ') + ']';
    if (v && typeof v === 'object') {
        return '{\n' + Object.keys(v).map((k) => {
            if (!isIdent(k)) throw new Error('template keys must be identifiers: ' + k);
            return '  ' + k + ': ' + ser(v[k]);
        }).join(',\n') + '\n}';
    }
    return JSON.stringify(v);
}
function mergeShared(page, file) {
    for (const k of Object.keys(page)) if (k !== 'mixins' && !SFC_KEYS.includes(k)) throw new Error(file + ': "' + k + '" is not supported in a ui-template');
    const parts = [];
    const chain = (a, b) => 'function () { ' + [a, b].filter(Boolean).map((f) => '(' + fnExpr(f) + ').call(this);').join(' ') + ' }';
    parts.push('data: function () { return Object.assign({}, ' + [SHARED.data, page.data].filter(Boolean).map((f) => '(' + fnExpr(f) + ').call(this)').join(', ') + '); }');
    for (const k of ['computed', 'methods', 'watch']) {
        const o = Object.assign({}, SHARED[k] || {});
        for (const kk of Object.keys(page[k] || {})) {
            if (k === 'watch' && kk in o) throw new Error(file + ': watch "' + kk + '" clashes with the shared mixin');
            o[kk] = page[k][kk];
        }
        if (Object.keys(o).length) parts.push(k + ': ' + ser(o));
    }
    if (SHARED.mounted || page.mounted) parts.push('mounted: ' + chain(SHARED.mounted, page.mounted));
    if (SHARED.unmounted || page.unmounted) parts.push('unmounted: ' + chain(page.unmounted, SHARED.unmounted));
    return '{\n' + parts.join(',\n') + '\n}';
}
const readUi = (file) => {
    const text = fs.readFileSync(path.join(DIR, 'ui', file), 'utf8').replace(/V2V_CONFIG/g, () => JSON.stringify(UI_CONFIG));
    const sm = text.match(/<script>([\s\S]*?)<\/script>/);
    if (!sm || !/mixins\s*:\s*\[\s*V2V_SHARED\s*\]/.test(sm[1])) return text;
    const page = evalObj(sm[1].replace(/^\s*export\s+default\s*/, '').trim(), 'ui/' + file);
    return text.replace(sm[0], () => '<script>\nexport default ' + mergeShared(page, file) + '\n</script>');
};

// Site-wide design system (dark/light tokens, primitives, Dashboard chrome overrides)
add('ui-site-style', 'ui-template', {
    ui: base.id, name: 'V2V design system', order: 0, width: 0, height: 0, templateScope: 'site:style', className: '', head: '',
    format: fs.readFileSync(path.join(DIR, 'ui', 'theme.css'), 'utf8')
}, 0, 5);
// App shell on every page: sidebar + header
const shell = add('ui-shell', 'ui-template', {
    ui: base.id, name: 'V2V shell (sidebar + header)', order: 0, width: 0, height: 0, templateScope: 'widget:ui', className: '', head: '',
    format: readUi('shell.vue')
}, 0, 5);
// One full-width template per page. outputs = 1 so pages can send actions back to the flow.
const pageTpl = (k, file) => {
    const g = config('group-' + k, 'ui-group', { name: k, page: pages[k].id, width: 12, height: 1, order: 1, showTitle: false, className: '' });
    return add('ui-page-' + k, 'ui-template', {
        group: g.id, name: 'Page ' + k, order: 1, width: 12, height: 1, templateScope: 'local', className: 'v2v-auto', head: '',
        format: readUi(file)
    }, 1, 5);
};
const tpl = {
    overview: pageTpl('overview', 'overview.vue'), twin: pageTpl('twin', 'twin.vue'), map: pageTpl('map', 'map.vue'), vehicles: pageTpl('vehicles', 'vehicles.vue'),
    driver: pageTpl('driver', 'driver.vue'), alarms: pageTpl('alarms', 'alarms.vue'), communication: pageTpl('communication', 'comms.vue'),
    history: pageTpl('history', 'history.vue'), controls: pageTpl('controls', 'controls.vue'), settings: pageTpl('settings', 'settings.vue'),
    about: pageTpl('about', 'about.vue')
};

// ------------------------------------------------------------------ SQLite historian
const schemaSql = `CREATE TABLE IF NOT EXISTS telemetry (
  ts INTEGER, vehicle_id INTEGER, lat REAL, lon REAL, speed_kmh REAL, heading REAL,
  accel REAL, roll INTEGER, pitch INTEGER, flags INTEGER, battery INTEGER,
  rssi INTEGER, pdr REAL, distance REAL, ttc REAL, warn INTEGER);
CREATE TABLE IF NOT EXISTS alarms (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, vehicle_id INTEGER,
  type TEXT, severity TEXT, lat REAL, lon REAL,
  acked INTEGER DEFAULT 0, ack_ts INTEGER, cleared_ts INTEGER);
` + require('./lib/v2v_owners.js').SCHEMA;
fs.writeFileSync(path.join(DIR, '..', 'historian', 'schema.sql'), schemaSql);
const schemaStatements = schemaSql.split(';').map((s) => s.trim()).filter(Boolean).map((s) => s + ';');

const dbCfg = config('db-cfg', 'sqlitedb', { name: 'v2v.db', db: '../historian/v2v.db', mode: 'RWC' });
const dbNodes = [];
const dbNode = (key, sqlquery, sql, col) => { const n = add(key, 'sqlite', { name: key, mydb: dbCfg.id, sqlquery, sql }, 1, col); dbNodes.push(n); return n; };

const SQL_TEL = 'INSERT INTO telemetry (ts, vehicle_id, lat, lon, speed_kmh, heading, accel, roll, pitch, flags, battery, rssi, pdr, distance, ttc, warn) VALUES ($ts, $vehicle_id, $lat, $lon, $speed_kmh, $heading, $accel, $roll, $pitch, $flags, $battery, $rssi, $pdr, $distance, $ttc, $warn)';
const SQL_ALM_INS = 'INSERT INTO alarms (ts, vehicle_id, type, severity, lat, lon) VALUES ($ts, $vehicle_id, $type, $severity, $lat, $lon)';
const SQL_ALM_CLR = 'UPDATE alarms SET cleared_ts = $cleared_ts WHERE ts = $ts AND vehicle_id = $vehicle_id AND type = $type';
const SQL_ALM_ACK = 'UPDATE alarms SET acked = 1, ack_ts = $ack_ts WHERE ts = $ts AND vehicle_id = $vehicle_id AND type = $type';

// Schema: inject once -> split statements -> sqlite (msg.topic mode)
const injSchema = add('inject-schema', 'inject', { name: 'Create tables (once)', props: [{ p: 'payload' }, { p: 'topic', vt: 'str' }], repeat: '', crontab: '', once: true, onceDelay: 1, topic: '', payload: '', payloadType: 'date' }, 1, 0);
const fnSchema = func('Schema statements', body(function () {
    return [msg.statements.map((s) => ({ topic: s }))];
}).replace('msg.statements', JSON.stringify(schemaStatements)), 1, 1);
const dbSchema = dbNode('DB schema', 'msg.topic', '', 2);
const fnSchemaDone = func('Schema done', "global.set('schemaDone', true); return null;", 1, 3);
wire(dbSchema, fnSchemaDone);
wire(injSchema, fnSchema);
wire(fnSchema, dbSchema);

// ------------------------------------------------------------------ poller
const injPoll = add('inject-poll', 'inject', { name: 'Poll every 250 ms', props: [{ p: 'payload' }, { p: 'topic', vt: 'str' }], repeat: '0.25', crontab: '', once: false, onceDelay: 0.1, topic: '', payload: '', payloadType: 'date' }, 1, 0);
const fnPoll = func('Modbus poll', body(function () {
    const V2V = global.get('V2V');
    const st = global.get('gwState') || { online: false, errorSince: null, lastOkTs: null, lastErr: null };
    const status = () => ({ topic: 'status', payload: { online: st.online, errorSince: st.errorSince, lastOkTs: st.lastOkTs, lastErr: st.lastErr, ts: Date.now() } });
    if (!global.get('schemaDone')) { node.send([null, status()]); return null; }
    V2V.withBus(global, (client) => client.readHoldingRegisters(0, 110), 0)
        .then((res) => {
            st.online = true; st.errorSince = null; st.lastOkTs = Date.now(); st.lastErr = null;
            global.set('gwState', st);
            node.send([{ payload: res.data }, status()]);
        })
        .catch((err) => {
            if (err && err.message === 'bus busy') { node.send([null, status()]); return; }
            if (!st.errorSince) st.errorSince = Date.now();
            st.online = false;
            if (st.lastErr !== err.message) { node.warn('Modbus: ' + err.message); st.lastErr = err.message; }
            global.set('gwState', st);
            V2V.resetClient(global);
            node.send([null, status()]);
        });
    return null;
}), 2, 1);
wire(injPoll, fnPoll);

// Decoder: verbatim from spec S12.4
const fnDecode = func('Decode', `const r = msg.payload;                               // 110 unsigned 16-bit values
const s16 = v => (v > 32767 ? v - 65536 : v);
const s32 = (hi, lo) => (hi << 16) | lo;             // signed 32-bit in JS
const gateway = { fw: r[0], status: r[1], neighbors: r[2], rttMs: r[3], acks: r[4],
                  rx: r[5], tx: r[6], crcErr: r[7], gatewayId: r[8], uptime: r[9] };
const vehicles = [];
for (let slot = 0; slot < 4; slot++) {
    const b = 10 + 20 * slot;
    if (r[b] === 0) continue;
    const f = r[b + 10];
    vehicles.push({
        slot, id: r[b],
        lat: s32(r[b + 1], r[b + 2]) / 1e7, lon: s32(r[b + 3], r[b + 4]) / 1e7,
        speedKmh: r[b + 5] / 100 * 3.6, heading: r[b + 6] / 100,
        accel: s16(r[b + 7]) / 100, roll: s16(r[b + 8]), pitch: s16(r[b + 9]),
        flags: f, hardBrake: !!(f & 1), crash: !!(f & 2), rollover: !!(f & 4), hazard: !!(f & 8),
        gpsValid: !!(f & 64), lowBattery: !!(f & 128),
        battery: r[b + 11], rssi: s16(r[b + 12]), snr: s16(r[b + 13]) / 10, pdr: r[b + 14] / 10,
        distance: r[b + 15] === 65535 ? null : r[b + 15] / 10,
        ttc: r[b + 16] === 65535 ? null : r[b + 16] / 10,
        warn: r[b + 17], sats: r[b + 18] >> 4, hdop: r[b + 18] & 15, ageMs: r[b + 19]
    });
}
msg.payload = { ts: Date.now(), gateway, vehicles };
return msg;`, 1, 2);
wire(fnPoll, fnDecode, 0);

// ------------------------------------------------------------------ worldmap (stand-alone /worldmap page) + hazard bookkeeping
const fnMap = func('Map markers', body(function () {
    const now = Date.now();
    const R = 6371000;
    const toR = (x) => x * Math.PI / 180;
    const dist = (la1, lo1, la2, lo2) => {
        const dLa = toR(la2 - la1), dLo = toR(lo2 - lo1);
        const a = Math.sin(dLa / 2) ** 2 + Math.cos(toR(la1)) * Math.cos(toR(la2)) * Math.sin(dLo / 2) ** 2;
        return 2 * R * Math.asin(Math.sqrt(a));
    };
    const p = msg.payload;
    const hazards = flow.get('hazards') || [];
    const lastMap = flow.get('lastMap') || {};
    const prevIds = flow.get('mapIds') || [];
    const prevHaz = flow.get('prevHaz') || {};
    const sos = flow.get('sosOn') || {};
    const out = [];
    const ids = [];
    let hazChanged = false;
    for (const v of p.vehicles) {
        ids.push(v.id);
        const key = String(v.id);
        if (!v.gpsValid || (v.lat === 0 && v.lon === 0)) { prevHaz[key] = !!v.hazard; continue; }
        // hazard report = rising edge of the hazard flag; reports within 10 m of a hazard merge into it
        if (v.hazard && !prevHaz[key]) {
            let h = hazards.find((x) => dist(x.lat, x.lon, v.lat, v.lon) <= 10);
            if (!h) {
                h = { name: 'HAZ-' + (hazards.length + 1), lat: v.lat, lon: v.lon, count: 0 };
                hazards.push(h);
            }
            h.count += 1;
            hazChanged = true;
            out.push({ payload: { name: h.name, lat: h.lat, lon: h.lon, layer: 'Hazards', icon: 'fa-exclamation-triangle', iconColor: 'yellow', label: 'Road hazard x' + h.count, popup: 'Road hazard: ' + h.count + ' report(s)' } });
        }
        prevHaz[key] = !!v.hazard;
        // SOS marker (red) while crash or rollover is set; removed when cleared
        const sosNow = !!(v.crash || v.rollover);
        if (sosNow) {
            out.push({ payload: { name: 'SOS-V' + v.id, lat: v.lat, lon: v.lon, layer: 'SOS', icon: 'fa-exclamation', iconColor: 'red', label: 'SOS V' + v.id, popup: (v.crash ? 'Crash' : 'Rollover') + ' SOS, vehicle ' + v.id } });
        } else if (sos[key]) {
            out.push({ payload: { name: 'SOS-V' + v.id, deleted: true } });
        }
        sos[key] = sosNow;
        // vehicle marker, at most 2 updates per second per vehicle
        if (!lastMap[key] || now - lastMap[key] >= 500) {
            lastMap[key] = now;
            out.push({ payload: { name: 'V' + v.id, lat: v.lat, lon: v.lon, bearing: v.heading, icon: 'fa-car', iconColor: ['green', 'orange', 'red'][v.warn] || 'green', label: Math.round(v.speedKmh) + ' km/h', layer: 'Vehicles', popup: 'Vehicle ' + v.id + ': ' + v.speedKmh.toFixed(1) + ' km/h, warn ' + v.warn } });
        }
    }
    for (const id of prevIds) {
        if (!ids.includes(id)) out.push({ payload: { name: 'V' + id, deleted: true } });
    }
    if (hazChanged) flow.set('hazards', hazards);
    flow.set('lastMap', lastMap);
    flow.set('mapIds', ids);
    flow.set('prevHaz', prevHaz);
    flow.set('sosOn', sos);
    return [out.length ? out : null];
}), 1, 3);
wire(fnDecode, fnMap);
const worldmap = add('worldmap', 'worldmap', {
    name: 'V2V map', path: '/worldmap', lat: '17.3850', lon: '78.4867', zoom: '16', layer: 'OSMG',
    cluster: '', maxage: '', usermenu: 'show', layers: 'show', panit: 'false', panlock: 'false',
    zoomlock: 'false', hiderightclick: 'false', coords: 'false', showgrid: 'false', showruler: 'false',
    allowFileDrop: 'false', overlist: 'DR,CO,RA,DN', maplist: 'OSMG,OSMC,EsriC,EsriS,UKOS', mapname: ''
}, 0, 4);
wire(fnMap, worldmap);

// ------------------------------------------------------------------ view model for every dashboard page
// Output 1: topic v2v/model on every decoded frame (4 Hz) and once a second while offline.
// Output 2: topic v2v/hist every 2 s: live history since SCADA start (no invented values).
const fnVM = func('View model', body(function () {
    const now = Date.now();
    const port = env.get('V2V_PORT') || '';
    let st = flow.get('vmStatus') || { online: false, errorSince: null, lastOkTs: null };
    let data = flow.get('vmData') || null;
    if (msg.topic === 'status') {
        st = msg.payload;
        flow.set('vmStatus', st);
        if (st.online) return null;                       // the decoded frame carries the update
        if (now - (flow.get('vmLastOffline') || 0) < 1000) return null;
        flow.set('vmLastOffline', now);
    } else {
        data = msg.payload;
        flow.set('vmData', data);
        st = Object.assign({}, st, { online: true });
    }
    const online = !!st.online;
    const connecting = !online && !st.errorSince && !st.lastOkTs;
    const f1 = (x) => (x === null || x === undefined) ? '—' : Number(x).toFixed(1);
    const r1 = (x) => (x === null || x === undefined) ? null : Math.round(x * 10) / 10;
    const DIRS = ['North', 'North-east', 'East', 'South-east', 'South', 'South-west', 'West', 'North-west'];
    const compass = (h) => DIRS[Math.round((((h % 360) + 360) % 360) / 45) % 8];

    const g = data ? data.gateway : null;
    const simBit = !!(g && (g.status & 8));
    const gateway = g ? {
        id: g.gatewayId, fw: g.fw, uptime: g.uptime, radioOk: !!(g.status & 1), gpsOk: !!(g.status & 2), imuOk: !!(g.status & 4),
        simMode: simBit, neighbors: g.neighbors, rx: g.rx, tx: g.tx, crc: g.crcErr, rttMs: g.rttMs, acks: g.acks
    } : null;
    // Real time: only OBUs that are reporting now. Gateway offline -> no vehicles; a neighbour whose messages
    // stopped (older than 2 s) is dropped too. Nothing is kept on screen from earlier data.
    const raw = (data && online ? data.vehicles : []).filter((v) => v.slot === 0 || v.ageMs < 2000);
    const vehicles = raw.slice().sort((a, b) => a.id - b.id).map((v) => {
        const ev = [];
        if (v.crash) ev.push({ text: 'CRASH · SOS', sev: 'danger' });
        if (v.rollover) ev.push({ text: 'ROLLOVER · SOS', sev: 'danger' });
        if (v.warn === 2) ev.push({ text: 'COLLISION RISK: CRITICAL', sev: 'danger' });
        if (v.warn === 1) ev.push({ text: 'COLLISION RISK: CAUTION', sev: 'warn' });
        if (v.hardBrake) ev.push({ text: 'HARD BRAKING', sev: 'warn' });
        if (v.hazard) ev.push({ text: 'ROAD HAZARD', sev: 'warn' });
        if (!v.gpsValid) ev.push({ text: 'NO GPS FIX', sev: 'info' });
        if (v.lowBattery) ev.push({ text: 'LOW BATTERY', sev: 'info' });
        return {
            id: v.id, slot: v.slot, isGateway: v.slot === 0, online: v.slot === 0 ? online : (online && v.ageMs < 2000),
            lat: v.lat, lon: v.lon, speed: r1(v.speedKmh), heading: v.heading, dir: compass(v.heading),
            accel: v.accel, roll: v.roll, pitch: v.pitch, gpsValid: v.gpsValid, sats: v.sats, hdop: v.hdop,
            battery: v.battery, lowBattery: v.lowBattery, rssi: v.rssi, snr: v.snr, pdr: v.pdr, ageMs: v.ageMs,
            distance: v.distance, ttc: v.ttc, warn: v.warn, hardBrake: v.hardBrake, crash: v.crash, rollover: v.rollover,
            hazard: v.hazard, events: ev
        };
    });
    const own = raw.find((v) => v.slot === 0) || null;
    const nb = raw.find((v) => v.slot > 0 && v.distance !== null) || raw.find((v) => v.slot > 0) || null;
    let link = null;
    if (nb && g) {
        link = {
            a: own ? own.id : g.gatewayId, b: nb.id, distance: nb.distance, ttc: nb.ttc, warn: Math.max(nb.warn, own ? own.warn : 0),
            rssi: nb.rssi, snr: nb.snr, pdr: nb.pdr, ageMs: nb.ageMs, latency: g.rttMs ? g.rttMs / 2 : null
        };
    }
    let linkQuality = { cls: 'unk', text: 'Unknown' };
    if (online) {
        if (!link) linkQuality = { cls: 'unk', text: 'No link' };
        else if (link.ageMs > 2000) linkQuality = { cls: 'crit', text: 'Lost' };
        else if (link.pdr >= 90 && link.ageMs < 1000) linkQuality = { cls: 'ok', text: 'Healthy' };
        else if (link.pdr >= 70) linkQuality = { cls: 'warn', text: 'Degraded' };
        else linkQuality = { cls: 'crit', text: 'Poor' };
    }

    // Road safety status. UNKNOWN whenever the data is not enough to judge; never claims a collision happened.
    const name = (v) => 'Vehicle ' + v.id;
    let safety;
    if (!online) {
        safety = {
            state: 'UNKNOWN', title: connecting ? 'Connecting…' : 'No data from the gateway', items: [],
            detail: connecting ? 'Opening the Modbus connection.' : 'OBU #2 is not answering on ' + port + '. Check the USB cable, power and COM port.'
        };
    } else {
        const vv = vehicles.filter((v) => v.online);
        const items = [];
        const sos = vv.find((v) => v.crash || v.rollover);
        const crit = vv.find((v) => v.warn === 2);
        const caut = vv.find((v) => v.warn === 1);
        const brake = vv.find((v) => v.hardBrake);
        const haz = vv.find((v) => v.hazard);
        vv.filter((v) => v.crash || v.rollover).forEach((v) => items.push({ text: 'SOS · ' + name(v), cls: 'crit' }));
        if (crit) items.push({ text: 'Collision risk: critical', cls: 'crit' });
        else if (caut) items.push({ text: 'Collision risk: caution', cls: 'warn' });
        vv.filter((v) => v.hardBrake).forEach((v) => items.push({ text: 'Hard braking · ' + name(v), cls: 'warn' }));
        vv.filter((v) => v.hazard).forEach((v) => items.push({ text: 'Hazard · ' + name(v), cls: 'warn' }));
        const other = (v) => link ? (link.a === v.id ? link.b : link.a) : null;
        const closing = (v) => link ? 'Vehicle ' + v.id + ' is closing on Vehicle ' + other(v) + ': ' + f1(link.distance) + ' m apart' +
            (link.ttc !== null ? ', about ' + f1(link.ttc) + ' s to collision at current speeds' : '') + '. Estimated risk, not a collision.' : '';
        const gpsMissing = link && [link.a, link.b].some((id) => { const x = vehicles.find((v) => v.id === id); return !x || !x.gpsValid; });
        if (sos) safety = { state: 'CRITICAL', title: 'SOS: ' + (sos.crash ? 'crash' : 'rollover') + ' detected on ' + name(sos), detail: 'Detected by the vehicle\'s motion sensor. It is broadcasting its GPS location every second. Acknowledge the alarm once handled.', items };
        else if (crit) safety = { state: 'CRITICAL', title: 'Collision risk: critical', detail: closing(crit), items };
        else if (caut) safety = { state: 'WARNING', title: 'Collision risk: caution', detail: closing(caut), items };
        else if (brake) safety = { state: 'WARNING', title: 'Emergency braking by ' + name(brake), detail: 'Hard braking detected; a brake alert was broadcast to the vehicles behind it.', items };
        else if (haz) safety = { state: 'WARNING', title: 'Road hazard reported by ' + name(haz), detail: 'A pothole or road hazard was detected and shared with nearby vehicles. It is marked on the map.', items };
        else if (!link || vv.length < 2) safety = { state: 'UNKNOWN', title: 'Not enough data', detail: 'Only ' + vv.length + ' vehicle(s) reporting. Collision risk needs two vehicles in radio range.', items };
        else if (gpsMissing) safety = { state: 'UNKNOWN', title: 'GPS fix missing', detail: 'Distance and collision risk need a GPS fix on both vehicles.', items };
        else safety = { state: 'SAFE', title: 'Normal', detail: 'No collision risk detected. Vehicles ' + f1(link.distance) + ' m apart.', items: [{ text: 'No braking events', cls: 'ok' }, { text: 'No hazards', cls: 'ok' }] };
    }

    const entries = flow.get('alarms') || [];
    const list = entries.slice().reverse().map((e) => ({
        ts: e.ts, key: e.key, type: e.type, vid: e.vehicle_id, who: e.who, title: e.title, sev: e.severity,
        cleared: e.cleared, acked: e.acked, critical: e.critical, lat: e.lat, lon: e.lon
    }));
    const alarms = {
        list, active: list.length, critical: list.filter((a) => a.sev === 'CRITICAL').length,
        unacked: list.filter((a) => a.critical && !a.acked).length
    };
    const events = (flow.get('eventLog') || []).slice(-50).reverse();

    const dbErr = flow.get('dbErr');
    const dbReady = !!global.get('schemaDone');
    const S = (k, nm, icon, state, text, tip) => ({ k, name: nm, icon, state, text, tip: tip || '' });
    const gwState = online ? 'ok' : (connecting ? 'unknown' : 'down');
    const bit = (ok, okText, badText, badState) => !online || !gateway ? ['unknown', 'Unknown'] : (ok ? ['ok', okText] : [badState || 'down', badText]);
    const radio = bit(gateway && gateway.radioOk, 'Active', 'Fault');
    const gps = bit(gateway && gateway.gpsOk, 'Fix', 'No fix', 'warn');
    const imu = bit(gateway && gateway.imuOk, 'OK', 'Fault');
    const system = [
        S('radio', 'V2V radio', 'mdi-radio-tower', radio[0], radio[1], 'SX1281 radio status reported by the gateway OBU'),
        S('gps', 'GPS (gateway)', 'mdi-crosshairs-gps', gps[0], gps[1]),
        S('imu', 'IMU (gateway)', 'mdi-axis-arrow', imu[0], imu[1]),
        S('gw', 'Gateway', 'mdi-router-wireless', gwState, online ? 'Vehicle ' + (gateway ? gateway.id : '?') : (connecting ? 'Connecting' : 'Offline')),
        S('modbus', 'Modbus', 'mdi-swap-horizontal', gwState, online ? 'RTU · 4 Hz' : (st.errorSince ? 'No reply ' + Math.round((now - st.errorSince) / 1000) + ' s' : 'Connecting'), st.lastErr || ''),
        S('db', 'Database', 'mdi-database-outline', dbErr && now - dbErr.ts < 60000 ? 'down' : (dbReady ? 'ok' : 'unknown'), dbErr && now - dbErr.ts < 60000 ? 'Error' : (dbReady ? 'Recording' : 'Starting'), dbErr ? dbErr.msg : ''),
        S('sim', 'Firmware SIM_MODE', 'mdi-flask-outline', simBit ? 'warn' : 'ok', simBit ? 'On (simulated GPS)' : 'Off (live)')
    ];
    // Live hardware only. kind 'sim' remains solely to flag a gateway flashed with firmware SIM_MODE (STATUS bit 3).
    const source = simBit
        ? { mode: 'GATEWAY', port, kind: 'sim', label: 'Simulated motion', detail: 'Real gateway on ' + port + ', but the firmware SIM_MODE is on: GPS and motion are simulated, the radio is real. Re-flash without --sim for live data.' }
        : { mode: 'GATEWAY', port, kind: 'live', label: 'Live hardware', detail: 'OBU #2 gateway on ' + port + '. Values are measured by the vehicles.' };

    const model = {
        topic: 'v2v/model',
        payload: {
            ts: now, conn: { online, connecting, errorSince: st.errorSince, lastOkTs: st.lastOkTs }, source, gateway, vehicles,
            link, linkQuality, safety, alarms, events, hazards: flow.get('hazards') || [], system
        }
    };

    // live history, one sample every 2 s while data arrives (max 300 samples = 10 min)
    let histOut = null;
    if (msg.topic !== 'status' && g) {
        const H = flow.get('vmHist') || { t: [], txr: [], rxr: [], pdr: [], rssi: [], snr: [], dist: [], v: {}, last: null };
        if (!H.last || now - H.last.t >= 2000) {
            const dt = H.last ? (now - H.last.t) / 1000 : null;
            const d16 = (a, b) => ((a - b) % 65536 + 65536) % 65536;
            const rate = (cur, prev) => (dt && dt < 10) ? Math.round(d16(cur, prev) / dt * 10) / 10 : null;
            H.t.push(now);
            H.txr.push(H.last ? rate(g.tx, H.last.tx) : null);
            H.rxr.push(H.last ? rate(g.rx, H.last.rx) : null);
            H.pdr.push(nb ? nb.pdr : null);
            H.rssi.push(nb ? nb.rssi : null);
            H.snr.push(nb ? nb.snr : null);
            H.dist.push(nb ? nb.distance : null);
            const len = H.t.length;
            for (const v of raw) if (!H.v[v.id]) H.v[v.id] = { spd: new Array(len - 1).fill(null), acc: new Array(len - 1).fill(null) };
            for (const id of Object.keys(H.v)) {
                const v = raw.find((x) => String(x.id) === id);
                H.v[id].spd.push(v ? r1(v.speedKmh) : null);
                H.v[id].acc.push(v ? v.accel : null);
            }
            const MAX = 300;
            if (H.t.length > MAX) {
                const cut = H.t.length - MAX;
                for (const k of ['t', 'txr', 'rxr', 'pdr', 'rssi', 'snr', 'dist']) H[k].splice(0, cut);
                for (const id of Object.keys(H.v)) { H.v[id].spd.splice(0, cut); H.v[id].acc.splice(0, cut); }
            }
            H.last = { t: now, tx: g.tx, rx: g.rx };
            flow.set('vmHist', H);
            histOut = { topic: 'v2v/hist', payload: { t: H.t, txr: H.txr, rxr: H.rxr, pdr: H.pdr, rssi: H.rssi, snr: H.snr, dist: H.dist, v: H.v } };
        }
    }
    return [model, histOut];
}), 2, 4);
wire(fnDecode, fnVM);
wire(fnPoll, fnVM, 1);
Object.values(tpl).forEach((t) => wire(fnVM, t, 0));
wire(fnVM, shell, 0);
[tpl.overview, tpl.vehicles, tpl.communication].forEach((t) => wire(fnVM, t, 1));

// ------------------------------------------------------------------ alarms: logic + DB
const fnAlarm = func('Alarm logic', body(function () {
    const now = Date.now();
    const t = msg.topic || '';
    const pl = msg.payload;
    let entries = flow.get('alarms') || [];
    let latest = flow.get('latest') || null;
    let gw = flow.get('gwStatus') || { online: true, errorSince: null };
    const seen = flow.get('seenIds') || [];
    const gpsSince = flow.get('gpsSince') || {};
    const outIns = [], outClr = [], outAck = [], notes = [];
    const eventLog = flow.get('eventLog') || [];
    const who = (vid) => vid ? 'Vehicle ' + vid : 'Gateway';
    const TITLE = {
        'Crash / SOS': 'Crash detected · SOS sent',
        'Rollover': 'Rollover detected · SOS sent',
        'Collision risk': 'Forward collision warning (critical)',
        'Hard braking': 'Emergency braking alert',
        'Road hazard': 'Road hazard reported',
        'V2V link lost': 'V2V radio link lost',
        'GPS fix lost': 'GPS fix lost (> 5 s)',
        'Low battery': 'Low battery',
        'Gateway offline': 'Gateway offline (SCADA cannot reach OBU #2)'
    };
    const title = (type) => TITLE[type] || type;

    const ackWhere = (pred) => {
        for (const e of entries) {
            if (!e.acked && pred(e)) {
                e.acked = true; e.ack_ts = now;
                outAck.push({ params: { $ack_ts: now, $ts: e.ts, $vehicle_id: e.vehicle_id, $type: e.type } });
            }
        }
    };
    if (t === 'status') { gw = pl; flow.set('gwStatus', gw); }
    else if (t === 'ack_all') { ackWhere(() => true); }
    else if (t === 'ack_one') {
        const ts = Number(pl && pl.ts);
        const key = pl && pl.key;
        if (ts) ackWhere((e) => e.ts === ts && (!key || e.key === key));
    }
    else if (pl && pl.gateway && pl.vehicles) { latest = pl; flow.set('latest', pl); }

    // Conditions to evaluate: key -> {type, vid, sev, lat, lon, on}
    const want = {};
    const add = (type, vid, sev, lat, lon, on) => { want[vid + ':' + type] = { type, vid, sev, lat, lon, on: !!on }; };
    const online = gw.online !== false;
    add('Gateway offline', 0, 'CRITICAL', 0, 0, !online && !!gw.errorSince && now - gw.errorSince > 2000);
    if (online && latest) {
        const present = [];
        for (const v of latest.vehicles) {
            present.push(v.id);
            if (!seen.includes(v.id)) seen.push(v.id);
            const la = v.lat, lo = v.lon;
            if (!v.gpsValid) { if (!gpsSince[v.id]) gpsSince[v.id] = now; } else { delete gpsSince[v.id]; }
            add('Crash / SOS', v.id, 'CRITICAL', la, lo, v.crash);
            add('Rollover', v.id, 'CRITICAL', la, lo, v.rollover);
            add('Collision risk', v.id, 'HIGH', la, lo, v.warn === 2);
            add('Hard braking', v.id, 'MEDIUM', la, lo, v.hardBrake);
            add('Road hazard', v.id, 'MEDIUM', la, lo, v.hazard);
            add('V2V link lost', v.id, 'MEDIUM', la, lo, v.ageMs > 2000);
            add('GPS fix lost', v.id, 'LOW', la, lo, !v.gpsValid && !!gpsSince[v.id] && now - gpsSince[v.id] > 5000);
            add('Low battery', v.id, 'LOW', la, lo, v.lowBattery);
        }
        for (const id of seen) {
            if (!present.includes(id)) add('V2V link lost', id, 'MEDIUM', 0, 0, true);
        }
    }

    // Rising edge -> new active entry + INSERT; falling edge -> cleared_ts
    for (const key of Object.keys(want)) {
        const w = want[key];
        const k = w.vid + ':' + w.type;
        const idx = entries.findIndex((e) => e.key === k && !e.cleared);
        if (w.on && idx < 0) {
            entries.push({ key: k, type: w.type, title: title(w.type), who: who(w.vid), vehicle_id: w.vid, severity: w.sev, ts: now, lat: w.lat, lon: w.lon, cleared: false, cleared_ts: null, acked: false, ack_ts: null, critical: w.sev === 'CRITICAL' });
            outIns.push({ params: { $ts: now, $vehicle_id: w.vid, $type: w.type, $severity: w.sev, $lat: w.lat, $lon: w.lon } });
            if (w.sev === 'CRITICAL' || w.sev === 'HIGH') notes.push(w.sev + ': ' + who(w.vid) + ' · ' + title(w.type));   // pop-ups only for serious events
            eventLog.push({ ts: now, sev: w.sev, type: w.type, vid: w.vid, who: who(w.vid), title: title(w.type), cleared: false });
            // Family SOS: in-app message to the registered owner's family numbers (lib/v2v_owners.js)
            if (w.type === 'Crash / SOS' || w.type === 'Rollover') {
                const OW = global.get('V2V_OWNERS');
                const lv = latest && latest.vehicles.find((x) => x.id === w.vid);
                if (OW) {
                    OW.dispatchSos({ obuId: w.vid, type: w.type === 'Rollover' ? 'ROLLOVER' : 'CRASH', ts: now, lat: w.lat, lon: w.lon, gpsValid: !!(lv && lv.gpsValid) })
                        .then((n) => { if (n) node.log('Family SOS: ' + n + ' message(s) for vehicle ' + w.vid); else node.warn('Family SOS: no owner registered for vehicle ' + w.vid); })
                        .catch((e) => node.error('Family SOS failed: ' + e.message));
                }
            }
        } else if (!w.on && idx >= 0) {
            const e = entries[idx];
            e.cleared = true; e.cleared_ts = now;
            outClr.push({ params: { $cleared_ts: now, $ts: e.ts, $vehicle_id: e.vehicle_id, $type: e.type } });
            eventLog.push({ ts: now, sev: e.severity, type: e.type, vid: e.vehicle_id, who: who(e.vehicle_id), title: title(e.type), cleared: true });
        }
    }
    flow.set('eventLog', eventLog.slice(-100));
    // Non-critical cleared alarms leave the list; CRITICAL ones stay until acknowledged
    entries = entries.filter((e) => !e.cleared || (e.critical && !e.acked));

    flow.set('alarms', entries);
    flow.set('seenIds', seen);
    flow.set('gpsSince', gpsSince);

    const rows = entries.map((e) => ({
        time: new Date(e.ts).toLocaleTimeString(), vehicle: e.vehicle_id, type: e.type, severity: e.severity,
        state: (e.cleared ? 'CLEARED' : 'ACTIVE') + (e.acked ? ', acked' : ', not acked')
    }));
    flow.set('visible', rows);   // keys kept stable for GET /v2v/status

    return [outIns, outClr, outAck, notes.map((n) => ({ payload: n }))];
}), 4, 5);
wire(fnDecode, fnAlarm);
wire(fnPoll, fnAlarm, 1);

const dbAlarmIns = dbNode('DB alarm insert', 'prepared', SQL_ALM_INS, 6);
const dbAlarmClr = dbNode('DB alarm clear', 'prepared', SQL_ALM_CLR, 6);
const dbAlarmAck = dbNode('DB alarm ack', 'prepared', SQL_ALM_ACK, 6);
wire(fnAlarm, dbAlarmIns, 0);
wire(fnAlarm, dbAlarmClr, 1);
wire(fnAlarm, dbAlarmAck, 2);

const notif = add('notify', 'ui-notification', { ui: base.id, name: 'Alarm notices', position: 'top right', colorDefault: true, color: null, displayTime: '5', showCountdown: true, outputs: 0, allowDismiss: true, dismissText: 'Dismiss', allowConfirm: false, confirmText: 'Confirm', showInput: false, inputType: 'text', inputLabel: '', raw: false, className: '' }, 0, 6);
wire(fnAlarm, notif, 3);

// ------------------------------------------------------------------ historian: 1 Hz per vehicle
const fnHist = func('Historian 1 Hz', body(function () {
    const now = Date.now();
    const last = flow.get('lastTel') || {};
    const out = [];
    // S12.6: one row per vehicle per wall-clock second (a "1000 ms since last row" test drifts to ~1.2 s with a 250 ms poll)
    const sec = Math.floor(now / 1000);
    for (const v of msg.payload.vehicles) {
        if (last[v.id] === sec) continue;
        last[v.id] = sec;
        out.push({ params: { $ts: now, $vehicle_id: v.id, $lat: v.lat, $lon: v.lon, $speed_kmh: v.speedKmh, $heading: v.heading, $accel: v.accel, $roll: v.roll, $pitch: v.pitch, $flags: v.flags, $battery: v.battery, $rssi: v.rssi, $pdr: v.pdr, $distance: v.distance, $ttc: v.ttc, $warn: v.warn } });
    }
    flow.set('lastTel', last);
    return [out.length ? out : null];
}), 1, 3);
wire(fnDecode, fnHist);
const dbTel = dbNode('DB telemetry insert', 'prepared', SQL_TEL, 6);
wire(fnHist, dbTel);

// ------------------------------------------------------------------ actions from dashboard pages
const fnUi = func('UI actions', body(function () {
    const t = msg.topic;
    if (t === 'ui_cmd') return [msg, null, null];
    if (t === 'ack_one' || t === 'ack_all') return [null, msg, null];
    if (t === 'report') return [null, null, msg];
    return [null, null, null];
}), 3, 6);
Object.values(tpl).forEach((t) => wire(t, fnUi));
wire(fnUi, fnAlarm, 1);

// ------------------------------------------------------------------ commands
const fnCmd = func('Command builder', body(function () {
    const codes = { hazard: 1, advisory: 2, clearsos: 3, buzzer: 4, ping: 5 };
    const fail = (text) => { msg.statusCode = 400; msg.headers = { 'Content-Type': 'application/json' }; msg.payload = { ok: false, error: text }; return [null, msg]; };
    if (msg.req) {
        const q = msg.req.query || {};
        const code = Number(q.code), param = Number(q.param || 0), target = Number(q.target || 0);
        if (!Number.isInteger(code) || code < 1 || code > 5) return fail('code must be 1..5');
        if (!Number.isInteger(param) || param < 0 || param > 65535) return fail('param must be 0..65535');
        if (!Number.isInteger(target) || target < 0 || target > 254) return fail('target must be 0 (all) or a vehicle id 1..254');
        msg.payload = [code, param, target, 1];
        return [msg, null];
    }
    if (msg.topic === 'ui_cmd') {
        const p = msg.payload || {};
        const name = String(p.name);
        if (!Object.prototype.hasOwnProperty.call(codes, name)) return [null, null];
        const target = Number(p.target || 0);
        if (!Number.isInteger(target) || target < 0 || target > 254) return [null, null];
        let param = 0;
        if (codes[name] === 2) {
            param = Number(p.speed);
            if (!Number.isInteger(param) || param < 1 || param > 250) return [null, null];
        }
        msg.payload = [codes[name], param, target, 1];
        return [msg, null];
    }
    return [null, null];
}), 2, 3);
wire(fnUi, fnCmd, 0);

const fnWrite = func('Modbus write', body(function () {
    const V2V = global.get('V2V');
    const regs = msg.payload;
    const isHttp = !!msg.res;
    const names = { 1: 'Hazard alert', 2: 'Speed advisory (' + regs[1] + ' km/h)', 3: 'Clear SOS', 4: 'Buzzer test', 5: 'Ping' };
    const what = (names[regs[0]] || 'Command ' + regs[0]) + ' to ' + (regs[2] ? 'Vehicle ' + regs[2] : 'all vehicles');
    V2V.withBus(global, (client) => client.writeRegisters(100, regs), 2000)
        .then(() => {
            if (isHttp) node.send([{ payload: { ok: true, sent: regs }, req: msg.req, res: msg.res }, null]);
            else node.send([null, { topic: 'cmdResult', ok: true, payload: what + ' handed to the gateway for broadcast.' }]);
        })
        .catch((err) => {
            if (isHttp) node.send([{ statusCode: 503, payload: { ok: false, error: err.message }, req: msg.req, res: msg.res }, null]);
            else node.send([null, { topic: 'cmdResult', ok: false, payload: what + ' NOT sent: the gateway did not answer (' + err.message + ').' }]);
        });
    return null;
}), 2, 4);
wire(fnCmd, fnWrite, 0);
wire(fnWrite, notif, 1);
wire(fnWrite, tpl.controls, 1);

// ------------------------------------------------------------------ History & Reports: SQLite queries for a time range
const fnReport = func('Report queries', body(function () {
    const RANGE = { '1h': 3600e3, '6h': 6 * 3600e3, '24h': 86400e3, '7d': 7 * 86400e3, all: null };
    const BUCKET = { '1h': 60e3, '6h': 300e3, '24h': 900e3, '7d': 3 * 3600e3, all: 3600e3 };
    const r = (msg.payload && msg.payload.range) || '1h';
    if (!Object.prototype.hasOwnProperty.call(RANGE, r)) return null;
    const now = Date.now();
    const since = RANGE[r] === null ? 0 : Math.floor(now - RANGE[r]);
    const b = BUCKET[r];
    const id = now + '-' + Math.random().toString(36).slice(2, 8);
    const reqs = flow.get('reports') || {};
    for (const k of Object.keys(reqs)) if (now - reqs[k].ts > 30000) delete reqs[k];
    reqs[id] = { range: r, bucket: b, parts: {}, ts: now };
    flow.set('reports', reqs);
    const q = (part, sql) => ({ topic: sql, reqId: id, part });
    return [[
        q('totals', 'SELECT COUNT(*) AS rows, MIN(ts) AS first, MAX(ts) AS last FROM telemetry WHERE ts >= ' + since),
        q('byType', 'SELECT type, severity, COUNT(*) AS n FROM alarms WHERE ts >= ' + since + ' GROUP BY type, severity ORDER BY n DESC'),
        q('alarms', 'SELECT id, ts, vehicle_id, type, severity, acked, ack_ts, cleared_ts FROM alarms WHERE ts >= ' + since + ' ORDER BY id DESC LIMIT 200'),
        q('trend', 'SELECT vehicle_id, (ts / ' + b + ') * ' + b + ' AS t, AVG(speed_kmh) AS speed, MIN(distance) AS dist, ' +
            'AVG(CASE WHEN rssi != 0 THEN pdr END) AS pdr, AVG(CASE WHEN rssi != 0 THEN rssi END) AS rssi ' +
            'FROM telemetry WHERE ts >= ' + since + ' GROUP BY vehicle_id, t ORDER BY t')
    ]];
}), 1, 7);
const dbReport = dbNode('DB report query', 'msg.topic', '', 8);
const fnReportJoin = func('Report collect', body(function () {
    const reqs = flow.get('reports') || {};
    const r = reqs[msg.reqId];
    if (!r) return null;
    r.parts[msg.part] = Array.isArray(msg.payload) ? msg.payload : [];
    if (Object.keys(r.parts).length < 4) { flow.set('reports', reqs); return null; }
    delete reqs[msg.reqId];
    flow.set('reports', reqs);
    const LABEL = { 60000: 'minute', 300000: '5 minutes', 900000: '15 minutes', 3600000: 'hour', 10800000: '3 hours' };
    return {
        topic: 'v2v/report',
        payload: { range: r.range, bucketLabel: LABEL[r.bucket] || 'interval', totals: r.parts.totals[0] || {}, byType: r.parts.byType, alarms: r.parts.alarms, trend: r.parts.trend }
    };
}), 1, 9);
wire(fnUi, fnReport, 2);
wire(fnReport, dbReport);
wire(dbReport, fnReportJoin);
wire(fnReportJoin, tpl.history);

// SQLite errors: remembered for the System Status panel; a failed report query is answered with an error.
const catchDb = add('catch-db', 'catch', { name: 'SQLite errors', scope: null, uncaught: false }, 1, 7);
const fnDbErr = func('DB error', body(function () {
    const text = (msg.error && msg.error.message) || 'SQLite error';
    flow.set('dbErr', { ts: Date.now(), msg: text });
    if (msg.reqId) {
        const reqs = flow.get('reports') || {};
        delete reqs[msg.reqId];
        flow.set('reports', reqs);
        return { topic: 'v2v/report', payload: { error: text } };
    }
    return null;
}), 1, 8);
wire(catchDb, fnDbErr);
wire(fnDbErr, tpl.history);

// ------------------------------------------------------------------ HTTP endpoints
const httpRes = add('http-res', 'http response', { name: 'HTTP reply', statusCode: '', headers: {} }, 0, 7);
const httpStatus = add('http-status', 'http in', { name: 'GET /v2v/status', url: '/v2v/status', method: 'get', upload: false, swaggerDoc: '' }, 1, 0);
const fnStatus = func('Build status', body(function () {
    msg.headers = { 'Content-Type': 'application/json' };
    msg.payload = {
        ts: Date.now(),
        source: 'GATEWAY',
        port: env.get('V2V_PORT'),
        gateway: flow.get('gwStatus') || null,
        latest: flow.get('latest') || null,
        activeAlarms: flow.get('visible') || []
    };
    return msg;
}), 1, 1);
wire(httpStatus, fnStatus);
wire(fnStatus, httpRes);

const httpCmd = add('http-cmd', 'http in', { name: 'GET /v2v/command', url: '/v2v/command', method: 'get', upload: false, swaggerDoc: '' }, 1, 0);
wire(httpCmd, fnCmd);
wire(fnCmd, httpRes, 1);
wire(fnWrite, httpRes, 0);

const httpExp = add('http-export', 'http in', { name: 'GET /v2v/export.csv', url: '/v2v/export.csv', method: 'get', upload: false, swaggerDoc: '' }, 1, 0);
const fnExpReq = func('Export request', body(function () {
    const cols = {
        telemetry: ['ts', 'vehicle_id', 'lat', 'lon', 'speed_kmh', 'heading', 'accel', 'roll', 'pitch', 'flags', 'battery', 'rssi', 'pdr', 'distance', 'ttc', 'warn'],
        alarms: ['id', 'ts', 'vehicle_id', 'type', 'severity', 'lat', 'lon', 'acked', 'ack_ts', 'cleared_ts']
    };
    const table = (msg.req.query || {}).table;
    if (!Object.prototype.hasOwnProperty.call(cols, table)) {
        msg.statusCode = 400; msg.headers = { 'Content-Type': 'application/json' };
        msg.payload = { ok: false, error: 'table must be telemetry or alarms' };
        return [null, msg];
    }
    msg.table = table;
    msg.cols = cols[table];
    msg.topic = table === 'telemetry' ? 'SELECT * FROM telemetry ORDER BY ts' : 'SELECT * FROM alarms ORDER BY id';
    return [msg, null];
}), 2, 1);
const dbExport = dbNode('DB export query', 'msg.topic', '', 2);
const fnCsv = func('To CSV', body(function () {
    const rows = Array.isArray(msg.payload) ? msg.payload : [];
    const cols = msg.cols;
    const esc = (v) => {
        if (v === null || v === undefined) return '';
        const s = String(v);
        return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    };
    const lines = [cols.join(',')].concat(rows.map((r) => cols.map((c) => esc(r[c])).join(',')));
    msg.headers = { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="v2v_' + msg.table + '.csv"' };
    msg.payload = lines.join('\r\n') + '\r\n';
    return msg;
}), 1, 3);
wire(httpExp, fnExpReq);
wire(fnExpReq, dbExport, 0);
wire(fnExpReq, httpRes, 1);
wire(dbExport, fnCsv);
wire(fnCsv, httpRes);

// catch node scope = every SQLite node (set after all DB nodes exist)
catchDb.scope = dbNodes.map((n) => n.id);

// ------------------------------------------------------------------ write flows.json
const out = path.join(DIR, 'flows.json');
fs.writeFileSync(out, JSON.stringify(nodes, null, 4) + '\n');
console.log('wrote ' + out + ' (' + nodes.length + ' nodes)');
console.log('wrote ' + path.join(DIR, '..', 'historian', 'schema.sql'));
