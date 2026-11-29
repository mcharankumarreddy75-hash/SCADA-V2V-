const pptxgen = require("pptxgenjs");
const React = require("react");
const RDS = require("react-dom/server");
const sharp = require("sharp");
const fa = require("react-icons/fa");
const path = require("path");
const { applyTheme } = require("C:/Users/mchar/.claude/skills/synced/3bab4da3-3a7b-4f34-8e7b-28b41600b04b_7bf7fb68-6a97-4c4d-8c1e-1e64e40c6e3e/pptx/scripts/apply_theme.js");

const PROJ = "C:/final year project v2v communication";
const OUT = process.argv[2] || "V2V_Project_Review.pptx";

const THEME = {
  name: "V2V Indian Roads",
  headFontFace: "Arial",
  bodyFontFace: "Calibri",
  colors: {
    dk1: "1B2430", lt1: "FFFFFF", dk2: "0E1A2B", lt2: "EEF2F6",
    accent1: "F5A524", accent2: "1A9AA0", accent3: "E5484D", accent4: "2E9E62",
    accent5: "3A6BD1", accent6: "7C8798", hlink: "3A6BD1", folHlink: "7C8798",
  },
};
const HEX = THEME.colors;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "V2V Communication System for Indian Roads";
pres.author = "Mediboina Rajesh, T. Manjunath, Thilak, Lakshmipathi, Madireddy Chennakesava Reddy";
const C = pres.SchemeColor;
const W = 13.333;

// ---------- layouts ----------
pres.defineSlideMaster({
  title: "TITLE_DARK",
  background: { color: C.text2 },
  objects: [],
});
pres.defineSlideMaster({
  title: "CONTENT",
  background: { color: C.background1 },
  margin: [0.5, 0.6, 0.7, 0.6],
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.35, w: 12.1, h: 0.85, fontSize: 32, bold: true, color: C.text2, fontFace: THEME.headFontFace, valign: "middle", align: "left", margin: 0 }, text: "" } },
    { text: { text: "V2V Communication System for Indian Roads", options: { x: 0.6, y: 7.0, w: 8, h: 0.3, fontSize: 10, color: C.accent6, margin: 0 } } },
  ],
  slideNumber: { x: 12.2, y: 7.0, w: 0.5, h: 0.3, fontSize: 10, color: C.accent6, align: "right" },
});
pres.defineSlideMaster({
  title: "DARK",
  background: { color: C.text2 },
  objects: [
    { placeholder: { options: { name: "title", type: "title", x: 0.6, y: 0.35, w: 12.1, h: 0.85, fontSize: 32, bold: true, color: C.background1, fontFace: THEME.headFontFace, valign: "middle", align: "left", margin: 0 }, text: "" } },
  ],
  slideNumber: { x: 12.2, y: 7.0, w: 0.5, h: 0.3, fontSize: 10, color: C.accent6, align: "right" },
});

// ---------- helpers ----------
const iconCache = {};
async function icon(name, color = "FFFFFF", size = 256) {
  const k = name + color;
  if (iconCache[k]) return iconCache[k];
  const svg = RDS.renderToStaticMarkup(React.createElement(fa[name], { color: "#" + color, size: String(size) }));
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return (iconCache[k] = "image/png;base64," + buf.toString("base64"));
}
async function iconCircle(slide, name, x, y, d, fill, fg = "FFFFFF") {
  slide.addShape(pres.shapes.OVAL, { x, y, w: d, h: d, fill: { color: fill }, line: { type: "none" }, objectName: "icon-bg-" + name });
  const p = d * 0.25;
  slide.addImage({ data: await icon(name, fg), x: x + p, y: y + p, w: d - 2 * p, h: d - 2 * p, altText: name.replace(/^Fa/, "") + " icon" });
}
function card(slide, x, y, w, h, fill = C.background2, opts = {}) {
  slide.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w, h, rectRadius: 0.08, fill: { color: fill }, line: opts.line || { type: "none" }, objectName: opts.name || "card" });
}
function tb(slide, text, x, y, w, h, o = {}) {
  slide.addText(text, Object.assign({ x, y, w, h, isTextBox: true, fontSize: 14, color: C.text1, margin: 0, valign: "top" }, o));
}
// straight arrow (x1,y1)->(x2,y2)
function arrow(slide, x1, y1, x2, y2, color = HEX.accent6, o = {}) {
  slide.addShape(pres.shapes.LINE, {
    x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.max(Math.abs(x2 - x1), 0.001), h: Math.max(Math.abs(y2 - y1), 0.001),
    flipH: x2 < x1, flipV: y2 < y1,
    line: { color, width: o.width || 1.5, endArrowType: o.noHead ? undefined : "triangle", beginArrowType: o.both ? "triangle" : undefined, dashType: o.dash },
  });
}
function box(slide, text, x, y, w, h, fill, o = {}) {
  slide.addShape(o.shape || pres.shapes.ROUNDED_RECTANGLE, Object.assign({ x, y, w, h, fill: { color: fill }, line: o.line || { type: "none" } }, (o.shape ? {} : { rectRadius: 0.06 })));
  slide.addText(text, { x, y, w, h, isTextBox: true, fontSize: o.fontSize || 13, color: o.color || C.background1, bold: o.bold !== false, align: "center", valign: "middle", margin: 0.04 });
}
function label(slide, text, x, y, w, h, o = {}) {
  tb(slide, text, x, y, w, h, Object.assign({ fontSize: 11, color: C.accent6, align: "center", valign: "middle", italic: true }, o));
}
const bullets = (arr, o = {}) => arr.map((t, i) => {
  if (typeof t === "string") return { text: t, options: Object.assign({ bullet: true, breakLine: i < arr.length - 1, paraSpaceAfter: 6 }, o) };
  return { text: t.text, options: Object.assign({ bullet: true, breakLine: i < arr.length - 1, paraSpaceAfter: 6 }, o, t.options) };
});
let sectionName = "";
function newSlide(master, section) {
  if (section && section !== sectionName) { pres.addSection({ title: section }); sectionName = section; }
  return pres.addSlide({ masterName: master, sectionTitle: sectionName });
}

(async () => {
  // ================= 1. TITLE =================
  {
    const s = newSlide("TITLE_DARK", "Introduction");
    // road graphic on the right
    s.addShape(pres.shapes.RECTANGLE, { x: 8.6, y: 0, w: 4.733, h: 7.5, fill: { color: "16263B" }, line: { type: "none" }, objectName: "road" });
    for (let i = 0; i < 6; i++) s.addShape(pres.shapes.RECTANGLE, { x: 10.9, y: 0.3 + i * 1.25, w: 0.12, h: 0.65, fill: { color: C.accent1 }, line: { type: "none" }, objectName: "lane-mark" });
    s.addImage({ data: await icon("FaCarSide", HEX.accent2), x: 9.3, y: 4.3, w: 1.3, h: 1.1, altText: "Vehicle A" });
    s.addImage({ data: await icon("FaCarSide", HEX.accent3), x: 11.4, y: 1.6, w: 1.3, h: 1.1, altText: "Vehicle B" });
    s.addImage({ data: await icon("FaBroadcastTower", HEX.accent1), x: 10.45, y: 2.95, w: 1.0, h: 1.0, altText: "Radio link" });
    tb(s, "FINAL YEAR PROJECT REVIEW", 0.7, 0.8, 7.5, 0.4, { fontSize: 14, bold: true, color: C.accent1, charSpacing: 3 });
    s.addText("Vehicle-to-Vehicle (V2V) Communication System for Indian Roads", { placeholder: undefined, x: 0.7, y: 1.35, w: 7.6, h: 2.0, isTextBox: true, fontFace: THEME.headFontFace, fontSize: 38, bold: true, color: C.background1, margin: 0, valign: "top" });
    tb(s, "with SCADA-based monitoring and visualization", 0.7, 3.4, 7.6, 0.5, { fontSize: 20, color: "CADCF0", italic: true });
    tb(s, "PROJECT MEMBERS", 0.7, 4.35, 7.5, 0.35, { fontSize: 13, bold: true, color: C.accent1, charSpacing: 2 });
    const members = ["Mediboina Rajesh", "T. Manjunath", "Thilak", "Lakshmipathi", "Madireddy Chennakesava Reddy"];
    s.addText(members.map((m, i) => ({ text: m, options: { bullet: { code: "25B8" }, breakLine: i < members.length - 1, paraSpaceAfter: 4 } })),
      { x: 0.7, y: 4.75, w: 7.5, h: 2.1, isTextBox: true, fontSize: 18, color: C.background1, margin: 0, valign: "top" });
  }

  // ================= 2. INTRODUCTION =================
  {
    const s = newSlide("CONTENT", "Introduction");
    s.addText("Introduction", { placeholder: "title" });
    s.addText([
      { text: "Vehicles on Indian roads cannot \"see\" each other. A driver reacts only to what is in direct view: a sudden brake two cars ahead, a stopped vehicle around a curve or in fog, or an accident on an empty highway is noticed late or not at all.", options: { breakLine: true, paraSpaceAfter: 12 } },
      { text: "This project builds a low-cost V2V prototype. Each vehicle carries an On-Board Unit (OBU) that senses its own motion (GPS + IMU), broadcasts it over a 2.4 GHz LoRa radio, computes collision risk from the other vehicle's data, and warns the driver with a buzzer and LEDs.", options: { breakLine: true, paraSpaceAfter: 12 } },
      { text: "One OBU also acts as a gateway to a SCADA station (Node-RED), which shows a live map, telemetry, alarms and history, and can send commands back to the vehicles.", options: {} },
    ], { x: 0.6, y: 1.5, w: 7.3, h: 5.2, isTextBox: true, fontSize: 18, color: C.text1, margin: 0, valign: "top" });
    const stats = [
      ["5 Hz", "status broadcast from every vehicle", C.accent2],
      ["2.4 GHz", "licence-free LoRa link, no network needed", C.accent1],
      ["≈ ₹1,658", "hardware cost per vehicle", C.accent4],
    ];
    stats.forEach(([big, small, col], i) => {
      const y = 1.5 + i * 1.75;
      card(s, 8.5, y, 4.2, 1.5, C.background2, { name: "stat-card" });
      tb(s, big, 8.8, y + 0.15, 3.7, 0.75, { fontSize: 36, bold: true, color: col, fontFace: THEME.headFontFace });
      tb(s, small, 8.8, y + 0.9, 3.7, 0.5, { fontSize: 14, color: C.text1 });
    });
  }

  // ================= 3. PROBLEMS =================
  {
    const s = newSlide("CONTENT", "Introduction");
    s.addText("Problems this project addresses", { placeholder: "title" });
    const items = [
      ["FaCarCrash", "Rear-end collisions", "Late reaction and misjudged gaps between vehicles", C.accent3],
      ["FaExclamationTriangle", "Sudden braking unseen", "Brake lights are visible only to the next car, and poorly in fog or at night", C.accent1],
      ["FaAmbulance", "Accidents reported late", "Help arrives after the \"golden hour\" on lonely roads", C.accent3],
      ["FaEyeSlash", "Blind spots and curves", "Ghat roads, curves and junctions block line of sight", C.accent5],
      ["FaSignal", "Network dead zones", "Cellular-based systems fail where there is no coverage", C.accent6],
      ["FaRoad", "Hazards not shared", "Potholes and road hazards hit every following vehicle", C.accent1],
    ];
    for (let i = 0; i < items.length; i++) {
      const [ic, h, d, col] = items[i];
      const cx = 0.6 + (i % 3) * 4.1, cy = 1.55 + Math.floor(i / 3) * 2.65;
      card(s, cx, cy, 3.8, 2.35, C.background2, { name: "problem-card" });
      await iconCircle(s, ic, cx + 0.3, cy + 0.3, 0.75, col);
      tb(s, h, cx + 0.3, cy + 1.15, 3.3, 0.4, { fontSize: 17, bold: true, color: C.text2 });
      tb(s, d, cx + 0.3, cy + 1.55, 3.3, 0.75, { fontSize: 14, color: C.text1 });
    }
  }

  // ================= 4. FEASIBILITY =================
  {
    const s = newSlide("CONTENT", "Analysis");
    s.addText("Feasibility study", { placeholder: "title" });
    const items = [
      ["FaMicrochip", "Technical", "Built from off-the-shelf modules (STM32, SX1281 LoRa, Neo-6M, MPU-6050) and open tools (STM32duino, RadioLib, Node-RED). Core logic is unit-tested on a PC.", C.accent2],
      ["FaRupeeSign", "Economic", "₹3,317 for both OBUs (≈ ₹1,658 per vehicle). All software is free and open source. Commercial DSRC / C-V2X units cost far more.", C.accent4],
      ["FaUserCheck", "Operational", "Battery powered and standalone. Drivers get simple buzzer + LED warnings; the operator uses a browser dashboard.", C.accent5],
      ["FaCalendarAlt", "Schedule", "About 16 weeks in 10 phases. Software phases run in parallel with hardware assembly.", C.accent1],
      ["FaBalanceScale", "Legal", "2.4 GHz ISM band is delicensed in India. Built as an educational prototype, not a certified safety device.", C.accent6],
    ];
    for (let i = 0; i < items.length; i++) {
      const [ic, h, d, col] = items[i];
      const cx = 0.6 + (i % 3) * 4.1, cy = 1.5 + Math.floor(i / 3) * 2.75;
      card(s, cx, cy, 3.8, 2.5, C.background2, { name: "feas-card" });
      await iconCircle(s, ic, cx + 0.25, cy + 0.25, 0.6, col);
      tb(s, h, cx + 1.0, cy + 0.3, 2.6, 0.5, { fontSize: 18, bold: true, color: C.text2, valign: "middle" });
      tb(s, d, cx + 0.25, cy + 1.0, 3.35, 1.45, { fontSize: 14 });
    }
    // verdict
    const cx = 0.6 + 2 * 4.1, cy = 1.5 + 2.75;
    card(s, cx, cy, 3.8, 2.5, C.accent4, { name: "verdict-card" });
    s.addImage({ data: await icon("FaCheckCircle", "FFFFFF"), x: cx + 0.3, y: cy + 0.35, w: 0.7, h: 0.7, altText: "Feasible" });
    tb(s, "Verdict: Feasible", cx + 1.15, cy + 0.4, 2.5, 0.6, { fontSize: 20, bold: true, color: C.background1, valign: "middle" });
    tb(s, "Low cost, available parts and an open toolchain make the system practical to build within one academic year.", cx + 0.3, cy + 1.2, 3.25, 1.2, { fontSize: 14, color: C.background1 });
  }

  // ================= 5. EXISTING SYSTEM =================
  {
    const s = newSlide("CONTENT", "Analysis");
    s.addText("Existing system and its disadvantages", { placeholder: "title" });
    const hdr = (t, col) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: col }, fontSize: 15 } });
    const rows = [
      [hdr("Existing approach", HEX.dk2), hdr("Disadvantage", HEX.accent3)],
      ["Driver's eyes and brake lights", "Works only in line of sight; a brake light warns only the vehicle directly behind"],
      ["Commercial V2V (DSRC / C-V2X at 5.9 GHz, SAE J2735)", "Very expensive, needs roadside infrastructure; not deployed on Indian roads"],
      ["Cellular / IoT telematics (GPS trackers)", "Needs network coverage; latency of seconds; fails in dead zones"],
      ["Camera / radar ADAS", "Costly, available only in premium cars; cannot see beyond the vehicle ahead"],
      ["Manual accident reporting (phone call)", "Depends on bystanders; location is vague; help often arrives late"],
    ].map((r, i) => i === 0 ? r : r.map((c, j) => ({ text: c, options: { fontSize: 14, color: HEX.dk1, bold: j === 0, fill: { color: i % 2 ? HEX.lt2 : "FFFFFF" } } })));
    s.addTable(rows, { x: 0.6, y: 1.55, w: 12.1, colW: [4.6, 7.5], rowH: 0.72, border: { type: "solid", pt: 0.75, color: "D5DCE5" }, valign: "middle", margin: [0.06, 0.12, 0.06, 0.12] });
    tb(s, "Gap: there is no low-cost, infrastructure-free way for ordinary vehicles in India to share safety information directly.", 0.6, 6.15, 12.1, 0.6, { fontSize: 15, italic: true, color: C.text2, bold: true });
  }

  // ================= 6. PROPOSED SYSTEM =================
  {
    const s = newSlide("CONTENT", "Analysis");
    s.addText("Proposed system", { placeholder: "title" });
    tb(s, "Each vehicle carries an On-Board Unit that talks directly to nearby vehicles over 2.4 GHz LoRa. OBU #2 also feeds a SCADA station over USB (Modbus RTU).", 0.6, 1.4, 12.1, 0.75, { fontSize: 16 });
    const steps = [
      ["FaSatelliteDish", "Sense", "GPS: position, speed, heading\nIMU: acceleration, tilt", C.accent5],
      ["FaBroadcastTower", "Share", "32-byte status packet (BSM) 5×/s with CRC-16", C.accent2],
      ["FaCalculator", "Decide", "Time-to-collision, hard brake, crash, rollover, pothole", C.accent1],
      ["FaBell", "Warn", "Buzzer + red / yellow / green LEDs on the driver's unit", C.accent3],
      ["FaDesktop", "Monitor", "SCADA map, alarms, historian, operator commands", C.accent4],
    ];
    for (let i = 0; i < steps.length; i++) {
      const [ic, h, d, col] = steps[i];
      const x = 0.6 + i * 2.5;
      card(s, x, 2.45, 2.1, 3.0, C.background2, { name: "step-card" });
      await iconCircle(s, ic, x + 0.6, 2.7, 0.9, col);
      tb(s, h, x + 0.1, 3.75, 1.9, 0.45, { fontSize: 19, bold: true, align: "center", color: C.text2 });
      tb(s, d, x + 0.15, 4.25, 1.8, 1.15, { fontSize: 13, align: "center" });
      if (i < steps.length - 1) arrow(s, x + 2.12, 3.15, x + 2.48, 3.15, HEX.accent6, { width: 2 });
    }
    tb(s, [
      { text: "Warning levels: ", options: { bold: true } },
      { text: "CAUTION when TTC ≤ 4 s or headway < 1 s · CRITICAL when TTC ≤ 2 s · hard brake < −0.4 g for 200 ms · crash > 4 g · rollover > 60° for 1 s", options: {} },
    ], 0.6, 5.8, 12.1, 0.8, { fontSize: 14, color: C.text1 });
  }

  // ================= 7. ADV / DISADV =================
  {
    const s = newSlide("CONTENT", "Analysis");
    s.addText("Advantages and disadvantages of the proposed system", { placeholder: "title" });
    const cols = [
      ["FaThumbsUp", "Advantages", C.accent4, [
        "No infrastructure or mobile network needed",
        "Low cost: ≈ ₹1,658 per vehicle from off-the-shelf parts",
        "Licence-free 2.4 GHz band, beyond line of sight",
        "Automatic SOS with GPS location after a crash",
        "CRC-16, sequence numbers and freshness checks",
        "Central monitoring and commands via SCADA",
        "Simulation mode for indoor demos",
      ]],
      ["FaThumbsDown", "Disadvantages / limitations", C.accent3, [
        "GPS accuracy (±2.5–10 m) limits close-range precision",
        "Not interoperable with DSRC / C-V2X units",
        "No encryption or authentication yet (planned)",
        "Prototype tracks only up to 3 neighbours",
        "Range drops with buildings and vehicles in the path",
        "Battery runtime about 6.5 h (design estimate)",
        "Educational prototype – not a certified safety device",
      ]],
    ];
    for (let i = 0; i < 2; i++) {
      const [ic, h, col, list] = cols[i];
      const x = 0.6 + i * 6.2;
      card(s, x, 1.5, 5.9, 5.25, C.background2, { name: "col-card" });
      await iconCircle(s, ic, x + 0.3, 1.75, 0.65, col);
      tb(s, h, x + 1.15, 1.75, 4.5, 0.65, { fontSize: 20, bold: true, color: C.text2, valign: "middle" });
      s.addText(bullets(list, { paraSpaceAfter: 12 }), { x: x + 0.3, y: 2.65, w: 5.35, h: 4.0, isTextBox: true, fontSize: 16, color: C.text1, margin: 0, valign: "top" });
    }
  }

  // ================= 8. SRS FUNCTIONAL =================
  {
    const s = newSlide("CONTENT", "Requirements");
    s.addText("SRS – functional requirements", { placeholder: "title" });
    const H = (t) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: HEX.dk2 } } });
    const data = [
      ["F0", "Exchange status packets (BSM) at 5 Hz with CRC validation", "Must"],
      ["F1", "Forward collision warning from time-to-collision and headway", "Must"],
      ["F2", "Emergency electronic brake light (hard-braking broadcast)", "Must"],
      ["F3", "Crash detection → SOS with GPS location", "Must"],
      ["F4", "Rollover detection (roll / pitch > 60° for 1 s)", "Should"],
      ["F5", "Pothole / hazard detection and sharing", "Should"],
      ["F6", "Gateway + SCADA live map and alarms", "Must"],
      ["F7", "SCADA → vehicle commands (hazard, speed advisory, clear SOS, buzzer, ping)", "Should"],
      ["F8", "Simulation mode for indoor demonstration", "Must"],
      ["F9", "SQLite historian with CSV export", "Should"],
      ["F10", "Battery monitoring with low-battery flag", "Should"],
    ];
    const rows = [[H("ID"), H("Functional requirement"), H("Priority")]].concat(data.map((r, i) => r.map((c, j) => ({
      text: c, options: { fontSize: 14, bold: j !== 1, color: j === 2 ? (c === "Must" ? HEX.accent3 : HEX.accent2) : HEX.dk1, fill: { color: i % 2 ? HEX.lt2 : "FFFFFF" }, align: j === 1 ? "left" : "center" },
    }))));
    s.addTable(rows, { x: 0.6, y: 1.45, w: 12.1, colW: [1.0, 9.4, 1.7], rowH: 0.43, fontSize: 14, border: { type: "solid", pt: 0.75, color: "D5DCE5" }, valign: "middle", margin: [0.03, 0.12, 0.03, 0.12] });
  }

  // ================= 9. SRS NON-FUNCTIONAL =================
  {
    const s = newSlide("CONTENT", "Requirements");
    s.addText("SRS – non-functional requirements", { placeholder: "title" });
    const items = [
      ["FaTachometerAlt", "Performance", "Hard-brake alert at follower < 200 ms · SOS on SCADA < 2 s · command reaches vehicle < 1 s · map refresh ≤ 0.5 s", C.accent2],
      ["FaShieldAlt", "Reliability", "CRC-16, sequence numbers and freshness check on every packet · watchdog reset · link-lost alarm < 2.5 s", C.accent4],
      ["FaUserFriends", "Usability", "Driver needs no screen: buzzer + 3 LEDs · operator dashboard in plain language in any browser", C.accent5],
      ["FaBatteryThreeQuarters", "Portability & power", "Self-contained 18650 battery unit · target runtime ≥ 5 h", C.accent1],
      ["FaTools", "Maintainability", "All constants in one config file · portable logic unit-tested on PC · modular driver files", C.accent6],
      ["FaExclamationCircle", "Safety", "Warnings can be late, missed or false – prototype must not be relied on for real driving decisions", C.accent3],
    ];
    for (let i = 0; i < items.length; i++) {
      const [ic, h, d, col] = items[i];
      const cx = 0.6 + (i % 2) * 6.2, cy = 1.5 + Math.floor(i / 2) * 1.8;
      card(s, cx, cy, 5.9, 1.55, C.background2, { name: "nfr-card" });
      await iconCircle(s, ic, cx + 0.25, cy + 0.4, 0.75, col);
      tb(s, h, cx + 1.25, cy + 0.15, 4.45, 0.4, { fontSize: 17, bold: true, color: C.text2 });
      tb(s, d, cx + 1.25, cy + 0.55, 4.45, 0.95, { fontSize: 13 });
    }
  }

  // ================= 10. MODULES =================
  {
    const s = newSlide("CONTENT", "Design");
    s.addText("Modules and functionalities", { placeholder: "title" });
    const mods = [
      ["FaBroadcastTower", "Radio", "SX1281 LoRa set-up, send / receive packets", C.accent2],
      ["FaMapMarkerAlt", "GPS", "Parse NMEA at 5 Hz: position, speed, heading", C.accent5],
      ["FaCompass", "IMU", "MPU-6050 at 100 Hz, calibration, tilt angles", C.accent5],
      ["FaBox", "Packet", "32-byte frame, CRC-16, validation", C.accent2],
      ["FaUsers", "Neighbours", "Table of up to 3 nearby vehicles, ageing", C.accent2],
      ["FaCalculator", "Safety logic", "FCW / TTC, brake, crash, rollover, pothole", C.accent1],
      ["FaBell", "Alerts & button", "Buzzer / LED patterns, SOS cancel button", C.accent3],
      ["FaBatteryHalf", "Power", "Battery voltage, %, low-battery cut-off", C.accent4],
      ["FaExchangeAlt", "Gateway", "Modbus RTU slave over USB, commands", C.accent6],
      ["FaDesktop", "SCADA", "Node-RED map, alarms, historian, controls", C.accent4],
    ];
    for (let i = 0; i < mods.length; i++) {
      const [ic, h, d, col] = mods[i];
      const cx = 0.6 + (i % 5) * 2.45, cy = 1.5 + Math.floor(i / 5) * 2.65;
      card(s, cx, cy, 2.25, 2.3, C.background2, { name: "module-card" });
      await iconCircle(s, ic, cx + 0.75, cy + 0.2, 0.75, col);
      tb(s, h, cx + 0.1, cy + 1.05, 2.05, 0.4, { fontSize: 16, bold: true, color: C.text2, align: "center" });
      tb(s, d, cx + 0.15, cy + 1.45, 1.95, 0.9, { fontSize: 13, align: "center" });
    }
    tb(s, "Firmware: C++ on STM32 (both OBUs). SCADA: Node-RED + JavaScript on the laptop. Tools and simulator: Python.", 0.6, 6.55, 12.1, 0.35, { fontSize: 12, italic: true, color: C.accent6 });
  }

  // ================= 11. DFD LEVEL 0 =================
  {
    const s = newSlide("CONTENT", "Design");
    s.addText("Data flow diagram – Level 0 (context)", { placeholder: "title" });
    // central process
    s.addShape(pres.shapes.OVAL, { x: 5.17, y: 3.05, w: 3.0, h: 1.9, fill: { color: C.accent2 }, line: { type: "none" }, objectName: "process-0" });
    tb(s, "0.0\nV2V OBU\nSystem", 5.17, 3.05, 3.0, 1.9, { fontSize: 18, bold: true, color: C.background1, align: "center", valign: "middle" });
    const ent = (t, x, y) => box(s, t, x, y, 2.7, 0.9, HEX.dk2, { shape: pres.shapes.RECTANGLE, fontSize: 15 });
    ent("GPS satellites", 0.8, 1.6);
    ent("Driver", 0.8, 5.4);
    ent("Other vehicle (OBU)", 9.85, 1.6);
    ent("SCADA operator", 9.85, 5.4);
    // flows
    arrow(s, 3.5, 2.05, 5.5, 3.25, HEX.accent6, { width: 2 }); label(s, "position, speed, time", 1.9, 2.7, 2.3, 0.3, { align: "right" });
    arrow(s, 5.6, 4.85, 3.5, 5.95, HEX.accent3, { width: 2 }); label(s, "buzzer / LED warnings", 4.4, 5.75, 2.5, 0.3, { align: "left" });
    arrow(s, 3.0, 5.4, 5.2, 4.2, HEX.accent6, { width: 2 }); label(s, "button (cancel SOS)", 1.5, 4.6, 2.3, 0.3, { align: "right" });
    arrow(s, 9.85, 2.0, 7.95, 3.3, HEX.accent2, { width: 2, both: true }); label(s, "BSM / EEBL / CRASH / HAZARD packets", 5.6, 1.95, 3.6, 0.3, { align: "right" });
    arrow(s, 7.9, 4.6, 9.85, 5.6, HEX.accent4, { width: 2 }); label(s, "telemetry, alarms (Modbus)", 9.0, 4.75, 2.8, 0.3, { align: "left" });
    arrow(s, 9.85, 6.05, 7.4, 4.85, HEX.accent1, { width: 2 }); label(s, "commands", 7.8, 6.0, 1.6, 0.3, { align: "left" });
    s.addImage({ data: await icon("FaInfoCircle", HEX.accent6), x: 0.6, y: 6.55, w: 0.25, h: 0.25, altText: "note" });
    tb(s, "The vehicle also senses its own motion through the on-board IMU (inside the system boundary).", 0.95, 6.5, 11, 0.35, { fontSize: 12, italic: true, color: C.accent6, valign: "middle" });
  }

  // ================= 12. DFD LEVEL 1 =================
  {
    const s = newSlide("CONTENT", "Design");
    s.addText("Data flow diagram – Level 1", { placeholder: "title" });
    const P = (n, t, x, y, col = HEX.accent2) => {
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 2.3, h: 1.0, rectRadius: 0.25, fill: { color: col }, line: { type: "none" }, objectName: "process-" + n });
      tb(s, n + "\n" + t, x, y, 2.3, 1.0, { fontSize: 13, bold: true, color: C.background1, align: "center", valign: "middle" });
    };
    const E = (t, x, y, w = 1.9) => box(s, t, x, y, w, 0.75, HEX.dk2, { shape: pres.shapes.RECTANGLE, fontSize: 13 });
    const D = (t, x, y, w = 2.3) => {
      s.addShape(pres.shapes.RECTANGLE, { x, y, w, h: 0.6, fill: { color: HEX.lt2 }, line: { color: HEX.accent6, width: 1 }, objectName: "datastore" });
      tb(s, t, x + 0.1, y, w - 0.2, 0.6, { fontSize: 13, bold: true, color: C.text2, valign: "middle" });
    };
    // row 1
    E("GPS + IMU", 0.6, 1.65);
    P("1.0", "Acquire sensor data", 3.0, 1.53);
    P("2.0", "Build & broadcast packet", 6.0, 1.53);
    E("Other vehicles", 10.8, 1.65);
    // row 2
    P("3.0", "Receive & validate packet", 6.0, 3.33);
    D("D1  Neighbour table", 9.55, 3.53, 2.6);
    P("4.0", "Assess risk & detect events", 3.0, 3.33, HEX.accent1);
    // row 3
    P("5.0", "Alert driver", 0.6, 5.13, HEX.accent3);
    P("6.0", "Gateway (Modbus slave)", 6.0, 5.13, HEX.accent6);
    P("7.0", "SCADA monitor & control", 9.0, 5.13, HEX.accent4);
    D("D2  SQLite historian", 9.0, 6.3);
    E("Driver", 3.2, 5.25);
    // arrows
    arrow(s, 2.5, 2.03, 3.0, 2.03);
    arrow(s, 5.3, 2.03, 6.0, 2.03); label(s, "own\nstate", 5.3, 1.55, 0.7, 0.45);
    arrow(s, 8.3, 2.03, 10.8, 2.03, HEX.accent2, { width: 2 }); label(s, "BSM / events (radio)", 8.5, 1.65, 2.1, 0.3);
    arrow(s, 11.75, 2.4, 11.75, 3.0, HEX.accent2, { noHead: true, width: 2 }); arrow(s, 11.75, 3.0, 8.3, 3.55, HEX.accent2, { width: 2 });
    arrow(s, 8.3, 3.95, 9.55, 3.85); label(s, "valid", 8.45, 4.0, 0.9, 0.3);
    arrow(s, 6.0, 3.83, 5.3, 3.83); label(s, "neighbour\ndata", 5.3, 3.9, 0.7, 0.45);
    arrow(s, 4.15, 2.53, 4.15, 3.33); label(s, "own state", 3.15, 2.75, 0.95, 0.3, { align: "right" });
    arrow(s, 3.0, 4.1, 1.75, 5.13, HEX.accent3); label(s, "warning level", 0.6, 4.3, 1.6, 0.3, { align: "right" });
    arrow(s, 2.9, 5.63, 3.2, 5.63, HEX.accent3);
    arrow(s, 5.0, 3.33, 6.3, 2.53, HEX.accent1); label(s, "event flags", 5.85, 2.95, 1.1, 0.3, { align: "left" });
    arrow(s, 7.15, 4.33, 7.15, 5.13, HEX.accent6); label(s, "vehicle slots", 7.25, 4.55, 1.3, 0.3, { align: "left" });
    arrow(s, 8.3, 5.5, 9.0, 5.5, HEX.accent4, { both: true }); label(s, "Modbus", 8.25, 5.12, 0.8, 0.3);
    arrow(s, 10.15, 6.13, 10.15, 6.3, HEX.accent4);
    E("Operator", 11.65, 5.25, 1.1);
    arrow(s, 11.3, 5.63, 11.65, 5.63, HEX.accent4, { both: true });
  }

  // ================= 13. ARCHITECTURE (SCADA layers) =================
  {
    const s = newSlide("CONTENT", "Design");
    s.addText("Architectural diagram – SCADA layers", { placeholder: "title" });
    const layers = [
      ["Level 3 · Supervisory / HMI", "Node-RED dashboard · alarm logic · SQLite historian · operator commands", HEX.accent4, "FaDesktop"],
      ["Level 2 · Communication", "Modbus RTU over USB (slave ID 1, 115200 8N1) · Node-RED Modbus master polls every 250 ms", HEX.accent6, "FaExchangeAlt"],
      ["Level 1 · Control (RTU)", "Two STM32 OBUs + 2.4 GHz LoRa V2V radio network (OBU #2 is the gateway)", HEX.accent2, "FaMicrochip"],
      ["Level 0 · Field devices", "Neo-6M GPS · MPU-6050 IMU · buzzer · LEDs · push button · battery sensing", HEX.accent5, "FaSatelliteDish"],
    ];
    for (let i = 0; i < layers.length; i++) {
      const [h, d, col, ic] = layers[i];
      const y = 1.5 + i * 1.32, inset = i * 0.35;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6 + inset, y, w: 12.1 - 2 * inset, h: 1.12, rectRadius: 0.08, fill: { color: col }, line: { type: "none" }, objectName: "layer" });
      s.addImage({ data: await icon(ic, "FFFFFF"), x: 0.95 + inset, y: y + 0.28, w: 0.56, h: 0.56, altText: h });
      tb(s, h, 1.8 + inset, y + 0.12, 9.5 - 2 * inset, 0.42, { fontSize: 18, bold: true, color: C.background1 });
      tb(s, d, 1.8 + inset, y + 0.55, 10.5 - 2 * inset, 0.45, { fontSize: 14, color: C.background1 });
    }
  }

  // ================= 13b. PEAS =================
  {
    const s = newSlide("CONTENT", "Design");
    s.addText("PEAS diagram – OBU safety agent", { placeholder: "title" });
    // centre agent
    s.addShape(pres.shapes.OVAL, { x: 5.17, y: 3.25, w: 3.0, h: 1.75, fill: { color: C.text2 }, line: { type: "none" }, objectName: "agent" });
    tb(s, "OBU safety agent\n(STM32 firmware)", 5.17, 3.25, 3.0, 1.75, { fontSize: 15, bold: true, color: C.background1, align: "center", valign: "middle" });
    const q = [
      ["P", "Performance measure", HEX.accent4, "FaTachometerAlt", 0.6, 1.45, [
        "Warn before collision: Caution at TTC ≤ 4 s, Critical at TTC ≤ 2 s",
        "Hard-brake alert at follower < 200 ms",
        "SOS on SCADA < 2 s with location",
        "Few false alarms; packet delivery ≥ 95 % at 50 m"]],
      ["E", "Environment", HEX.accent5, "FaRoad", 8.5, 1.45, [
        "Indian roads: traffic, curves, junctions, potholes",
        "Other vehicles carrying OBUs",
        "Fog / night, poor line of sight",
        "2.4 GHz radio channel, GPS sky view"]],
      ["A", "Actuators", HEX.accent3, "FaBell", 0.6, 4.55, [
        "Buzzer and red / yellow / green LEDs",
        "LoRa transmitter: BSM, EEBL, CRASH, HAZARD",
        "Modbus data to SCADA (gateway OBU)"]],
      ["S", "Sensors", HEX.accent2, "FaSatelliteDish", 8.5, 4.55, [
        "Neo-6M GPS: position, speed, heading",
        "MPU-6050 IMU: acceleration, rotation",
        "LoRa receiver: other vehicles' packets",
        "Push button, battery voltage, SCADA commands"]],
    ];
    for (const [L, h, col, ic, x, y, list] of q) {
      card(s, x, y, 4.23, 2.25, C.background2, { name: "peas-card" });
      s.addShape(pres.shapes.OVAL, { x: x + 0.2, y: y + 0.2, w: 0.6, h: 0.6, fill: { color: col }, line: { type: "none" }, objectName: "peas-letter" });
      tb(s, L, x + 0.2, y + 0.2, 0.6, 0.6, { fontSize: 22, bold: true, color: C.background1, align: "center", valign: "middle", fontFace: THEME.headFontFace });
      tb(s, h, x + 0.95, y + 0.2, 3.1, 0.6, { fontSize: 17, bold: true, color: C.text2, valign: "middle" });
      s.addText(bullets(list, { paraSpaceAfter: 3 }), { x: x + 0.2, y: y + 0.9, w: 3.9, h: 1.3, isTextBox: true, fontSize: 12, color: C.text1, margin: 0, valign: "top" });
    }
    arrow(s, 4.83, 2.6, 5.5, 3.35, HEX.accent6, { width: 1.5, noHead: true });
    arrow(s, 8.5, 2.6, 7.85, 3.35, HEX.accent6, { width: 1.5, noHead: true });
    arrow(s, 5.5, 4.9, 4.83, 5.6, HEX.accent3, { width: 2 });
    arrow(s, 8.5, 5.6, 7.85, 4.9, HEX.accent2, { width: 2 });
    tb(s, "Agent type: model-based reflex agent – rule-based (thresholds), keeps a neighbour table as internal state; no machine-learning model.", 0.6, 6.85 - 0.0, 12.1, 0.3, { fontSize: 11, italic: true, color: C.accent6 });
  }

  // ================= 14. BLOCK DIAGRAM =================
  {
    const s = newSlide("CONTENT", "Hardware design");
    s.addText("Block diagram", { placeholder: "title" });
    const obu = (x, title, gw) => {
      const sx = gw ? x + 3.95 : x + 0.2;   // sensors side
      const rx = gw ? x + 0.2 : x + 3.95;   // radio side
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.4, w: 5.4, h: 4.6, rectRadius: 0.08, fill: { color: HEX.lt2 }, line: { color: HEX.accent6, width: 1, dashType: "dash" }, objectName: "obu-frame" });
      tb(s, title, x + 0.2, 1.5, 5.0, 0.35, { fontSize: 14, bold: true, color: C.text2, align: gw ? "right" : "left" });
      box(s, "STM32F103C8T6\n(Blue Pill)" + (gw ? "\n+ Modbus gateway" : ""), x + 1.75, 2.45, 1.9, 1.45, HEX.dk2, { fontSize: 13 });
      box(s, "Neo-6M GPS", sx, 2.0, 1.25, 0.7, HEX.accent5, { fontSize: 12 });
      box(s, "MPU-6050 IMU", sx, 3.1, 1.25, 0.7, HEX.accent5, { fontSize: 12 });
      box(s, "E28 SX1281\nLoRa radio", rx, 2.45, 1.25, 1.0, HEX.accent2, { fontSize: 12 });
      box(s, "Buzzer · LEDs · button", x + 0.2, 4.3, 2.9, 0.6, HEX.accent3, { fontSize: 12 });
      box(s, "18650 → TP4056 → MT3608 7 V\n→ AMS1117 5 V (power)", x + 0.2, 5.1, 2.9, 0.7, HEX.accent1, { fontSize: 12, color: HEX.dk1 });
      if (!gw) {
        arrow(s, x + 1.45, 2.35, x + 1.75, 2.75); label(s, "UART", x + 1.55, 2.05, 0.7, 0.3, { align: "left" });
        arrow(s, x + 1.45, 3.45, x + 1.75, 3.6); label(s, "I²C", x + 1.35, 3.85, 0.5, 0.3);
        arrow(s, x + 3.65, 2.95, x + 3.95, 2.95, HEX.accent6, { both: true }); label(s, "SPI", x + 3.55, 3.5, 0.5, 0.3);
      } else {
        arrow(s, x + 3.95, 2.35, x + 3.65, 2.75); label(s, "UART", x + 3.15, 2.05, 0.7, 0.3, { align: "right" });
        arrow(s, x + 3.95, 3.45, x + 3.65, 3.6); label(s, "I²C", x + 3.55, 3.85, 0.5, 0.3);
        arrow(s, x + 1.45, 2.95, x + 1.75, 2.95, HEX.accent6, { both: true }); label(s, "SPI", x + 1.35, 3.5, 0.5, 0.3);
        arrow(s, x + 3.4, 3.9, x + 3.4, 6.3, HEX.accent4, { width: 2, both: true });
        tb(s, "USB · Modbus RTU", x + 3.5, 5.2, 1.8, 0.3, { fontSize: 11, italic: true, bold: true, color: C.accent4 });
      }
      arrow(s, x + 2.2, 3.9, x + 2.2, 4.3);
    };
    obu(0.6, "VEHICLE A – OBU #1", false);
    obu(7.3, "VEHICLE B – OBU #2 + GATEWAY", true);
    // radio link
    s.addImage({ data: await icon("FaWifi", HEX.accent2), x: 6.27, y: 2.2, w: 0.8, h: 0.62, altText: "radio link" });
    arrow(s, 5.8, 2.95, 7.5, 2.95, HEX.accent2, { both: true, width: 2.5, dash: "dash" });
    label(s, "2.4 GHz LoRa\nBSM 5 Hz + events", 5.85, 3.05, 1.6, 0.55, { color: C.accent2, bold: true });
    // SCADA laptop
    box(s, "SCADA laptop – Node-RED: map · telemetry · alarms · SQLite · commands", 7.3, 6.3, 5.4, 0.55, HEX.accent4, { fontSize: 12 });
  }

  // ================= 15. CIRCUIT DIAGRAM =================
  {
    const s = newSlide("CONTENT", "Hardware design");
    s.addText("Circuit diagram – OBU wiring (both units identical)", { placeholder: "title" });
    // MCU
    s.addShape(pres.shapes.RECTANGLE, { x: 5.0, y: 1.45, w: 3.3, h: 4.3, fill: { color: HEX.dk2 }, line: { type: "none" }, objectName: "mcu" });
    tb(s, "STM32F103C8T6\nBlue Pill", 5.0, 1.5, 3.3, 0.7, { fontSize: 15, bold: true, color: C.background1, align: "center" });
    const pinsL = ["PA5 SCK", "PA6 MISO", "PA7 MOSI", "PA4 NSS", "PB0 BUSY", "PB1 DIO1", "PA1 NRESET", "PB12 TXEN", "PB13 RXEN"];
    pinsL.forEach((p, i) => tb(s, p, 5.1, 2.25 + i * 0.37, 1.5, 0.33, { fontSize: 11, color: "CADCF0", valign: "middle" }));
    const pinsR = ["PA2 TX2", "PA3 RX2", "PB6 SCL", "PB7 SDA", "PB8 buzzer", "PB14 red", "PB15 yellow", "PA8 green", "PB9 button", "PA0 ADC"];
    pinsR.forEach((p, i) => tb(s, p, 6.65, 2.25 + i * 0.335, 1.55, 0.31, { fontSize: 11, color: "CADCF0", valign: "middle", align: "right" }));
    // radio (left)
    s.addShape(pres.shapes.RECTANGLE, { x: 0.6, y: 2.2, w: 2.6, h: 3.4, fill: { color: HEX.accent2 }, line: { type: "none" }, objectName: "radio" });
    tb(s, "E28-2G4M20SX\n(SX1281, 3.3 V)", 0.6, 2.25, 2.6, 0.6, { fontSize: 13, bold: true, color: C.background1, align: "center" });
    tb(s, "SCK · MISO · MOSI · NSS\nBUSY · DIO1 · NRESET\nTXEN · RXEN\nVCC 3.3 V + 470 µF + 100 nF\nAntenna fitted before power", 0.75, 2.95, 2.35, 2.5, { fontSize: 12, color: C.background1 });
    for (let i = 0; i < 9; i++) arrow(s, 3.2, 2.42 + i * 0.37, 5.0, 2.42 + i * 0.37, HEX.accent2, { noHead: true, width: 1 });
    // right modules
    const mod = (t, y, h, col, pinIdx, fg = C.background1) => {
      s.addShape(pres.shapes.RECTANGLE, { x: 10.1, y, w: 2.6, h, fill: { color: col }, line: { type: "none" }, objectName: "module" });
      tb(s, t, 10.2, y, 2.4, h, { fontSize: 12, bold: true, color: fg, valign: "middle" });
      pinIdx.forEach((pi) => { const py = 2.405 + pi * 0.335; arrow(s, 8.3, py, 10.1, Math.min(Math.max(py, y + 0.08), y + h - 0.08), HEX.accent6, { noHead: true, width: 1 }); });
    };
    mod("Neo-6M GPS (5 V)\nTX→PA3, RX←PA2", 1.45, 0.75, HEX.accent5, [0, 1]);
    mod("MPU-6050 (3.3 V)\nSCL PB6, SDA PB7, AD0→GND", 2.35, 0.75, HEX.accent5, [2, 3]);
    mod("Buzzer 5 V via BC547\n(base ← PB8 through 1 kΩ)", 3.25, 0.75, HEX.accent3, [4]);
    mod("LEDs via 330 Ω\nred · yellow · green", 4.15, 0.75, HEX.accent3, [5, 6, 7]);
    mod("Push button to GND\n(internal pull-up)", 5.05, 0.6, HEX.accent6, [8]);
    mod("Battery divider\n100 kΩ / 100 kΩ", 5.8, 0.6, HEX.accent1, [9], C.text1);
    // power chain
    const chain = ["18650 Li-ion\n3.0–4.2 V", "TP4056\ncharger", "MT3608\nboost 7.0 V", "AMS1117\n5.0 V", "Blue Pill 5V pin\n→ 3.3 V reg."];
    chain.forEach((t, i) => {
      const x = 0.6 + i * 1.95;
      box(s, t, x, 6.0, 1.65, 0.75, i === 4 ? HEX.dk2 : HEX.accent1, { fontSize: 11, color: i === 4 ? HEX.lt1 : HEX.dk1 });
      if (i < 4) arrow(s, x + 1.65, 6.375, x + 1.95, 6.375, HEX.dk1);
    });
    tb(s, "All grounds common · GPS antenna ≥ 10 cm from radio antenna", 0.6, 6.82, 9.3, 0.25, { fontSize: 10, italic: true, color: C.accent6 });
  }

  // ================= 16. DATABASE DESIGN =================
  {
    const s = newSlide("CONTENT", "Software design");
    s.addText("Database design – SQLite historian", { placeholder: "title" });
    const H = (t) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: HEX.dk2 } } });
    const mk = (title, cols, x, w, col) => {
      box(s, title, x, 1.4, w, 0.45, col, { fontSize: 15 });
      const rows = [[H("Field"), H("Type"), H("Description")]].concat(cols.map((r, i) => r.map((c, j) => ({ text: c, options: { bold: j === 0, color: HEX.dk1, fill: { color: i % 2 ? HEX.lt2 : "FFFFFF" } } }))));
      s.addTable(rows, { x, y: 1.9, w, colW: [w * 0.27, w * 0.2, w * 0.53], rowH: 0.285, fontSize: 11, border: { type: "solid", pt: 0.5, color: "D5DCE5" }, valign: "middle", margin: [0.01, 0.08, 0.01, 0.08] });
    };
    mk("telemetry  (1 row / vehicle / second)", [
      ["ts", "INTEGER", "time stamp (ms)"], ["vehicle_id", "INTEGER", "vehicle number"], ["lat, lon", "REAL", "GPS position"],
      ["speed_kmh", "REAL", "speed"], ["heading", "REAL", "direction (°)"], ["accel", "REAL", "long. accel (m/s²)"],
      ["roll, pitch", "INTEGER", "tilt angles (°)"], ["flags", "INTEGER", "event bits"], ["battery", "INTEGER", "battery %"],
      ["rssi", "INTEGER", "signal (dBm)"], ["pdr", "REAL", "packet delivery %"], ["distance", "REAL", "gap to gateway (m)"],
      ["ttc", "REAL", "time to collision (s)"], ["warn", "INTEGER", "0 safe / 1 caution / 2 critical"],
    ], 0.6, 5.9, HEX.accent2);
    mk("alarms", [
      ["id", "INTEGER PK", "auto increment"], ["ts", "INTEGER", "raised at"], ["vehicle_id", "INTEGER", "vehicle number"],
      ["type", "TEXT", "crash, rollover, collision…"], ["severity", "TEXT", "CRITICAL / HIGH / MEDIUM / LOW"],
      ["lat, lon", "REAL", "where it happened"], ["acked", "INTEGER", "0 / 1 acknowledged"],
      ["ack_ts", "INTEGER", "acknowledged at"], ["cleared_ts", "INTEGER", "cleared at"],
    ], 6.8, 5.9, HEX.accent3);
    tb(s, "Rows are written by Node-RED; CSV export is available from the dashboard.", 6.8, 5.0, 5.9, 0.5, { fontSize: 12, italic: true, color: C.accent6 });
  }

  // ================= 17. ER DIAGRAM =================
  {
    const s = newSlide("CONTENT", "Software design");
    s.addText("ER diagram", { placeholder: "title" });
    const ent = (t, attrs, x, y, w, h, col) => {
      s.addShape(pres.shapes.RECTANGLE, { x, y, w, h, fill: { color: "FFFFFF" }, line: { color: col, width: 2 }, objectName: "entity" });
      s.addShape(pres.shapes.RECTANGLE, { x, y, w, h: 0.45, fill: { color: col }, line: { color: col, width: 2 }, objectName: "entity-head" });
      tb(s, t, x, y, w, 0.45, { fontSize: 15, bold: true, color: C.background1, align: "center", valign: "middle" });
      s.addText(attrs.map((a, i) => ({ text: a, options: { breakLine: i < attrs.length - 1, bold: a.includes("PK"), color: a.includes("FK") ? HEX.accent5 : HEX.dk1 } })),
        { x: x + 0.12, y: y + 0.5, w: w - 0.24, h: h - 0.55, isTextBox: true, fontSize: 12, margin: 0, valign: "top" });
    };
    const rel = (t, x, y, h = 0.9) => {
      s.addShape(pres.shapes.DIAMOND, { x, y, w: 1.6, h, fill: { color: HEX.lt2 }, line: { color: HEX.accent6, width: 1.5 }, objectName: "relationship" });
      tb(s, t, x, y, 1.6, h, { fontSize: 12, bold: true, color: C.text2, align: "center", valign: "middle" });
    };
    ent("VEHICLE", ["vehicle_id (PK)", "slot, is_gateway", "fw_version"], 5.15, 1.5, 3.0, 1.6, HEX.dk2);
    ent("TELEMETRY", ["ts", "vehicle_id (FK)", "lat, lon, speed_kmh", "heading, accel, roll, pitch", "flags, battery, rssi, pdr", "distance, ttc, warn"], 0.6, 4.1, 3.4, 2.15, HEX.accent2);
    ent("ALARM", ["id (PK)", "vehicle_id (FK)", "ts, type, severity", "lat, lon", "acked, ack_ts, cleared_ts"], 5.15, 4.1, 3.0, 1.95, HEX.accent3);
    ent("OPERATOR", ["sends commands", "acknowledges alarms", "(dashboard user)"], 9.3, 4.1, 3.4, 1.7, HEX.accent4);
    rel("records", 1.5, 2.0);
    rel("raises", 5.85, 3.17, 0.8);
    rel("acknowl-\nedges", 9.4, 2.0);
    // connectors
    arrow(s, 3.1, 2.45, 5.15, 2.45, HEX.accent6, { noHead: true }); label(s, "1", 4.6, 2.1, 0.4, 0.3, { bold: true, italic: false, color: C.text2 });
    arrow(s, 2.3, 2.9, 2.3, 4.1, HEX.accent6, { noHead: true }); label(s, "N", 2.35, 3.6, 0.4, 0.3, { bold: true, italic: false, color: C.text2 });
    // raises diamond sits between VEHICLE (bottom 3.35) and ALARM (top 4.1); short links
    label(s, "1", 7.0, 3.12, 0.3, 0.25, { bold: true, italic: false, color: C.text2 });
    label(s, "N", 7.0, 3.82, 0.3, 0.25, { bold: true, italic: false, color: C.text2 });
    arrow(s, 8.15, 4.9, 10.2, 2.9 - 0.0 + 0.0, HEX.accent6, { noHead: true }); label(s, "N", 8.2, 4.95, 0.4, 0.3, { bold: true, italic: false, color: C.text2 });
    arrow(s, 10.2, 2.9, 10.2, 4.1, HEX.accent6, { noHead: true }); label(s, "1", 10.3, 3.5, 0.4, 0.3, { bold: true, italic: false, color: C.text2 });
    tb(s, "VEHICLE and OPERATOR are logical entities (vehicle data arrives through Modbus slots); TELEMETRY and ALARM are stored SQLite tables.", 0.6, 6.78, 12.1, 0.25, { fontSize: 10, italic: true, color: C.accent6 });
  }

  // ================= 18. SW/HW REQUIREMENTS =================
  {
    const s = newSlide("CONTENT", "Requirements");
    s.addText("Software and hardware requirements", { placeholder: "title" });
    const cols = [
      ["FaMicrochip", "Hardware", C.accent2, [
        "2 × STM32F103C8T6 Blue Pill (72 MHz Cortex-M3; 128 KB flash board needed)",
        "2 × Ebyte E28-2G4M20SX SX1281 2.4 GHz LoRa + antennas",
        "2 × u-blox Neo-6M GPS · 2 × MPU-6050 IMU",
        "Power: 18650 cell, TP4056, MT3608 boost, AMS1117-5.0",
        "Buzzer, BC547, LEDs, push button, resistors, capacitors, perfboard",
        "ST-Link V2 programmer · USB cable · laptop with USB port",
      ]],
      ["FaCode", "Software", C.accent5, [
        "Arduino CLI 1.6 + STM32duino core 3.1.0 (C++)",
        "Libraries: RadioLib 8.0, TinyGPSPlus, ModbusRTUSlave",
        "STM32CubeProgrammer (SWD upload)",
        "Node-RED 5 + FlowFuse Dashboard, Web Worldmap, modbus-serial",
        "SQLite (node-red-node-sqlite) for the historian",
        "Python 3.12: pyserial, pymodbus, matplotlib · g++ (C++17) for unit tests",
        "OS: Windows 11 (Linux also works) · any modern browser",
      ]],
    ];
    for (let i = 0; i < 2; i++) {
      const [ic, h, col, list] = cols[i];
      const x = 0.6 + i * 6.2;
      card(s, x, 1.5, 5.9, 5.25, C.background2, { name: "col-card" });
      await iconCircle(s, ic, x + 0.3, 1.75, 0.65, col);
      tb(s, h, x + 1.15, 1.75, 4.5, 0.65, { fontSize: 20, bold: true, color: C.text2, valign: "middle" });
      s.addText(bullets(list, { paraSpaceAfter: 12 }), { x: x + 0.3, y: 2.65, w: 5.35, h: 4.0, isTextBox: true, fontSize: 16, color: C.text1, margin: 0, valign: "top" });
    }
  }

  // ================= 19. BOM =================
  {
    const s = newSlide("CONTENT", "Requirements");
    s.addText("Bill of materials", { placeholder: "title" });
    const H = (t, a = "left") => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: HEX.dk2 }, align: a } });
    const data = [
      ["Ebyte E28-2G4M20SX SX1281 LoRa module", "2", "648.31", "1,296.61"],
      ["Shipping & tax (radio order)", "–", "–", "308.39"],
      ["STM32F103C8T6 development board", "2", "174", "348"],
      ["Ublox Neo-6M GPS with EEPROM", "2", "339", "678"],
      ["MPU-6050 accelerometer + gyroscope", "2", "154", "308"],
      ["3.7 V 2000 mAh 18650 Li-ion battery", "2", "69", "138"],
      ["MT3608 DC-DC boost module", "2", "47", "94"],
      ["18650 battery holder", "2", "29", "58"],
      ["TP4056 Type-C charger module", "2", "23", "46"],
      ["AMS1117 5 V regulator module", "2", "21", "42"],
    ];
    const rows = [[H("Item"), H("Qty", "center"), H("Unit ₹", "right"), H("Amount ₹", "right")]]
      .concat(data.map((r, i) => r.map((c, j) => ({ text: c, options: { color: HEX.dk1, fill: { color: i % 2 ? HEX.lt2 : "FFFFFF" }, align: j === 0 ? "left" : j === 1 ? "center" : "right" } }))))
      .concat([[{ text: "Total (ordered, 2 OBUs)", options: { bold: true, colspan: 3, fill: { color: HEX.accent1 }, color: HEX.dk1 } }, { text: "3,317.00", options: { bold: true, align: "right", fill: { color: HEX.accent1 }, color: HEX.dk1 } }]]);
    s.addTable(rows, { x: 0.6, y: 1.45, w: 8.2, colW: [4.8, 0.8, 1.2, 1.4], rowH: 0.42, fontSize: 13, border: { type: "solid", pt: 0.5, color: "D5DCE5" }, valign: "middle", margin: [0.02, 0.1, 0.02, 0.1] });
    card(s, 9.2, 1.45, 3.5, 2.2, C.background2, { name: "stat-card" });
    tb(s, "≈ ₹1,658", 9.45, 1.65, 3.0, 0.8, { fontSize: 36, bold: true, color: C.accent4, fontFace: THEME.headFontFace });
    tb(s, "hardware cost per vehicle (ordered parts)", 9.45, 2.5, 3.0, 0.9, { fontSize: 14 });
    card(s, 9.2, 3.95, 3.5, 2.6, C.background2, { name: "extras-card" });
    tb(s, "Extra essentials (approx.)", 9.45, 4.1, 3.0, 0.4, { fontSize: 15, bold: true, color: C.text2 });
    tb(s, "ST-Link V2, 2 antennas, buzzers, LEDs, BC547, buttons, resistors, capacitors, perfboard: ≈ ₹800–1,100", 9.45, 4.55, 3.0, 1.9, { fontSize: 14 });
  }

  // ================= 20. FORM DESIGN – DASHBOARD =================
  {
    const s = newSlide("CONTENT", "Software design");
    s.addText("Form design (sample) – operator dashboard", { placeholder: "title" });
    s.addImage({ path: path.join(__dirname, "dashboard_mockup.png"), x: 0.6, y: 1.45, w: 8.9, h: 8.9 * 941 / 1672, altText: "Mock-up of the V2V operator dashboard overview screen" });
    tb(s, "Design mock-up – values shown are illustrative, not measured.", 0.6, 1.45 + 8.9 * 941 / 1672 + 0.1, 8.9, 0.3, { fontSize: 11, italic: true, color: C.accent6 });
    tb(s, "Dashboard pages", 9.9, 1.45, 2.8, 0.4, { fontSize: 17, bold: true, color: C.text2 });
    s.addText(bullets([
      "Overview – vehicles, link, active alerts",
      "Live map – positions and headings",
      "Vehicles – speed, GPS, battery, sensors",
      "Alarms & events – acknowledge",
      "Communication – PDR, RSSI, latency",
      "History & reports – CSV export",
      "System controls – commands",
      "Settings",
    ], { paraSpaceAfter: 5 }), { x: 9.9, y: 1.9, w: 2.85, h: 4.9, isTextBox: true, fontSize: 14, color: C.text1, margin: 0, valign: "top" });
  }

  // ================= 21. FORM DESIGN – COMMAND FORM =================
  {
    const s = newSlide("CONTENT", "Software design");
    s.addText("Form design (sample) – send command to vehicle", { placeholder: "title" });
    // form panel
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6, y: 1.45, w: 6.4, h: 5.3, rectRadius: 0.1, fill: { color: "16263B" }, line: { type: "none" }, shadow: { type: "outer", color: "000000", opacity: 0.25, blur: 8, offset: 3, angle: 90 }, objectName: "form-panel" });
    s.addImage({ data: await icon("FaCog", HEX.accent1), x: 0.95, y: 1.75, w: 0.4, h: 0.4, altText: "controls" });
    tb(s, "System Controls – Send Command", 1.5, 1.72, 5.2, 0.45, { fontSize: 17, bold: true, color: C.background1, valign: "middle" });
    const field = (lab, val, y, dd) => {
      tb(s, lab, 0.95, y, 5.7, 0.3, { fontSize: 12, color: "AFC3DA" });
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.95, y: y + 0.33, w: 5.7, h: 0.55, rectRadius: 0.05, fill: { color: "0E1A2B" }, line: { color: "3C5675", width: 1 }, objectName: "input" });
      tb(s, val, 1.15, y + 0.33, 4.8, 0.55, { fontSize: 14, color: C.background1, valign: "middle" });
      if (dd) tb(s, "▾", 6.2, y + 0.33, 0.35, 0.55, { fontSize: 14, color: "AFC3DA", valign: "middle", align: "center" });
    };
    field("Command", "Speed advisory", 2.4, true);
    field("Speed limit (km/h) – only for speed advisory", "40", 3.4, false);
    field("Target vehicle", "All vehicles", 4.4, true);
    box(s, "Send command", 0.95, 5.65, 2.7, 0.65, HEX.accent1, { fontSize: 15, color: HEX.dk1 });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 3.95, y: 5.65, w: 2.7, h: 0.65, rectRadius: 0.06, fill: { color: "16263B" }, line: { color: "AFC3DA", width: 1 }, objectName: "cancel-btn" });
    tb(s, "Reset", 3.95, 5.65, 2.7, 0.65, { fontSize: 15, bold: true, color: C.background1, align: "center", valign: "middle" });
    // explanation
    tb(s, "Form fields → Modbus registers", 7.5, 1.45, 5.2, 0.45, { fontSize: 18, bold: true, color: C.text2 });
    const H = (t) => ({ text: t, options: { bold: true, color: "FFFFFF", fill: { color: HEX.dk2 } } });
    const rows = [[H("Field"), H("Register"), H("Values")],
      ["Command", "100 CMD_CODE", "1 Hazard alert · 2 Speed advisory · 3 Clear SOS · 4 Buzzer test · 5 Ping"],
      ["Speed limit", "101 CMD_PARAM", "km/h (code 2 only, else 0)"],
      ["Target", "102 CMD_TARGET", "0 = all, 1 or 2 = vehicle ID"],
      ["Send button", "103 CMD_TRIGGER", "writes 1; gateway resets to 0"],
    ].map((r, i) => i === 0 ? r : r.map((c, j) => ({ text: c, options: { bold: j === 0, color: HEX.dk1, fill: { color: i % 2 ? HEX.lt2 : "FFFFFF" } } })));
    s.addTable(rows, { x: 7.5, y: 2.0, w: 5.2, colW: [1.25, 1.6, 2.35], fontSize: 12, border: { type: "solid", pt: 0.5, color: "D5DCE5" }, valign: "middle", margin: [0.04, 0.08, 0.04, 0.08] });
    tb(s, "Validation: speed limit must be a whole number from 5 to 200 km/h (speed advisory only); Send is disabled while the gateway is offline. The vehicle replies with an ACK and the ACK counter on the dashboard rises.", 7.5, 4.3, 5.2, 1.2, { fontSize: 14, color: C.text1 });
  }

  // ================= 22. GANTT =================
  {
    const s = newSlide("CONTENT", "Plan");
    s.addText("Gantt chart – project schedule", { placeholder: "title" });
    const phases = [
      ["0 Setup & toolchain", 1, 1, "sw", "Done"],
      ["1 Hardware assembly", 1, 3, "hw", "Pending"],
      ["2 Bring-up test sketches", 3, 4, "hw", "Code ready"],
      ["3 Core logic + unit tests", 2, 3, "sw", "Done"],
      ["4 Hardware drivers", 4, 5, "hw", "Code ready"],
      ["5 OBU firmware + sim mode", 6, 7, "hw", "Code ready"],
      ["6 Modbus gateway + simulator", 7, 8, "sw", "Done"],
      ["7 SCADA dashboard", 8, 9, "sw", "Done"],
      ["8 Field testing & analysis", 10, 13, "hw", "Pending"],
      ["9 Documentation & demo", 14, 16, "sw", "In progress"],
    ];
    const x0 = 4.0, wk = 0.48, y0 = 1.95, rh = 0.4, nW = 16;
    // header
    tb(s, "Phase", 0.6, 1.5, 3.3, 0.4, { fontSize: 13, bold: true, color: C.text2, valign: "middle" });
    for (let w = 1; w <= nW; w++) tb(s, "W" + w, x0 + (w - 1) * wk, 1.5, wk, 0.4, { fontSize: 10, bold: true, color: C.accent6, align: "center", valign: "middle" });
    tb(s, "Status", x0 + nW * wk + 0.15, 1.5, 1.2, 0.4, { fontSize: 13, bold: true, color: C.text2, valign: "middle" });
    phases.forEach(([n, a, b, kind, st], i) => {
      const y = y0 + i * rh;
      if (i % 2 === 0) s.addShape(pres.shapes.RECTANGLE, { x: 0.6, y, w: 12.1, h: rh, fill: { color: C.background2 }, line: { type: "none" }, objectName: "row-band" });
      tb(s, n, 0.7, y, 3.2, rh, { fontSize: 13, valign: "middle" });
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: x0 + (a - 1) * wk + 0.03, y: y + 0.08, w: (b - a + 1) * wk - 0.06, h: rh - 0.16, rectRadius: 0.06, fill: { color: kind === "sw" ? C.accent2 : C.accent1 }, line: { type: "none" }, objectName: "bar" });
      tb(s, st, x0 + nW * wk + 0.15, y, 1.3, rh, { fontSize: 12, valign: "middle", bold: true, color: st === "Done" ? C.accent4 : st === "Pending" ? C.accent3 : C.text2 });
    });
    const ly = y0 + phases.length * rh + 0.2;
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.7, y: ly + 0.07, w: 0.4, h: 0.22, rectRadius: 0.04, fill: { color: C.accent2 }, line: { type: "none" }, objectName: "legend" });
    tb(s, "Software work (no hardware needed)", 1.2, ly, 3.6, 0.36, { fontSize: 12, valign: "middle" });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 5.0, y: ly + 0.07, w: 0.4, h: 0.22, rectRadius: 0.04, fill: { color: C.accent1 }, line: { type: "none" }, objectName: "legend" });
    tb(s, "Hardware work / testing on the OBUs", 5.5, ly, 3.6, 0.36, { fontSize: 12, valign: "middle" });
    tb(s, "W = week. \"Code ready\" = firmware written and compiled, not yet run on hardware.", 0.7, ly + 0.4, 11.5, 0.3, { fontSize: 11, italic: true, color: C.accent6 });
  }

  // ================= 23. CONCLUSION =================
  {
    const s = newSlide("DARK", "Conclusion");
    s.addText("Conclusion", { placeholder: "title" });
    s.addText(bullets([
      "We designed a low-cost V2V safety system for Indian roads that needs no mobile network or roadside infrastructure.",
      "Each OBU shares its position and motion 5 times a second and warns the driver of collision risk, hard braking ahead, crashes and road hazards.",
      "A SCADA station gives a live map, alarms, history and remote commands through a Modbus gateway.",
      "All firmware, the gateway, the simulator and the SCADA dashboard are written; core logic passes PC unit tests. Hardware field testing is the next step.",
    ], { paraSpaceAfter: 16 }), { x: 0.6, y: 1.6, w: 7.6, h: 5.1, isTextBox: true, fontSize: 19, color: C.background1, margin: 0, valign: "top" });
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 8.7, y: 1.5, w: 4.0, h: 5.2, rectRadius: 0.08, fill: { color: "16263B" }, line: { type: "none" }, objectName: "future-card" });
    await iconCircle(s, "FaRocket", 8.95, 1.75, 0.65, C.accent1, HEX.dk1);
    tb(s, "Future scope", 9.75, 1.75, 2.8, 0.65, { fontSize: 20, bold: true, color: C.background1, valign: "middle" });
    s.addText(bullets([
      "Encryption and message authentication",
      "SX1281 radio ranging for better distance",
      "IMU dead-reckoning between GPS fixes",
      "Blind-curve, wrong-way and emergency-vehicle alerts",
      "More vehicles and an OLED driver display",
    ], { paraSpaceAfter: 10 }), { x: 8.95, y: 2.65, w: 3.55, h: 3.9, isTextBox: true, fontSize: 15, color: "DCE6F2", margin: 0, valign: "top" });
  }

  // ================= 24. THANK YOU =================
  {
    const s = newSlide("TITLE_DARK", "Conclusion");
    s.addImage({ data: await icon("FaCarSide", HEX.accent2), x: 5.0, y: 1.5, w: 1.2, h: 1.0, altText: "Vehicle A" });
    s.addImage({ data: await icon("FaWifi", HEX.accent1), x: 6.27, y: 1.6, w: 0.8, h: 0.7, altText: "Radio link" });
    s.addImage({ data: await icon("FaCarSide", HEX.accent3), x: 7.15, y: 1.5, w: 1.2, h: 1.0, altText: "Vehicle B", flipH: true });
    tb(s, "Thank you", 0.6, 2.9, 12.1, 1.1, { fontSize: 54, bold: true, color: C.background1, align: "center", fontFace: THEME.headFontFace, valign: "middle" });
    tb(s, "Questions?", 0.6, 4.0, 12.1, 0.6, { fontSize: 24, color: C.accent1, align: "center", italic: true });
    tb(s, "Mediboina Rajesh · T. Manjunath · Thilak · Lakshmipathi · Madireddy Chennakesava Reddy", 0.6, 5.4, 12.1, 0.5, { fontSize: 16, color: "CADCF0", align: "center" });
  }

  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})().catch((e) => { console.error(e); process.exit(1); });
