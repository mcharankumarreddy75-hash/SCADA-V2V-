'use strict';
// Host test for scada/node-red/lib/v2v_owners.js: registration, login, session gate, operator access,
// Family SOS dispatch and the SOS inbox. Uses a temporary SQLite file; run with:
//   node tests/host/test_owners.js
const path = require('path');
const fs = require('fs');
const os = require('os');
const assert = require('assert');
const http = require('http');

const NR = path.join(__dirname, '..', '..', 'scada', 'node-red');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'v2v-owners-'));
process.env.V2V_DB = path.join(tmp, 'test.db');
const express = require(path.join(NR, 'node_modules', 'express'));
const owners = require(path.join(NR, 'lib', 'v2v_owners.js'));

const app = express();
app.use(owners.middleware);
app.get('/dashboard/overview', (req, res) => res.send('dash'));
const server = http.createServer(app);

function call (port, method, url, body, cookie, headers) {
    return new Promise((resolve, reject) => {
        const data = body === undefined ? null : JSON.stringify(body);
        const h = Object.assign({ Accept: 'application/json' }, headers || {});
        if (data !== null) { h['Content-Type'] = h['Content-Type'] || 'application/json'; h['Content-Length'] = Buffer.byteLength(data); }
        if (cookie) h.Cookie = cookie;
        const req = http.request({ host: '127.0.0.1', port, method, path: url, headers: h }, (res) => {
            let s = ''; res.on('data', (c) => { s += c; });
            res.on('end', () => { let j = null; try { j = JSON.parse(s); } catch (e) { /* not JSON */ } resolve({ status: res.statusCode, headers: res.headers, json: j, text: s }); });
        });
        req.on('error', reject);
        if (data !== null) req.write(data);
        req.end();
    });
}
const cookieOf = (r) => (r.headers['set-cookie'] || [''])[0].split(';')[0];

(async () => {
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    const port = server.address().port;
    const c = (m, u, b, ck, h) => call(port, m, u, b, ck, h);
    let n = 0; const ok = (cond, msg) => { assert.ok(cond, msg); n += 1; };

    // normalisers
    ok(owners.normVehicle('ka 1 ab 1234') === 'KA-01-AB-1234', 'vehicle normalised');
    ok(owners.normVehicle('22bh1234aa') === '22-BH-1234-AA', 'Bharat series');
    ok(owners.normVehicle('hello') === null, 'bad vehicle rejected');
    ok(owners.normMobile('+91 98765 43210') === '9876543210', '+91 prefix removed');
    ok(owners.normMobile('12345') === null && owners.normMobile('5876543210') === null, 'bad mobiles rejected');

    // gate: dashboard needs a login
    let r = await c('GET', '/dashboard/overview', undefined, null, { Accept: 'text/html' });
    ok(r.status === 302 && r.headers.location.startsWith('/?next='), 'dashboard redirects to landing');
    r = await c('GET', '/v2v/api/me');
    ok(r.status === 401, 'me without login is 401');

    // registration validation
    const reg = { name: 'Ravi Kumar', mobile: '9876543210', vehicle: 'KA-01-AB-1234', obuId: 1, family1: '9123456780', family2: '', password: 'secret123' };
    r = await c('POST', '/v2v/api/register', Object.assign({}, reg, { obuId: 3 }));
    ok(r.status === 400 && r.json.field === 'obuId', 'obuId must be 1 or 2');
    r = await c('POST', '/v2v/api/register', Object.assign({}, reg, { family1: reg.mobile }));
    ok(r.status === 400 && r.json.field === 'family1', 'family number differs from own');
    r = await c('POST', '/v2v/api/register', Object.assign({}, reg, { password: 'short' }));
    ok(r.status === 400 && r.json.field === 'password', 'password length');
    r = await c('POST', '/v2v/api/register', reg, null, { 'Content-Type': 'text/plain' });
    ok(r.status === 400 || r.status === 415, 'non-JSON rejected (got ' + r.status + ' ' + r.text.slice(0, 80) + ')');

    // register owner 1 -> logged in
    r = await c('POST', '/v2v/api/register', reg);
    ok(r.status === 200 && r.json.profile.vehicle === 'KA-01-AB-1234' && r.json.profile.obuId === 1, 'register ok');
    const ck1 = cookieOf(r);
    ok(/HttpOnly/.test(r.headers['set-cookie'][0]) && /SameSite=Lax/.test(r.headers['set-cookie'][0]), 'cookie flags');
    r = await c('GET', '/v2v/api/me', undefined, ck1);
    ok(r.status === 200 && r.json.role === 'owner' && r.json.name === 'Ravi Kumar' && !('pw_hash' in r.json), 'me returns profile, no hash');
    r = await c('GET', '/dashboard/overview', undefined, ck1, { Accept: 'text/html' });
    ok(r.status === 200, 'dashboard open with session');

    // duplicates
    r = await c('POST', '/v2v/api/register', Object.assign({}, reg, { vehicle: 'KA-02-CD-5678', obuId: 2 }));
    ok(r.status === 409 && r.json.field === 'mobile', 'duplicate mobile');
    r = await c('POST', '/v2v/api/register', Object.assign({}, reg, { mobile: '9000000001', vehicle: 'KA-02-CD-5678' }));
    ok(r.status === 409 && r.json.field === 'obuId', 'OBU already linked');
    r = await c('POST', '/v2v/api/register', { name: 'Sita Devi', mobile: '9000000001', vehicle: 'KA-02-CD-5678', obuId: 2, family1: '9000000002', family2: '9000000003', password: 'another123' });
    ok(r.status === 200, 'second owner registered');
    r = await c('GET', '/v2v/api/me', undefined, ck1);
    ok(r.json.plates['1'] === 'KA-01-AB-1234' && r.json.plates['2'] === 'KA-02-CD-5678', 'plates map for click-to-identify');

    // login
    r = await c('POST', '/v2v/api/login', { mobile: '9876543210', vehicle: 'KA-01-AB-1234', password: 'wrong-pass' });
    ok(r.status === 401, 'wrong password');
    r = await c('POST', '/v2v/api/login', { mobile: '9876543210', vehicle: 'KA-02-CD-5678', password: 'secret123' });
    ok(r.status === 401, 'vehicle must belong to that mobile');
    r = await c('POST', '/v2v/api/login', { mobile: '98765 43210', vehicle: 'ka01ab1234', password: 'secret123' });
    ok(r.status === 200 && r.json.profile.family1 === '9123456780', 'login ok (formats normalised)');
    const ck2 = cookieOf(r);

    // fleet-wide endpoints are operator-only
    r = await c('GET', '/v2v/status');
    ok(r.status === 401, 'status needs login');
    r = await c('GET', '/v2v/command?code=4&param=0&target=1', undefined, ck2);
    ok(r.status === 403, 'owner cannot send vehicle commands');
    r = await c('GET', '/v2v/export.csv?table=telemetry', undefined, ck2);
    ok(r.status === 403, 'owner cannot export fleet data');

    // operator: localhost only
    r = await c('GET', '/v2v/api/operator');
    ok(r.status === 302 && r.headers.location === '/dashboard/overview', 'operator from localhost');
    const ckOp = cookieOf(r);
    r = await c('GET', '/v2v/api/me', undefined, ckOp);
    ok(r.json.role === 'operator', 'operator session');
    r = await c('GET', '/v2v/status', undefined, ckOp);
    ok(r.status === 404, 'operator passes the gate (no route in this test app)');

    // Family SOS
    let sent = await owners.dispatchSos({ obuId: 1, type: 'CRASH', ts: 1796400000000, lat: 17.385, lon: 78.4867, gpsValid: true });
    ok(sent === 1, 'one family number -> one message');
    sent = await owners.dispatchSos({ obuId: 2, type: 'ROLLOVER', ts: 1796400001000, lat: 0, lon: 0, gpsValid: false });
    ok(sent === 2, 'two family numbers -> two messages');
    sent = await owners.dispatchSos({ obuId: 9, type: 'CRASH', ts: 1, lat: 1, lon: 1, gpsValid: true });
    ok(sent === 0, 'unregistered OBU -> nothing');

    r = await c('POST', '/v2v/api/sos-inbox', { mobile: '9123456780', vehicle: 'KA-01-AB-1234' });
    ok(r.status === 200 && r.json.messages.length === 1, 'inbox finds message');
    const msg = r.json.messages[0];
    ok(msg.ownerName === 'Ravi Kumar' && msg.alertType === 'CRASH' && msg.mapsUrl === 'https://maps.google.com/?q=17.385000,78.486700' && msg.unread, 'message content + maps link');
    r = await c('POST', '/v2v/api/sos-inbox', { mobile: '9123456780', vehicle: 'KA-01-AB-1234' });
    ok(r.json.messages[0].unread === false, 'marked read');
    r = await c('POST', '/v2v/api/sos-inbox', { mobile: '9123456780', vehicle: 'KA-02-CD-5678' });
    ok(r.json.messages.length === 0, 'needs the matching vehicle number');
    r = await c('POST', '/v2v/api/sos-inbox', { mobile: '9000000003', vehicle: 'KA-02-CD-5678' });
    ok(r.json.messages.length === 1 && r.json.messages[0].mapsUrl === null && r.json.messages[0].alertType === 'ROLLOVER', 'no GPS fix -> no link');

    // profile & settings
    r = await c('POST', '/v2v/api/profile', { name: 'Ravi K', family1: '9123456781', family2: '9123456782' }, ck2);
    ok(r.status === 200 && r.json.profile.name === 'Ravi K' && r.json.profile.family2 === '9123456782', 'profile updated');
    r = await c('POST', '/v2v/api/profile', { name: 'Ravi K', family1: '9876543210' }, ck2);
    ok(r.status === 400 && r.json.field === 'family1', 'own number refused as family');
    r = await c('POST', '/v2v/api/profile', { name: 'X', family1: '9123456781' });
    ok(r.status === 401, 'profile needs login');

    // extra profile fields: contact names/relations, personal and medical details (partial updates)
    r = await c('POST', '/v2v/api/profile', { family1Name: 'Lakshmi', family1Rel: 'mother', email: 'Ravi@Example.com', dob: '1990-05-17',
        bloodGroup: 'b+', licence: 'ka01 2011 0012345', address: '12, MG Road\nBengaluru', medical: 'Allergic to penicillin' }, ck2);
    const p = r.json && r.json.profile;
    ok(r.status === 200 && p.family1Name === 'Lakshmi' && p.family1Rel === 'Mother' && p.email === 'ravi@example.com' && p.dob === '1990-05-17' &&
        p.bloodGroup === 'B+' && p.licence === 'KA0120110012345' && p.address === '12, MG Road\nBengaluru' && p.medical === 'Allergic to penicillin', 'extra fields saved + normalised');
    ok(p.name === 'Ravi K' && p.family1 === '9123456781' && p.family2 === '9123456782', 'fields not sent are kept');
    for (const [body, field] of [[{ email: 'not-an-email' }, 'email'], [{ dob: '2099-01-01' }, 'dob'], [{ dob: '1990-02-30' }, 'dob'],
        [{ bloodGroup: 'C+' }, 'bloodGroup'], [{ licence: '12345' }, 'licence'], [{ family1Rel: 'Boss' }, 'family1Rel'],
        [{ family2Name: 'R2-D2' }, 'family2Name'], [{ address: 'x'.repeat(201) }, 'address'], [{ family2: '9123456781' }, 'family2']]) {
        r = await c('POST', '/v2v/api/profile', body, ck2);
        ok(r.status === 400 && r.json.field === field, 'rejects bad ' + field);
    }
    r = await c('POST', '/v2v/api/profile', { family2Name: 'Arjun', family2Rel: 'Brother' }, ck2);
    ok(r.status === 200 && r.json.profile.family2Name === 'Arjun', 'contact 2 named');
    r = await c('POST', '/v2v/api/profile', { family2: '' }, ck2);
    ok(r.status === 200 && r.json.profile.family2 === null && r.json.profile.family2Name === '' && r.json.profile.family2Rel === '', 'removing contact 2 clears its name');
    r = await c('POST', '/v2v/api/profile', { family2Name: 'Arjun', family2Rel: 'Brother' }, ck2);
    ok(r.status === 400 && r.json.field === 'family2', 'contact 2 name without a number refused (not silently dropped)');
    ok(owners.normEmail('name@example.xn--h2brj9c') === 'name@example.xn--h2brj9c', 'punycode TLD email accepted');
    r = await c('POST', '/v2v/api/profile', { email: '', medical: '' }, ck2);
    ok(r.status === 200 && r.json.profile.email === '' && r.json.profile.medical === '' && r.json.profile.bloodGroup === 'B+', 'optional fields cleared');
    r = await c('GET', '/v2v/api/me', undefined, ck2);
    ok(r.json.family1Rel === 'Mother' && r.json.licence === 'KA0120110012345', '/me returns the new fields');
    r = await c('POST', '/v2v/api/profile', { family2: '9123456782' }, ck2);
    ok(r.status === 200, 'contact 2 restored');
    ok(owners.normDob('2010-12-08', Date.UTC(2026, 11, 8)) === '2010-12-08' && owners.normDob('2010-12-09', Date.UTC(2026, 11, 8)) === null, 'minimum age boundary');
    r = await c('GET', '/v2v/api/my-sos', undefined, ck2);
    ok(r.status === 200 && r.json.messages.length === 1 && r.json.messages[0].recipient === '9123456780', 'owner sees sent SOS');
    r = await c('POST', '/v2v/api/password', { current: 'nope-nope', next: 'newsecret123' }, ck2);
    ok(r.status === 400 && r.json.field === 'current', 'wrong current password');
    r = await c('POST', '/v2v/api/password', { current: 'secret123', next: 'newsecret123' }, ck2);
    ok(r.status === 200, 'password changed');
    r = await c('GET', '/v2v/api/me', undefined, ck1);
    ok(r.status === 401, 'other sessions ended after password change');
    r = await c('POST', '/v2v/api/login', { mobile: '9876543210', vehicle: 'KA-01-AB-1234', password: 'newsecret123' });
    ok(r.status === 200, 'login with new password');

    // logout ends the session
    r = await c('POST', '/v2v/api/logout', {}, ck2);
    r = await c('GET', '/v2v/api/me', undefined, ck2);
    ok(r.status === 401, 'logout ends session');

    // delete account (needs password), frees the OBU unit
    r = await c('POST', '/v2v/api/login', { mobile: '9000000001', vehicle: 'KA-02-CD-5678', password: 'another123' });
    const ck3 = cookieOf(r);
    r = await c('POST', '/v2v/api/delete-account', { password: 'wrong-one' }, ck3);
    ok(r.status === 400, 'delete needs the password');
    r = await c('POST', '/v2v/api/delete-account', { password: 'another123' }, ck3);
    ok(r.status === 200, 'account deleted');
    r = await c('GET', '/v2v/api/me', undefined, ck3);
    ok(r.status === 401, 'deleted account is logged out');
    r = await c('POST', '/v2v/api/register', { name: 'New Owner', mobile: '9000000009', vehicle: 'KA-03-EF-9999', obuId: 2, family1: '9000000008', password: 'third12345' });
    ok(r.status === 200, 'OBU 2 can be registered again');

    console.log('owners: ' + n + ' checks passed');
    server.close();
    process.exit(0);
})().catch((e) => { console.error('owners test FAILED:', e.message); process.exit(1); });
