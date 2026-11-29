// Builds the DFD Level 2 and Level 3 diagrams as PNGs (3200 x 1800, same look as the deck).
// Usage: node build_dfd_l2_l3.js   (needs Google Chrome or Microsoft Edge installed)
// Output: diagrams/2c..2g_*.png
const fs = require("fs");
const os = require("os");
const path = require("path");
const { execFileSync } = require("child_process");

const COL = {
  dk2: "#0E1A2B", lt2: "#EEF2F6", text: "#1B2430",
  amber: "#F5A524", teal: "#1A9AA0", red: "#E5484D", green: "#2E9E62", blue: "#3A6BD1", grey: "#7C8798",
};
const W = 1600, H = 900;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function diagram(title, build) {
  const els = [];
  const markers = new Set();
  const n = {};
  const api = {
    // process: rounded box, "id" line + title line(s) + optional detail line
    P(key, id, t, x, y, o = {}) {
      const w = o.w || 210, h = o.h || 90, fill = o.color || COL.teal;
      n[key] = { x, y, w, h };
      els.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="22" fill="${fill}"/>`);
      const lines = [[id, 20, 700, 1]].concat(t.split("\n").map((l) => [l, 20, 700, 1]));
      if (o.d) o.d.split("\n").forEach((l) => lines.push([l, 15, 400, 0.92]));
      const lh = lines.map((l) => l[1] * 1.18);
      let cy = y + h / 2 - lh.reduce((a, b) => a + b, 0) / 2;
      lines.forEach((l, i) => {
        cy += lh[i];
        els.push(`<text x="${x + w / 2}" y="${cy - lh[i] * 0.22}" text-anchor="middle" font-size="${l[1]}" font-weight="${l[2]}" fill="#fff" fill-opacity="${l[3]}">${esc(l[0])}</text>`);
      });
    },
    // external entity: dark square box
    E(key, t, x, y, o = {}) {
      const w = o.w || 190, h = o.h || 70;
      n[key] = { x, y, w, h };
      els.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${COL.dk2}"/>`);
      api._center(t, x, y, w, h, 20, "#fff", 700);
    },
    // data store: light box, id + name
    D(key, t, x, y, o = {}) {
      const w = o.w || 210, h = o.h || 54;
      n[key] = { x, y, w, h };
      els.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${COL.lt2}" stroke="${COL.grey}" stroke-width="1.5"/>`);
      els.push(`<line x1="${x + 46}" y1="${y}" x2="${x + 46}" y2="${y + h}" stroke="${COL.grey}" stroke-width="1.5"/>`);
      const [id, name] = t.split("|");
      els.push(`<text x="${x + 23}" y="${y + h / 2 + 6}" text-anchor="middle" font-size="18" font-weight="700" fill="${COL.text}">${esc(id)}</text>`);
      const nl = name.split("\n");
      nl.forEach((l, i) => els.push(`<text x="${x + 56}" y="${y + h / 2 + 6 + (i - (nl.length - 1) / 2) * 20}" font-size="${o.fs || 17}" font-weight="700" fill="${COL.text}">${esc(l)}</text>`));
    },
    // reject sink (used in Level 3)
    X(key, t, x, y, w, h) {
      n[key] = { x, y, w, h };
      els.push(`<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="#fff" stroke="${COL.red}" stroke-width="2" stroke-dasharray="8 6"/>`);
      api._center(t, x, y, w, h, 18, COL.red, 700);
    },
    _center(t, x, y, w, h, fs, fill, wt) {
      const ls = t.split("\n");
      ls.forEach((l, i) => els.push(`<text x="${x + w / 2}" y="${y + h / 2 + fs * 0.35 + (i - (ls.length - 1) / 2) * fs * 1.2}" text-anchor="middle" font-size="${fs}" font-weight="${wt}" fill="${fill}">${esc(l)}</text>`));
    },
    // anchor point on a node side: side l/r/t/b, f = 0..1 along that side
    a(key, side, f = 0.5) {
      const b = n[key];
      if (side === "l") return [b.x, b.y + b.h * f];
      if (side === "r") return [b.x + b.w, b.y + b.h * f];
      if (side === "t") return [b.x + b.w * f, b.y];
      return [b.x + b.w * f, b.y + b.h];
    },
    // arrow through points; o.both = two heads, o.dash
    A(pts, color = COL.grey, o = {}) {
      const id = "m" + color.slice(1);
      markers.add(color);
      const d = pts.map((p) => p.join(",")).join(" ");
      els.push(`<polyline points="${d}" fill="none" stroke="${color}" stroke-width="${o.w || 2.5}" ${o.dash ? 'stroke-dasharray="7 5"' : ""} marker-end="url(#${id})" ${o.both ? `marker-start="url(#${id}s)"` : ""}/>`);
    },
    // italic flow label
    L(t, x, y, anchor = "middle", o = {}) {
      t.split("\n").forEach((l, i) => els.push(`<text x="${x}" y="${y + i * 19}" text-anchor="${anchor}" font-size="${o.fs || 16}" font-style="italic" fill="${o.color || COL.grey}" paint-order="stroke" stroke="#fff" stroke-width="5">${esc(l)}</text>`));
    },
    raw(s) { els.push(s); },
    note(t) {
      els.push(`<text x="72" y="828" font-size="15" font-style="italic" fill="${COL.grey}">${esc(t)}</text>`);
    },
  };
  build(api);
  const defs = [...markers].map((c) => {
    const id = "m" + c.slice(1);
    return `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>` +
      `<marker id="${id}s" viewBox="0 0 10 10" refX="1" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="${c}"/></marker>`;
  }).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;padding:0;background:#fff}svg{display:block;font-family:Calibri,Carlito,'Segoe UI',sans-serif}</style></head><body>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><defs>${defs}</defs>
<rect width="${W}" height="${H}" fill="#fff"/>
<text x="72" y="112" font-family="Arial,sans-serif" font-size="50" font-weight="700" fill="${COL.dk2}">${esc(title)}</text>
${els.join("\n")}
<text x="72" y="862" font-size="17" fill="${COL.grey}">V2V Communication System for Indian Roads</text>
</svg></body></html>`;
}

// Grid: 6 columns, 5 rows
const CX = [40, 300, 565, 830, 1095, 1360];
const RY = [165, 300, 435, 570, 705];
const SY = (r) => RY[r] + 18; // a 54 px store centred in a 90 px row

const diagrams = [];

// ============ 2c  Level 2 – on-board processing (1.0–5.0) ============
diagrams.push(["2c_Data_Flow_Diagram_Level2_OBU", diagram("Data flow diagram – Level 2 (OBU, processes 1.0–5.0)", (g) => {
  const { P, E, D, A, L, a } = g;
  E("gps", "GPS satellites", CX[0], RY[0] + 10);
  E("imu", "MPU-6050 IMU", CX[0], RY[1] + 10);
  E("drv", "Driver", CX[0], RY[3] + 10);
  E("veh", "Other vehicles", CX[5], 368);

  P("p11", "1.1", "Read GPS fix", CX[1], RY[0], { d: "lat, lon, speed, heading, UTC" });
  P("p12", "1.2", "Read IMU", CX[1], RY[1], { d: "100 Hz, offset-calibrated" });
  D("d4", "D4|Own vehicle\nstate", CX[2], SY(0) - 4, { h: 62 });
  P("p21", "2.1", "Build BSM", CX[3], RY[0], { d: "every 200 ms ± 40 ms" });
  P("p23", "2.3", "Transmit packet", CX[4], RY[0], { d: "SX1281 2.4 GHz, CRC-16" });

  P("p42", "4.2", "Detect own events", CX[2], RY[1], { color: COL.amber, d: "brake · crash · roll · pothole" });
  P("p22", "2.2", "Queue event packet", CX[3], RY[1], { d: "EEBL / CRASH / HAZARD ×3" });

  D("d4b", "D4|Own vehicle\nstate", CX[1], SY(2) - 4, { h: 62 });
  P("p13", "1.3", "Read push button", CX[0], RY[2], { color: COL.grey, d: "hold 3 s = cancel SOS" });
  D("d3", "D3|Sequence\ntable", CX[3], SY(2) - 4, { h: 62 });

  P("p41", "4.1", "Forward collision\nwarning", CX[1], RY[3], { color: COL.amber, d: "TTC (Level 3)" });
  P("p33", "3.3", "Update neighbour\ntable", CX[2], RY[3], { d: "expire after 1.5 s" });
  P("p32", "3.2", "Validate packet", CX[3], RY[3], { d: "7 checks (Level 3)" });
  P("p31", "3.1", "Receive frame", CX[4], RY[3], { d: "DIO1 IRQ, RSSI / SNR" });

  P("p52", "5.2", "Drive buzzer\n& LEDs", CX[0], RY[4], { color: COL.red });
  P("p51", "5.1", "Select alert\npattern", CX[1], RY[4], { color: COL.red, d: "highest priority wins" });
  D("d1", "D1|Neighbour\ntable", CX[2], SY(4) - 4, { h: 62 });
  P("p43", "4.3", "Handle remote\nevents", CX[3], RY[4], { color: COL.amber, d: "EEBL / SOS / HAZARD / CMD" });

  const T = COL.teal, AM = COL.amber, R = COL.red, G = COL.grey;
  // acquisition
  A([a("gps", "r"), a("p11", "l", 0.55)], G); L("NMEA", 265, 192);
  A([a("imu", "r"), a("p12", "l", 0.55)], G); L("raw data", 265, 327);
  A([a("p11", "r"), a("d4", "l")], G); L("fix", 537, 192);
  A([a("p12", "r", 0.25), a("d4", "b", 0.3)], G); L("roll, pitch", 545, 293, "middle");
  // transmit path
  A([a("d4", "r"), a("p21", "l", 0.5)], T); L("state", 803, 192);
  A([a("p21", "r"), a("p23", "l")], T); L("BSM", 1068, 200);
  A([a("p12", "r", 0.6), a("p42", "l", 0.6)], AM); L("accel", 537, 372);
  A([a("p42", "r"), a("p22", "l")], AM); L("event", 803, 337);
  A([a("p22", "r"), [1150, 345], a("p23", "b", 0.27)], T); L("queued ×3", 1158, 300, "start");
  A([a("p23", "r"), [1455, 210], a("veh", "t")], T, { w: 3 }); L("radio packets", 1460, 248, "start", { color: T });
  // receive path
  A([a("veh", "b"), [1455, 615], a("p31", "r")], T, { w: 3 }); L("radio frame", 1460, 520, "start", { color: T });
  A([a("p31", "l"), a("p32", "r")], T); L("bytes", 1068, 607);
  A([a("p32", "t", 0.5), a("d3", "b", 0.5)], G, { both: true }); L("last seq", 945, 548, "start");
  A([a("p32", "l"), a("p33", "r")], T); L("valid", 803, 607);
  A([a("p32", "b", 0.5), a("p43", "t", 0.5)], AM); L("event / cmd", 945, 688, "start");
  A([a("p33", "b", 0.5), a("d1", "t", 0.5)], G);
  // risk
  A([a("d1", "l", 0.25), a("p41", "r", 0.85)], G); L("neighbours", 548, 690, "start");
  A([a("d4b", "b", 0.5), a("p41", "t", 0.5)], G); L("own state", 415, 557, "start");
  A([a("p41", "b", 0.5), a("p51", "t", 0.5)], R); L("warn level", 415, 688, "start");
  A([[CX[3], 760], [790, 760], [790, 790], [510, 790]], R, { dash: false }); // 4.3 -> 5.1 (drawn below boxes)
  A([a("p42", "b", 0.2), [607, 520], [524, 520], [524, 775], [510, 775]], R); L("SOS (crash / roll)", 534, 440, "start", { color: R });
  // alerts
  A([a("p51", "l"), a("p52", "r")], R); L("pattern", 274, 742);
  A([a("p52", "t", 0.5), a("drv", "b", 0.5)], R); L("beep, lights", 152, 690, "start");
  A([a("drv", "t", 0.5), a("p13", "b", 0.5)], G); L("button", 138, 555, "end");
  A([a("p13", "r", 0.5), [272, 480], [272, 683], [330, 683], [330, 705]], G, { dash: true }); L("cancel SOS", 264, 556, "end");
  g.note("D4 is drawn twice to avoid crossing lines. 4.2 also raises the local SOS alert. Process 6.0 (gateway) reads D1 and D4: see the next diagram.");
})]);

// ============ 2d  Level 2 – gateway & SCADA (6.0–7.0) ============
diagrams.push(["2d_Data_Flow_Diagram_Level2_Gateway_SCADA", diagram("Data flow diagram – Level 2 (gateway 6.0 and SCADA 7.0)", (g) => {
  const { P, E, D, A, L, a, raw } = g;
  // boundary
  raw(`<line x1="800" y1="150" x2="800" y2="810" stroke="${COL.grey}" stroke-width="2" stroke-dasharray="10 8"/>`);
  raw(`<text x="420" y="160" text-anchor="middle" font-size="18" font-weight="700" fill="${COL.grey}">OBU #2 (STM32 gateway)</text>`);
  raw(`<text x="1180" y="160" text-anchor="middle" font-size="18" font-weight="700" fill="${COL.grey}">SCADA laptop (Node-RED)</text>`);
  const C = [40, 300, 560, 850, 1110, 1370];
  const Y = [185, 320, 455, 590, 715];

  E("veh", "Other vehicles", C[0], Y[0] + 10);
  P("p30", "3.0", "Receive & validate\n(Level 1)", C[0], Y[1], { color: COL.grey });
  D("d1", "D1|Neighbour\ntable", C[0], Y[2] + 14, { h: 62 });
  D("d4", "D4|Own vehicle\nstate", C[1], Y[2] + 14, { h: 62 });
  P("p61", "6.1", "Fill register map", C[0], Y[3], { color: COL.grey, d: "every 100 ms, 3 slots" });
  P("p64", "6.4", "Track ACK / PONG", C[1], Y[1], { color: COL.grey, d: "ack count, RTT" });
  D("d5", "D5|Modbus holding\nregisters", C[1], Y[4] + 14, { h: 62, fs: 16 });
  P("p62", "6.2", "Modbus RTU slave", C[2], Y[3], { color: COL.grey, d: "ID 1 · FC 03 / 06 / 16" });
  P("p63", "6.3", "Execute command", C[2], Y[0], { color: COL.grey, d: "codes 1–5 → radio" });

  P("p72", "7.2", "Decode & build\nview model", C[3], Y[1], { color: COL.green });
  P("p73", "7.3", "Alarm logic", C[4], Y[1], { color: COL.green, d: "raise / clear / ack" });
  P("p74", "7.4", "Dashboard & map", C[4], 165, { color: COL.green, h: 80 });
  P("p75", "7.5", "Log telemetry", C[4], 455, { color: COL.green, h: 80 });
  D("d2", "D2|SQLite historian\n(telemetry, alarms)", C[4], Y[3] + 14, { h: 62, fs: 15 });
  P("p71", "7.1", "Poll registers", C[3], Y[3], { color: COL.green, d: "Modbus master, 250 ms" });
  P("p76", "7.6", "Send operator\ncommand", C[3], Y[4], { color: COL.green, d: "writes regs 100–103" });
  P("p77", "7.7", "History & CSV\nexport", C[4], Y[4], { color: COL.green });
  E("op", "Operator", C[5], Y[1] + 10);

  const T = COL.teal, G = COL.grey, GR = COL.green, R = COL.red;
  A([a("veh", "b"), a("p30", "t")], T, { w: 3 }); L("radio packets", 145, 290, "start", { color: T });
  A([a("p30", "b"), a("d1", "t")], G); L("valid", 145, 432, "start");
  A([a("p30", "r"), a("p64", "l")], G); L("ACK, PONG", 275, 312);
  A([a("d1", "b"), a("p61", "t")], G); L("vehicles", 145, 570, "start");
  A([a("d4", "b", 0.3), [363, 635], a("p61", "r", 0.5)], G); L("own state", 372, 570, "start");
  A([a("p61", "b", 0.5), [145, 760], a("d5", "l", 0.5)], G); L("slot values", 152, 700, "start");
  A([a("p64", "r", 0.5), [535, 365], [535, 745], [510, 745]], G); L("counters", 545, 520, "start");
  A([a("d5", "r", 0.75), [665, 775], a("p62", "b", 0.5)], G, { both: true }); L("read / write", 676, 735, "start");
  A([a("p62", "t", 0.5), a("p63", "b", 0.5)], G); L("command (reg 103)", 676, 430, "start");
  A([a("p63", "l"), a("veh", "r")], T, { w: 3 }); L("COMMAND / PING", 400, 212, "middle", { color: T });
  // across the USB link
  A([a("p62", "r", 0.35), a("p71", "l", 0.35)], GR, { w: 3, both: true }); L("Modbus RTU / USB", 810, 578, "middle", { color: GR });
  A([a("p76", "l", 0.5), [820, 760], [820, 662], [770, 662]], GR); L("write cmd", 812, 795, "end", { color: GR });
  // SCADA
  A([a("p71", "t", 0.25), a("p72", "b", 0.25)], GR); L("registers", 912, 500, "start");
  A([a("p72", "b", 0.8), [1018, 495], a("p75", "l", 0.5)], GR); L("rows", 1026, 470, "start");
  A([a("p75", "b", 0.5), a("d2", "t", 0.5)], GR);
  A([a("p72", "r"), a("p73", "l")], GR); L("states", 1085, 355, "middle");
  A([a("p72", "t", 0.5), [955, 205], a("p74", "l", 0.5)], GR); L("map, gauges", 965, 260, "start");
  A([a("p73", "t", 0.5), a("p74", "b", 0.5)], R); L("alarms", 1225, 290, "start", { color: R });
  A([a("p73", "r", 0.8), [1345, 392], [1345, 635], a("d2", "r", 0.5)], GR); L("alarm rows", 1352, 520, "start");
  A([a("p74", "r"), [1465, 205], a("op", "t", 0.5)], GR, { w: 3 }); L("live view", 1475, 270, "start");
  A([a("op", "l", 0.25), [1320, 347.5]], R); L("ack", 1345, 338, "middle", { color: R });
  A([a("d2", "b", 0.5), a("p77", "t", 0.5)], GR); L("query", 1225, 698, "start");
  A([a("p77", "r", 0.5), [1430, 760], [1430, 400]], GR); L("reports", 1422, 600, "end");
  A([[1520, 400], [1520, 832], [955, 832], a("p76", "b", 0.5)], GR); L("command", 1512, 600, "end");
})]);

// ============ Level 3 helper: a two-row pipeline of checks ============
function pipeline(title, input, steps, accept, opts) {
  return diagram(title, (g) => {
    const { P, E, D, A, L, a, X } = g;
    const w = 220, gap = 62, x0 = 270;
    const rows = [steps.slice(0, 4), steps.slice(4)];
    const ys = [200, 500];
    E("in", input, 40, ys[0] + 10, { w: 180 });
    const keys = [];
    rows.forEach((row, r) => row.forEach((s, i) => {
      const x = r === 0 ? x0 + i * (w + gap) : x0 + (3 - i) * (w + gap);
      const k = "s" + keys.length;
      P(k, s.id, s.t, x, ys[r], { w, h: 116, d: s.d, color: s.color || opts.color });
      keys.push(k);
    }));
    A([a("in", "r"), a("s0", "l")], COL.grey); L(opts.inLabel || "", 245, ys[0] + 38, "middle");
    for (let i = 0; i + 1 < keys.length; i++) {
      const s = steps[i];
      if (i === 3) {
        const p1 = a(keys[i], "r"), p2 = a(keys[i + 1], "r");
        A([p1, [p1[0] + 32, p1[1]], [p1[0] + 32, p2[1]], p2], opts.color); L(s.pass || "", p1[0] + 40, 412, "start");
      } else if (i < 3) {
        A([a(keys[i], "r"), a(keys[i + 1], "l")], opts.color); L(s.pass || "", a(keys[i], "r")[0] + gap / 2, ys[0] + 38, "middle");
      } else {
        A([a(keys[i], "l"), a(keys[i + 1], "r")], opts.color); L(s.pass || "", a(keys[i], "l")[0] - gap / 2, ys[1] + 38, "middle");
      }
    }
    opts.extra && opts.extra(g, keys, ys);
    // output
    const last = keys[keys.length - 1];
    E("out", accept.e, 40, ys[1] + 15, { w: 180, h: accept.h || 70 });
    A([a(last, "l"), a("out", "r")], opts.color, { w: 3 }); L(accept.l, 245, ys[1] + 2, "middle", { color: opts.color });
    if (opts.note) g.note(opts.note);
  });
}

// ============ 2e  Level 3 – 3.2 Validate packet ============
diagrams.push(["2e_Data_Flow_Diagram_Level3_Validate", pipeline(
  "Data flow diagram – Level 3 (3.2 Validate packet)",
  "3.1 Receive\nframe",
  [
    { id: "3.2.1", t: "Check length", d: "must be 32 bytes", pass: "" },
    { id: "3.2.2", t: "Check start byte", d: "first byte = start", pass: "" },
    { id: "3.2.3", t: "Verify CRC-16", d: "CCITT over bytes 0–29", pass: "" },
    { id: "3.2.4", t: "Drop own packet", d: "vehicle ID ≠ my ID", pass: "foreign" },
    { id: "3.2.5", t: "Check sequence", d: "drop duplicate / older;\nsilent > 5 s = reboot", pass: "new" },
    { id: "3.2.6", t: "Check freshness", d: "age ≤ 500 ms\n(both sides have GPS)", pass: "fresh" },
    { id: "3.2.7", t: "Check target", d: "CMD / PING / ACK / PONG:\ntarget 0 or my ID", pass: "for me" },
    { id: "3.2.8", t: "Commit sequence", d: "store last seq + time", pass: "" },
  ],
  { e: "3.3 Update\nneighbour table\n4.3 · 6.4", h: 90, l: "valid packet" },
  {
    color: COL.teal, inLabel: "bytes",
    extra(g, keys, ys) {
      const { X, A, L, a, D } = g;
      X("rej", "Discard packet", 270, 375, 1066, 56);
      // top row rejects go down into the bar, bottom row rejects go up into it
      [0, 1, 2, 3].forEach((i) => { const p = a(keys[i], "b", 0.3); A([p, [p[0], 375]], COL.red, { w: 2 }); });
      [4, 5, 6].forEach((i) => { const p = a(keys[i], "t", 0.3); A([p, [p[0], 431]], COL.red, { w: 2 }); });
      L("fail", a(keys[0], "b", 0.3)[0] + 8, 360, "start", { color: COL.red });
      L("CRC error → counter", a(keys[2], "b", 0.3)[0] + 8, 360, "start", { color: COL.red });
      D("d3", "D3|Sequence table", 700, 690, { w: 230 });
      A([a(keys[4], "b", 0.5), [a(keys[4], "b", 0.5)[0], 717], a("d3", "r")], COL.grey, { both: true }); L("last seq, last seen", 1150, 708, "middle");
      A([a(keys[7], "b", 0.5), [a(keys[7], "b", 0.5)[0], 717], a("d3", "l")], COL.grey); L("new seq", 560, 708, "middle");
    },
    note: "Each check drops the packet at the first failure. The sequence entry is written only after checks 3.2.5–3.2.7 all pass.",
  },
)]);

// ============ 2f  Level 3 – 4.1 Forward collision warning ============
diagrams.push(["2f_Data_Flow_Diagram_Level3_FCW", pipeline(
  "Data flow diagram – Level 3 (4.1 Forward collision warning)",
  "D1 Neighbour\ntable",
  [
    { id: "4.1.1", t: "Expire neighbours", d: "drop if silent > 1.5 s\n(every 50 ms)", pass: "live" },
    { id: "4.1.2", t: "Relative position", d: "distance, bearing\n(both need GPS)", pass: "d, θ" },
    { id: "4.1.3", t: "Filter: ahead,\nsame direction", d: "≤ 20° ahead, ≤ 30° heading,\nown speed ≥ 1 m/s", pass: "" },
    { id: "4.1.4", t: "Closing speed\n& TTC", d: "TTC = d / v_close;\nheadway = d / v", pass: "TTC, headway" },
    { id: "4.1.5", t: "Classify risk", d: "TTC ≤ 2 s CRITICAL;\nTTC ≤ 4 s or headway < 1 s\nCAUTION", pass: "level" },
    { id: "4.1.6", t: "Worst of all\nneighbours", d: "max level, min TTC", pass: "raw max" },
    { id: "4.1.7", t: "Hysteresis", d: "rise at once;\ndrop after 1 s", color: COL.red },
  ],
  { e: "5.1 Select\nalert pattern", l: "warn level" },
  {
    color: COL.amber, inLabel: "",
    extra(g, keys) {
      const { D, A, L, a, X } = g;
      D("d4", "D4|Own vehicle\nstate", 40, 330, { w: 180, h: 62 });
      A([a("d4", "r"), [596, 361], a(keys[1], "b", 0.2)], COL.grey); L("own position, heading, speed", 236, 352, "start");
      X("safe", "SAFE (no warning from this neighbour)", 552, 372, 784, 52);
      [1, 2].forEach((i) => { const p = a(keys[i], "b", 0.5); A([p, [p[0], 372]], COL.red, { w: 2 }); });
      L("no GPS", a(keys[1], "b", 0.5)[0] + 8, 352, "start", { color: COL.red });
      L("not ahead / slow", a(keys[2], "b", 0.5)[0] + 8, 352, "start", { color: COL.red });
      D("d5", "D5|Registers (TTC,\ndistance, warn)", 850, 690, { w: 230, h: 62, fs: 15 });
      A([a(keys[4], "b", 0.5), [a(keys[4], "b", 0.5)[0], 721], a("d5", "r")], COL.grey); L("per-slot TTC, distance (gateway)", 1100, 712, "start");
    },
    note: "Runs at 20 Hz for every neighbour. The 1 s drop delay stops the buzzer flickering when TTC hovers near a threshold.",
  },
)]);

// ============ 2g  Level 3 – 4.2 Detect own events ============
diagrams.push(["2g_Data_Flow_Diagram_Level3_Events", diagram("Data flow diagram – Level 3 (4.2 Detect own events)", (g) => {
  const { P, E, D, A, L, a, X } = g;
  const AM = COL.amber, R = COL.red, T = COL.teal, G = COL.grey;
  E("imu", "1.2 Read IMU", 40, 200, { w: 180 });
  D("d4", "D4|Own vehicle\nstate", 40, 560, { w: 180, h: 62 });
  const xs = [330, 620, 910], w = 250;
  P("b", "4.2.1", "Hard-brake detector", xs[0], 175, { w, h: 110, color: AM, d: "a_long < −3.9 m/s²\nfor ≥ 200 ms, moving" });
  P("p", "4.2.2", "Pothole detector", xs[0], 455, { w, h: 110, color: AM, d: "|vertical a| > 1.5 g,\nmoving, GPS fix" });
  P("c", "4.2.3", "Crash detector", xs[1], 175, { w, h: 110, color: R, d: "> 4 g, then stopped\nwithin 3 s" });
  P("r", "4.2.4", "Rollover detector", xs[1], 455, { w, h: 110, color: R, d: "|roll| or |pitch| > 60°\nfor ≥ 1 s" });
  P("s", "4.2.5", "Enter SOS state", xs[2], 315, { w, h: 110, color: R, d: "SOS alert on;\nCRASH packet every 1 s" });
  E("eebl", "2.2 Queue\nEEBL ×3", 1250, 180, { w: 190, h: 80 });
  E("haz", "2.2 Queue\nHAZARD ×3", 1250, 470, { w: 190, h: 80 });
  E("crash", "2.2 Queue\nCRASH ×3", 1250, 325, { w: 190, h: 80 });
  E("alert", "5.1 Select\nalert pattern", 1250, 640, { w: 190, h: 80 });
  E("btn", "1.3 Push button", 640, 690, { w: 210, h: 70 });

  A([a("imu", "r", 0.4), a("b", "l", 0.4)], G); L("a_long", 275, 220, "middle");
  A([a("imu", "r", 0.7), [270, 249], [270, 500], a("p", "l", 0.4)], G); L("a_vertical", 262, 400, "end");
  A([a("imu", "b", 0.5), [130, 340], [590, 340], [590, 220], a("c", "l", 0.4)], G); L("total g", 360, 332, "middle");
  A([[590, 340], [590, 500], a("r", "l", 0.4)], G); L("roll, pitch", 598, 420, "start");
  A([a("d4", "r", 0.5), [300, 591], [300, 543], a("p", "l", 0.8)], G, { dash: true }); L("speed, GPS fix", 130, 650, "middle"); L("(also used by 4.2.1, 4.2.3)", 130, 670, "middle", { fs: 14 });
  A([a("b", "r", 0.3), [600, 208], [600, 150], [1200, 150], [1200, 210], a("eebl", "l", 0.4)], AM); L("hard brake", 900, 142, "middle", { color: AM });
  A([a("p", "b", 0.5), [455, 600], [1200, 600], [1200, 520], a("haz", "l", 0.62)], AM); L("pothole (lat, lon)", 900, 592, "middle", { color: AM });
  A([a("c", "r", 0.6), [1035, 241], a("s", "t", 0.5)], R); L("crash", 1045, 270, "start", { color: R });
  A([a("r", "r", 0.4), [1035, 499], a("s", "b", 0.5)], R); L("rollover", 1028, 470, "end", { color: R });
  A([a("s", "r", 0.5), a("crash", "l", 0.5)], R); L("SOS", 1205, 360, "middle", { color: R });
  A([a("s", "b", 0.85), [1122, 680], a("alert", "l", 0.5)], R); L("SOS_LOCAL", 1132, 640, "start", { color: R });
  A([a("btn", "r", 0.5), [1080, 725], [1080, 425]], G, { dash: true }); L("held 3 s → cancel SOS", 870, 716, "start");
  g.note("Brake and pothole each have a lock-out so one event is not reported twice. Crash fires once; rollover re-arms when the vehicle is level again.");
})]);

// ---------------- render ----------------
const browsers = [
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
];
const browser = browsers.find((b) => fs.existsSync(b));
if (!browser) throw new Error("Chrome or Edge not found");
const outDir = path.join(__dirname, "diagrams");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dfd-"));
for (const [name, html] of diagrams) {
  const htmlPath = path.join(tmp, name + ".html");
  fs.writeFileSync(htmlPath, html);
  const png = path.join(outDir, name + ".png");
  execFileSync(browser, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
    `--window-size=${W},${H}`, `--screenshot=${png}`, "file:///" + htmlPath.replace(/\\/g, "/"),
  ], { stdio: "ignore" });
  console.log("wrote", png);
}
