// Node-RED settings for the V2V SCADA (userDir = scada/node-red).
// Start with scada/start_scada.bat COMx or scada/start_scada.sh COMx, which set V2V_PORT and cd here.
// Live hardware only: data comes from the OBU #2 gateway over Modbus RTU.
const path = require('path');

// Environment-driven configuration (visible to function nodes through env.get(...)).
process.env.V2V_PORT = process.env.V2V_PORT || '';                      // serial port for GATEWAY (set by start_scada)
process.env.V2V_DB = process.env.V2V_DB || path.join(__dirname, '..', 'historian', 'v2v.db');

// Vehicle-owner accounts, login gate and Family SOS inbox (see lib/v2v_owners.js).
const owners = require(path.join(__dirname, 'lib', 'v2v_owners.js'));

module.exports = {
    userDir: __dirname,
    flowFile: 'flows.json',
    uiPort: process.env.PORT || 1880,
    credentialSecret: false,
    // http://localhost:1880/        landing page (project description, owner login / registration, Family SOS inbox)
    // http://localhost:1880/admin   Node-RED flow editor
    httpAdminRoot: '/admin',
    // public/ = start page; /vendor/three/ = Three.js (Driver View 3D scene), served locally so the demo works offline
    httpStatic: [
        { path: path.join(__dirname, 'public'), root: '/' },
        { path: path.join(__dirname, 'node_modules', 'three', 'build'), root: '/vendor/three/' },
        // /vendor/maplibre/ = MapLibre GL JS (Live Twin 3D map on real OpenStreetMap roads), served locally
        { path: path.join(__dirname, 'node_modules', 'maplibre-gl', 'dist'), root: '/vendor/maplibre/' }
    ],
    // httpNodeAuth (as a function) runs in front of EVERY node route: dashboard, worldmap, http-in.
    // It serves /v2v/api/* and sends visitors without a login back to the landing page.
    httpNodeAuth: owners.middleware,
    // Dashboard 2.0: refuse the live data socket to browsers without a login.
    dashboard: { ioMiddleware: owners.ioGate },
    functionGlobalContext: {
        ModbusRTU: require('modbus-serial'),
        V2V: require(path.join(__dirname, 'lib', 'v2v_modbus.js')),
        V2V_OWNERS: owners
    },
    functionExternalModules: true,
    logging: {
        console: { level: 'info', metrics: false, audit: false }
    }
};
