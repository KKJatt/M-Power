'use strict';
/**
 * app_test.js - the built app with a fake car, on this Node (the car's is 8):
 *   python3 kit/tools/build.py m_power && node tests/app_test.js [part of a test's name]
 * MP_SCREEN=7 runs all of it on iDrive 7's screen. MP_PART=1/3 runs every third test, for running the parts side by side.
 */
const assert = require('assert'), path = require('path');
const { open, wait } = require('./shot');
const { I, ENGINE } = require('./fakecar');
const APP = path.join(__dirname, '..', 'dist', 'm_power', 'source', 'javascript');
const HMI = process.env.MP_SCREEN === '7' ? 7 : 8;
const NOW = HMI === 8 ? 'MPG' : 'CURRENT MPG';      // the MPG bar's own label
let n = 0;
const ok = (c, m) => { n++; assert(c, m); };
const near = (a, b, d, m) => ok(Math.abs(a - b) <= d, m + ': ' + a + ' is not ' + b);
const until = async (f, ms, m) => { const t = Date.now(); while (!f()) { if (Date.now() - t > ms) { ok(false, m + ' (after ' + ms + ' ms)'); } await wait(10); } n++; };
const app = (job) => open(Object.assign({ hmi: HMI }, job));
/** the value drawn right after a label (Overview) */
const after = (a, label) => a.said.last[a.said.last.indexOf(label) + 1];
/** the Power page's words: hp, torque, boost, gear */
const power = (a) => { const l = a.said.last, at = (u) => { const i = l.indexOf(u) - 1; return l[i] === '-' ? '-' + l[i - 1] : l[i]; };           // (a minus is drawn after its digits, left of them)
    return { hp: at('HP'), torque: at('LB-FT'), boost: at('PSI'), gear: l.filter((x) => x !== 'DEMO').pop() }; };
/** the requests for the car's all-time fuel (boost.js: life) */
const allTime = (r) => (r.sid === 9 && r.data.join() === '23') || (r.sid === 0x22 && ['248,23', '65,2', '64,149'].includes(r.data.join()));
const TRIP_SIGNALS = [I.V2 + '.statusCarSpeed2', I.CDS + '.statusEngineSpeed2', I.CDS2 + '.statusInjectionVolume', I.COND + '.VehicleCondition'];
const page = async (a, i) => { a.hu.display.onTab(i); await wait(60); };
/** the ids of service 22 and the PIDs asked for */
const ids = (a) => Array.from(new Set([].concat(...a.car.requests.map((r) => { const s = r.data.map((b) => ('0' + b.toString(16)).slice(-2)).join('').toUpperCase(); return r.sid === 1 ? 'OBD ' + s : r.sid === 0x22 ? s.match(/..../g) || [] : s; }))));
/** Is it one of the requests for Fuel & Air's lines (engine.js; the pressure and the outside air are boost.js's)? They go on behind other pages. */
const ofLines = (r) => { const { VALUES, TILES } = require(path.join(APP, 'engine')); const ways = [].concat(...TILES.filter(([k]) => VALUES[k]).map(([k]) => VALUES[k].ways), VALUES.ambient.ways).filter((w) => !(w.sid === 1 && [0x70, 0x33].includes(w.data[0])));
    return r.sid === 1 ? ways.some((w) => w.sid === 1 && w.data[0] === r.data[0]) : r.sid === 0x22 && r.data.length > 0 && r.data.every((b, i) => i % 2 || ways.some((w) => w.sid === 0x22 && w.data[0] === b && w.data[1] === r.data[i + 1])); };
/** Is it one of the requests Details is filled in with? They go on behind other pages too, while M Power is on the screen. */
const ofFill = (r) => { const { VALUES } = require(path.join(APP, 'engine')); const ways = [].concat(...Object.keys(VALUES).map((k) => VALUES[k].ways));
    return r.target === 0x12 && (r.sid === 1 ? ways.some((w) => w.sid === 1 && w.data[0] === r.data[0]) : r.sid === 0x22 && r.data.length > 0 && r.data.every((b, i) => i % 2 || ways.some((w) => w.sid === 0x22 && w.data[0] === b && w.data[1] === r.data[i + 1]))); };
/** ... or for its pressure */
const behind = (r) => ofLines(r) || ofFill(r) || (r.sid === 1 && [0x70, 0x33].includes(r.data[0]));
/** what may still be asked by signal with no page shown: the engine speed and the car's state */
const idle = (a) => Object.keys(a.car.asks).every((x) => /EngineSpeed|VehicleCondition/.test(x));
const errors = [];
const log = { info() {}, debug() {}, warn(...x) { errors.push(x.join(' ')); }, error(...x) { errors.push(x.map((e) => (e && e.stack) || e).join(' ')); } };
const NONE = '--';
const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('models', async () => {
    const { identify, named, nameOf, Dials } = require(path.join(APP, 'cars'));
    const c = identify('WBS53AY02RF000000');
    ok(nameOf(c) === 'G80 M3' && c.gearbox === 'M' && c.hp === 473, 'the 2024 M3 manual');
    const d = new Dials(c, 'M'); ok(d.hp === 600 && d.torque === 600 && d.tank === 15.6, 'its dials');
    ok(identify('WBS43AY02RF000000').gearbox === 'A', 'a Competition is an automatic');
    ['', null, 'WBS', 'WBS53AY02RF00000', 'WBSZZZZZZRF000000', 'JTDKN3DU0A0000000', 'WBS53AY02IF000000'].forEach((v) => ok(identify(v) === null, 'nothing for ' + v));
    ok(nameOf(null) === 'BMW', 'an unknown car is a BMW'); const u = new Dials(null, ''); ok(u.hp === 800 && u.torque === 800 && u.tank === 0, 'safe ranges');
    // a torque no source gives: the general range, whatever the horsepower
    ['f90', 'g09', 'f87'].forEach((c) => { const x = new Dials(named(c, 'A'), 'A'); ok(x.torque === 800 && x.metric.torque === 1000 && x.hp !== 800 === (c === 'f87' || c === 'g09'), c + ' ' + x.hp + ' ' + x.torque + ' ' + x.metric.torque); });
    ok(nameOf(named('g82', '')) === 'G82 M4' && named('bmw').hp === 0 && named('auto') === null, 'picked ones');
    // every row is whole, and no horsepower is off the dial
    const t = require(path.join(APP, 'models.json')).cars; let k = 0;
    Object.keys(t).forEach((w) => Object.keys(t[w]).forEach((y) => Object.keys(t[w][y]).forEach((c5) => { const r = t[w][y][c5]; k++; assert(r[0] && c5.length === 5 && /^[MA]?$/.test(r[2]) && r[1] >= 0 && r[1] < 1000, w + y + c5); })));
    ok(k > 800, 'rows ' + k);
});

test('boost answers', async () => {
    const { pressureOf: P } = require(path.join(APP, 'boost'));
    ok(P(0x70, [0x41, 0x70, 0x03, 0xFF, 0xFF, 0x0C, 0x80, 0, 0, 0, 0]) === 100, '70: the measured one, not the commanded one');
    ok(P(0x70, [0x41, 0x70, 0x01, 0x0C, 0x80, 0x0C, 0x80, 0, 0, 0, 0]) === null, '70: only a commanded one is no reading');
    ok(P(0x70, [0x41, 0x70, 0x10, 0, 0, 0, 0, 0, 0, 0x19, 0x00]) === 200, '70: B');
    ok(P(0x87, [0x41, 0x87, 0x01, 0x0C, 0x80, 0, 0]) === 100 && P(0x87, [0x41, 0x87, 0x02, 0, 0, 0x19, 0]) === 200, '87');
    ok(P(0x0B, [0x41, 0x0B, 180]) === 180 && P(0x0B, [0x41, 0x0B, 255]) === null, '0B, and its limit');
    ok(P(0x33, [0x41, 0x33, 98]) === 98 && P(0x33, [0x41, 0x33, 0]) === null, '33');
    [null, [], [0x7F, 1, 0x12], [0x41], [0x41, 0x70], [0x41, 0x70, 0x02, 0, 0, 1], [0x41, 0x0B, 100]].forEach((u) => ok(P(0x70, u) === null, 'nothing in ' + u));
});

test('overview', async () => {
    const a = await app({ car: { mph: 54, oilF: 198, litres: 41, km: 380, odoKm: 24859, gear: 4 } });
    await until(() => after(a, 'VEHICLE SPEED') === '54', 1500, 'speed');
    // (the all-time average comes once the engine computer has answered)
    await until(() => after(a, 'AVERAGE MPG') === '19.4', 3000, 'average');
    await wait(200);
    ok(after(a, 'ENGINE OIL') === '198' && after(a, 'AVERAGE MPG') === '19.4' && a.said.last.includes('40') && after(a, 'GEAR') === '4' && after(a, 'ESTIMATED RANGE') === '236' && !a.said.last.includes('FUEL REMAINING'), 'the readings ' + a.said.last);
    ok(!a.said.last.some((x) => /15,447/.test(x)) && /^(\d+|--)$/.test(after(a, NOW)) && a.said.last.includes('G80 M3') && a.said.last.includes('MANUAL'), 'the car, and no total miles');
    ok(!/ethanol|balkan|bishal/i.test(a.said.last.join()), 'nothing that does not belong');
    ok(!a.said.last.includes('DEMO'), 'no DEMO on real values');
    // asked for: only what this page shows, about as often as told; nothing of the engine computer
    a.car.asks = {}; await wait(2000);
    const q = a.car.asks, k = (i, f) => q[i + '.' + f] || 0;
    near(k(I.V2, 'statusCarSpeed2'), 38, 7, 'speed twenty times a second'); near(k(I.CDS, 'statusEngineTemperature'), 2, 1, 'oil once a second');
    ok(k(I.KOMBI, 'statusRangeTankStatus') <= 1 && k(I.KOMBI, 'statusBordcomputerAverage') <= 1, 'fuel and mpg rarely'); ok(k(I.CDS, 'statusEngineSpeed2') <= 3 && !k(I.FES, 'statusActualValueTorque2') && !k(I.FES, 'statusSwitchDriveDynamicSport2'), 'nothing it does not show ' + JSON.stringify(q));
    ok(a.car.requests.filter((r) => !behind(r)).every((r) => r.target === 0x12 && (r.sid === 1 ? r.data.join() === '94' : r.sid === 0x22 && r.data.join() === '86,86') || allTime(r)) && a.car.most === 1, 'of the engine computer only its fuel use, its all-time total, and the lines');
    // off the screen: only what a trip is recorded from, once a second; without recording nothing at all
    a.visible(false); await wait(60); a.car.asks = {}; await wait(2050); const off = Object.keys(a.car.asks); ok(off.length && off.every((x) => TRIP_SIGNALS.includes(x)) && off.every((x) => a.car.asks[x] <= 3), 'off the screen: only for the trip ' + JSON.stringify(a.car.asks));
    a.hu.settings.set('trips', false); await wait(60); a.car.asks = {}; a.car.requests = []; await wait(1500); ok(idle(a) && a.car.requests.every(behind), 'and with recording off only for the lines');
    a.visible(true); await wait(400); ok(k(I.V2, 'statusCarSpeed2') >= 0 && a.car.asks[I.V2 + '.statusCarSpeed2'] > 0, 'and again on it');
    a.close();
});

test('power', async () => {
    const a = await app({ car: { rpm: 5252, nm: 400, psi: 18.4, gear: 3 } });
    await wait(200); await page(a, 1);
    await until(() => power(a).boost === '18.4', 2500, 'boost ' + JSON.stringify(power(a)));
    const p = power(a); near(Number(p.hp), 295, 1, 'horsepower'); near(Number(p.torque), 295, 1, 'torque'); ok(p.gear === '3' && !a.said.last.includes('EST.'), 'gear, and no EST.');
    a.car.asks = {}; a.car.requests = []; await wait(1500);
    const k = (i, f) => a.car.asks[i + '.' + f] || 0;
    ok(k(I.CDS, 'statusEngineSpeed2') > 10 && k(I.FES, 'statusActualValueTorque2') > 10 && !k(I.CDS, 'statusEngineTemperature') && !k(I.KOMBI, 'statusRangeTankStatus') && !k(I.FES, 'statusSwitchDriveDynamicSport2'), 'only what it shows ' + JSON.stringify(a.car.asks));
    ok(a.car.requests.filter((r) => !ofLines(r)).every((r) => r.target === 0x12 && r.sid === 1 && r.data.length === 1 && [0x70, 0x33].includes(r.data[0])), 'only the pressure PID found, and the outside air'); ok(a.car.requests.filter(ofLines).length * 3 < a.car.requests.length, 'and the lines take little of it');
    a.car.set({ nm: -50 }); await wait(250); ok(power(a).torque === '0' && power(a).hp === '0', 'negative torque is 0');
    a.car.set({ psi: -8.2 }); await wait(250); near(Number(power(a).boost), -8.2, 0.1, 'under the outside air');
    a.hu.display.onTab(0); await wait(1200); a.car.requests = []; await wait(600); ok(!a.car.requests.some((r) => [0x70, 0x33].includes(r.data[0])), 'back on Overview: no more asking for pressure');
    a.close();
});

/** the Data page's value and unit after a label */
const cell = (a, label, k) => { const l = a.said.last, i = l.indexOf(label) + 1, e = l[i] === 'EST.' ? 1 : 0, two = [l[i + e], l[i + e + 1]].sort((x, y) => (/^[-+]?\d|^--$|^[NRP]$/.test(x) ? 0 : 1) - (/^[-+]?\d|^--$|^[NRP]$/.test(y) ? 0 : 1)); return two[k || 0]; };
/** the words of a sheet, as its last frame has them */
const boostPage = (a) => { a.said.now.length = 0; a.hu.display._paintSheet(); return a.said.now.slice(); };
const CAR = { mph: 0, rpm: 5252, nm: 400, psi: 18.4, gear: 3, oilF: 203, coolF: 201, outF: 72, litres: 41, km: 380, odoKm: 24859, avg: 19.4, time: 84, tires: [36, 35, 38, 39], tireF: [95, 96, 102, 103] };

test('data', async () => {
    const a = await app({ car: CAR, carOpts: { manual: true, tilt: 0.980665 } }); await page(a, 2);
    await until(() => cell(a, 'Boost') === '18.4' && cell(a, 'Battery') === '14.1' && cell(a, 'Intake air') === '88', 4000, 'the engine computer ' + a.said.last);
    const want = { 'Engine speed': ['5250', 'rpm'], Horsepower: ['295', 'hp'], Torque: ['295', 'lb-ft'], 'Engine load': ['30', '%'], 'Engine oil': ['203', '\u00b0F'], Coolant: ['201', '\u00b0F'], Outside: ['72', '\u00b0F'], 'Air pressure': ['14.4', 'psi'],
        Speed: ['0', 'mph'], 'Driving time': ['1:24', 'h'], Fuel: ['10.8', 'gal'], Range: ['236', 'mi'], Average: ['19.4', 'mpg'], Odometer: ['15,447', 'mi'] };
    Object.keys(want).forEach((k) => ok(cell(a, k) === want[k][0] && cell(a, k, 1) === want[k][1], k + ': ' + cell(a, k) + ' ' + cell(a, k, 1)));
    ok(cell(a, 'Gear') === '3', 'the gear'); ['36', '35', '38', '39', '95\u00b0F', '103\u00b0F'].forEach((x) => ok(a.said.last.includes(x), 'tires ' + x));
    // g: what the car sends, from the first reading. Parked on a slope of a tenth of a g it says so, and nothing is taken off
    const dat = require(path.join(APP, 'data')), feed = () => a.said.last.slice(a.said.last.indexOf('103\u00b0F') + 1, a.said.last.indexOf('103\u00b0F') + 5);
    ok(cell(a, 'G force') === '0.10' && feed().join() === '0.10,0.00,0.00,0.00', 'the slope ' + cell(a, 'G force') + feed()); await wait(2500); ok(cell(a, 'G force') === '0.10', 'and still after standing');
    a.car.set({ mph: 40 }); await wait(150); a.car.set({ gLong: 0.5, gLat: -0.8 }); await until(() => cell(a, 'G force') === '1.00', 600, 'g ' + cell(a, 'G force'));
    ok(cell(a, 'Highest G') === '1.00' && feed()[0] === '0.60' && feed()[3] === '0.80', 'the highest: pulling away, and a right bend ' + feed()); a.car.set({ gLong: -1 }); await wait(150); a.car.set({ gLat: 0.3 }); await wait(400);
    ok(feed().join() === '0.60,0.90,0.30,0.80', 'each way for itself ' + feed());
    const g = dat.goals({ rpm: 4000, hp: 300, torque: 900, boost: -5, gLat: 0.3, gLong: -0.9, dials: { hp: 600, torque: 600, boost: 30 } }); ok(g.rpm === 0.5 && g.hp === 0.5 && g.torque === 1 && g.boost === 0 && g.gx === 0.3 && g.gy === -0.9, 'the bars ' + JSON.stringify(g));
    // held: the g circle starts over, the others stay
    { const pa = a.hu.display.pageArea(), L = HMI === 8 ? { w: 2880, h: 676, left: 0, id8: true } : { w: 1920, h: pa.y + pa.h, left: pa.x, id8: false }, c = dat.circle(L); a.car.set({ gLong: -0.1, gLat: 0.1 }); await wait(200); a.touch(1, c.x, c.y); await wait(1000); a.touch(3, c.x, c.y); await wait(200); ok(feed()[0] === '0.00' && feed()[1] === '0.00' && Number(feed()[2]) <= 0.11, 'held: starts over ' + feed());
        ok(dat.gaugeAt(L, dat.layout(L).blocks[0].x + 50, dat.layout(L).top + dat.layout(L).step * 2.5) === 'torque', 'and the bars can be held'); }
    // only reading, one request at a time, and still quick boost; gone when the page closes
    a.car.requests = []; await wait(1500); const q = a.car.requests; ok(q.length > 8 && q.every((r) => ofFill(r) || (r.target === 0x12 && r.sid === 1 && [0x70, 0x33, 0x04, 0x0F, 0x42].includes(r.data[0]))), 'only reading'); ok(a.car.most === 1, 'one at a time');
    ok(q.filter((r) => r.data[0] === 0x70).length / 1.5 >= 9, 'boost nine times a second or more ' + q.length);
    // one of the three others about every 0.6 s, each in its turn; they never go to "--" between two readings
    // (Details, filled in behind, asks for some of the same by itself: those are told apart by who asks)
    { const B = require(path.join(APP, 'boost')).Boost.prototype, own = B._askMore, mine = []; B._askMore = function () { const t = Date.now(), n = a.car.requests.length; return own.call(this).then((x) => { const q = a.car.requests[n]; if (q) mine.push({ t, data: q.data }); return x; }); };
        a.car.requests = []; const seen = { 'Engine load': 0, 'Intake air': 0, Battery: 0 }, t0 = Date.now(); let n0 = 0;
        while (Date.now() - t0 < 4000) { Object.keys(seen).forEach((k) => { if (cell(a, k) === NONE) seen[k]++; }); n0++; a.car.set({ rpm: 3000 + n0 }); await wait(20); }
        B._askMore = own; const o = mine.filter((r) => [0x04, 0x42].includes(r.data[0])); near(o.length, 4.3, 1.5, 'the others about every 0.6 s'); ok([0x04, 0x42].every((p) => o.some((r) => r.data[0] === p)), 'each of them'); ok(o.slice(1).every((r, i) => r.t - o[i].t >= 580), 'never sooner ' + o.map((r) => r.t - o[0].t));
        ok(o.length / a.car.requests.length < 0.2, 'nearly all for boost: ' + o.length + ' of ' + a.car.requests.length); ok(!seen['Engine load'] && !seen['Intake air'] && !seen.Battery, 'never "--" between readings ' + JSON.stringify(seen)); ok(a.car.most === 1, 'still one at a time'); }
    let f = a.said.frames; for (let i = 0; i < 50; i++) { a.car.set({ mph: 40 + i }); await wait(20); } ok(a.said.frames - f <= 36, 'at most thirty frames a second: ' + (a.said.frames - f));
    await page(a, 1); await wait(300); a.car.requests = []; a.car.asks = {}; await wait(700); ok(a.car.requests.every(behind), 'on Power only the pressure and the lines again'); ok(!Object.keys(a.car.asks).some((k) => /CDS2|TPMS|Bordcomputer|Temperature/.test(k)), 'and nothing of the Data page');
    await page(a, 0); await wait(300); a.car.requests = []; await wait(500); ok(!a.car.requests.some((r) => r.data[0] === 0x70), 'none of it on Overview'); a.close();
    // moving from the start: g at once
    const b = await app({ car: Object.assign({}, CAR, { mph: 60, gLong: 0.3 }) }); await page(b, 2); await until(() => cell(b, 'G force') === '0.30' && cell(b, 'Highest G') === '0.30', 700, 'never stood still: g all the same ' + cell(b, 'G force')); b.close();
});

test('data: nothing, missing, refused, a metric car', async () => {
    let a = await app({ nocar: true, ecu: { mode: 'none' } }); await page(a, 2); await wait(600);
    ['Engine speed', 'Horsepower', 'Torque', 'Boost', 'Engine load', 'Engine oil', 'Coolant', 'Intake air', 'Outside', 'Air pressure', 'Speed', 'Gear', 'G force', 'Highest G', 'Driving time', 'Fuel', 'Range', 'Average', 'Odometer', 'Battery'].forEach((k) => ok(cell(a, k) === NONE, k + ' ' + cell(a, k))); a.close();
    for (const m of [I.CDS2, I.ENV, I.TPMS, I.VEH]) { a = await app({ missing: [m], car: CAR }); await page(a, 2); await wait(900); ok(cell(a, 'Engine oil') === '203' && (cell(a, 'Outside') === NONE) === (m === I.ENV) && a.said.last.includes('36') === (m !== I.TPMS && m !== I.VEH) && a.said.last.includes('95\u00b0F') === (m !== I.TPMS && m !== I.VEH), 'without ' + m + a.said.last); a.close(); }
    a = await app({ car: CAR, ecu: { pids: [0x70, 0x33, 0x0F] } }); await page(a, 2); await wait(2500); ok(cell(a, 'Engine load') === NONE && cell(a, 'Battery') === NONE && cell(a, 'Intake air') === '88' && cell(a, 'Boost') === '18.4', 'refused ones stay --');
    // (three times each, one of the three kinds every 0.6 s)
    await wait(3600); a.car.requests = []; await wait(2000); ok(!a.car.requests.some((r) => [0x04, 0x42].includes(r.data[0])), 'and are not asked again'); a.close();
    a = await app({ car: CAR, ecu: { pids: [0x33, 0x04, 0x0F, 0x42] } }); await page(a, 2); await wait(6000); ok(cell(a, 'Boost') === NONE && cell(a, 'Battery') === '14.1' && cell(a, 'Engine load') === '30' && cell(a, 'Intake air') === '88', 'no pressure, the rest stays'); a.close();
    // a car whose settings were saved by 1.1.0 with the sport display as the boost source: it starts, and boost is the engine computer's
    a = await app({ car: CAR, sets: { boostsource: 'sport' }, log }); a.car.raw(I.FES, 'statusSwitchDriveDynamicSport2', { displayBoostPressure: 77 }); await page(a, 1); await until(() => power(a).boost === '18.4', 2500, 'the old setting: ' + power(a).boost); ok(!Object.keys(a.car.asks).some((k) => /Sport2/.test(k)), 'the sport display is not asked');
    ok(a.car.requests.some((r) => r.data[0] === 0x70), 'the engine computer is'); await page(a, 2); await wait(600); ok(cell(a, 'Boost') === '18.4' && !a.said.last.some((x) => /^7\.7$|^0\.77$/.test(x)), 'on Data too'); a.settings(); await wait(150); ok(!a.hu.display.sheet.rows().some((r) => /boost source/i.test(r.label)), 'no such setting');
    // the check page: its raw number, how old and how often, and that its scale is not known
    await a.pick('Check page'); await wait(900); await a.hu.display.sheetTargets[2].act(); await wait(1300); { const w = boostPage(a); ok(w.includes('77') && w.includes('scale not known') && w.some((x) => /^\d\.\d s\s+\u00b7\s+\d+\.\d a second$/.test(x)) && !w.some((x) => /^7\.7|^0\.77/.test(x)), 'raw only ' + w); } a.close();
    // no pressure before the car has said its unit, whatever the number looks like; then it is there
    for (const o of [{}, { bar: true }]) { a = await app({ car: CAR, carOpts: Object.assign({ manual: true, unitless: true }, o) }); await page(a, 2); await wait(1200); ok(!a.said.last.some((x) => ['36', '35', '38', '39', '2', '2.4'].includes(x)) && !a.said.last.some((x) => /\u00b0F$/.test(x) && x.length > 2), 'unit not said: no tires ' + a.said.last);
        a.car.raw(I.VEH, 'statusNewCurrentUnitsStatusExt', { unitOfMeasurementAirPressure: o.bar ? 'BAR' : 'PSI', unitOfMeasurementTemperature: o.bar ? 'C' : 'F' }); await until(() => a.said.last.includes('36') && a.said.last.includes('95\u00b0F'), 1500, 'said: there they are'); a.close(); }
    a = await app({ car: CAR, carOpts: { manual: true, bar: true } }); await until(() => Math.abs(Number(after(a, 'AVERAGE MPG')) - 19.4) <= 0.1, 3000, 'average'); ok(Math.abs(Number(after(a, 'AVERAGE MPG')) - 19.4) <= 0.1, 'Overview: mpg from a car set to l/100 km ' + a.said.last); await page(a, 2); await wait(900); ok(a.said.last.includes('36') && a.said.last.includes('95\u00b0F') && Math.abs(Number(cell(a, 'Average')) - 19.4) <= 0.1, 'a car set to bar, C and l/100 km ' + a.said.last); a.close();
});

test('the MPG bar', async () => {
    const { texts } = require(path.join(APP, 'overview')), { units } = require(path.join(APP, 'units')), dials = { shown: () => ({}) };
    const part = (avg, metric) => texts(units(metric).all({ name: '', box: '', speed: 0, oil: 0, range: 0, odo: 0, gear: null, avg: 19.4, instant: avg, dials })).part;
    ok(part(20) === 0.5 && part(0) === 0 && part(99.9) === 1 && part(null) === null && Math.abs(part(18.8, true) - 0.5) < 0.002, 'a share of 40 mpg, or of 25 L/100 km');
});

test('Overview gives the car the same room on both sides', async () => {
    if (HMI !== 8) return;
    const a = await app({ car: CAR }); await wait(500);
    const box = (w) => a.said.boxes.find((b) => b[0] === w), name = box('G80 M3');
    // the MPG side is as wide as its bar: from its label's left edge to the right end of the bar
    near((name[2] - name[1]) / (box('40')[2] - box('AVERAGE MPG')[1]), 1, 0.03, 'the name is as wide as the MPG side'); a.close();
});

test('metric', async () => {
    const a = await app({ car: Object.assign({}, CAR, { mph: 62.1371 }), sets: { units: 'metric' } }); await wait(300);
    await until(() => after(a, 'AVERAGE L/100 KM') === '12.1', 3000, 'average');
    ok(after(a, 'VEHICLE SPEED') === '100' && after(a, 'ENGINE OIL') === '95' && after(a, 'ESTIMATED RANGE') === '380' && after(a, 'AVERAGE L/100 KM') === '12.1' && a.said.last.includes('25'), 'Overview ' + a.said.last);
    ['km/h', '\u00b0C', 'km'].forEach((x) => ok(a.said.last.some((y) => y === x || y.endsWith(' ' + x)), 'its units ' + x)); ok(!a.said.last.some((x) => /^(mph|mi|gal|\u00b0F)$/.test(x)), 'none of the others');
    await page(a, 1); await until(() => a.said.last.includes('1.27'), 2500, 'bar ' + a.said.last); const l = a.said.last; ok(l[l.indexOf('Nm') - 1] === '400' && l[l.indexOf('PS') - 1] === '299' && l.includes('BAR'), 'Power ' + l);
    await page(a, 2); await wait(1500); const w = { Horsepower: ['299', 'PS'], Torque: ['400', 'Nm'], Boost: ['1.27', 'bar'], 'Engine oil': ['95', '\u00b0C'], Speed: ['100', 'km/h'], Fuel: ['41', 'L'], Range: ['380', 'km'], Average: ['12.1', 'L/100 km'], Odometer: ['24,859', 'km'], 'Air pressure': ['0.99', 'bar'] };
    Object.keys(w).forEach((k) => ok(cell(a, k) === w[k][0] && cell(a, k, 1) === w[k][1], k + ': ' + cell(a, k) + ' ' + cell(a, k, 1))); ok(a.said.last.includes('2.5') && a.said.last.includes('35\u00b0C'), 'tires');
    a.settings(); await wait(100); await a.pick('Check page'); await wait(600); const s = a.hu.display.sheet.child; ok(s && a.said.now.concat(a.said.last).some((x) => / km\/h$/.test(x)) , 'the Check page');
    a.hu.display.closeSheet(); await page(a, 1); a.hu.settings.set('units', 'us'); await wait(300); ok(power(a).torque === '295' && a.said.last.includes('LB-FT'), 'and back'); a.close();
    const { Dials, named } = require(path.join(APP, 'cars')); ['g80', 'g82', 'g87', 'g90', 'f90', 'g09', 'bmw'].forEach((c) => ['M', 'A'].forEach((b) => { const d = new Dials(named(c, b), b).shown(true); ok(d.torque % (d.torque > 1000 ? 200 : 100) === 0 && d.torque * 0.737562 >= new Dials(named(c, b), b).torque * 0.75, c + ' ' + d.torque); }));
});

test('manual gears', async () => {
    const a = await app({});
    for (const pg of [0, 1]) {
        await page(a, pg);
        const shown = () => (pg ? power(a).gear : after(a, 'GEAR'));
        for (const g of ['N', '1', '2', '3', '4', '5', '6', '5', 'N', 'R', 'N', '1']) { a.car.set({ gear: g, mph: 10 + 0.01 * g.charCodeAt(0) }); await until(() => shown() === g, 600, 'gear ' + g + ', shown ' + shown()); }
        // a number no table has: the cluster's gear, and "--" when that tells none either
        a.car.raw(I.DDS2, 'functionalLibraryData', { gear: 77 }); a.car.raw(I.DDS, 'functionalLibraryData', { currentGear: 77 }); await wait(700); ok(shown() === '1', 'an unknown number: the cluster\'s gear ' + shown());
        a.car.raw(I.PT, 'dataDisplayGearboxSecure', { dummy1: 15, dummy4: 7 }); await wait(3000); ok(shown() === '1', 'neither knows: the last one stays ' + shown());
        a.car.set({ gear: '2' }); await until(() => shown() === '2', 600, 'and back');
    }
    // the first two sources gone: the cluster's
    a.car.silent = [I.DDS2 + '.functionalLibraryData', I.DDS + '.functionalLibraryData']; a.car.set({ gear: 'N' }); await wait(1800); a.car.set({ gear: '3' }); await until(() => power(a).gear === '3', 800, 'the next source');
    a.car.silent.push(I.PT + '.dataDisplayGearboxSecure'); await wait(4000); ok(power(a).gear === '3', 'none left: the last one stays ' + power(a).gear); a.car.set({ rpm: 0 }); await until(() => power(a).gear === NONE, 7000, 'the engine off: gone');
    a.close();
});

test('automatic gears', async () => {
    const a = await app({ carOpts: { manual: false }, sets: { gearbox: 'auto', model: 'g90' } });
    await page(a, 1);
    for (const g of ['P', 'R', 'N', '1', '2', '3', '4', '5', '6', '7', '8', '7', 'N', 'P']) { a.car.set({ gear: g }); await until(() => power(a).gear === g, 600, 'gear ' + g + ', shown ' + power(a).gear); }
    await page(a, 0); ok(a.said.last.includes('AUTOMATIC') && a.said.last.includes('G90 M5'), 'the car');
    a.close();
    const b = await app({ carOpts: { manual: false }, sets: { gearbox: 'auto', model: 'auto' } });
    b.car.set({ gear: '3' }); await until(() => after(b, 'GEAR') === '3' && b.said.last.includes('AUTOMATIC') && b.said.last.includes('BMW'), 1500, 'an unknown car: the gearbox from its signals');
    b.close();
});

test('nothing, one missing, old', async () => {
    const a = await app({ nocar: true, ecu: { mode: 'none' } });
    await wait(500);
    ['VEHICLE SPEED', 'ENGINE OIL', 'ESTIMATED RANGE', 'GEAR', 'AVERAGE MPG'].forEach((l) => ok(after(a, l) === NONE, l + ' ' + after(a, l)));
    await page(a, 1); await wait(1300); const p = power(a); ok(p.hp === NONE && p.torque === NONE && p.boost === NONE && p.gear === NONE, JSON.stringify(p));
    a.close();
    for (const m of [I.V2, I.CDS, I.FES, I.KOMBI, I.INFO, I.PT, I.DDS, I.DDS2, I.COND]) {
        const b = await app({ missing: [m], car: { mph: 54, nm: 300, rpm: 4000, gear: 4 } }); await wait(450);
        // (the all-time average comes once the engine computer has answered)
        if (m !== I.KOMBI) await until(() => after(b, 'AVERAGE MPG') === '19.4', 3000, 'average without ' + m);
        ok(after(b, 'VEHICLE SPEED') === (m === I.V2 ? NONE : '54') && after(b, 'ENGINE OIL') === (m === I.CDS ? NONE : '199') && after(b, 'GEAR') === '4' && after(b, 'ESTIMATED RANGE') === (m === I.KOMBI ? NONE : '236') && after(b, 'AVERAGE MPG') === (m === I.KOMBI ? NONE : '19.4'), 'without ' + m + ' ' + b.said.last);
        await page(b, 1); await wait(300); const q = power(b); ok((q.torque === NONE) === (m === I.FES) && (q.hp === NONE) === (m === I.FES || m === I.CDS), 'power without ' + m + JSON.stringify(q));
        b.close();
    }
    const c = await app({ car: { mph: 54, nm: 300, rpm: 4000, psi: 12, gear: 4 } });
    await page(c, 1); await until(() => power(c).boost === '12.0', 2500, 'readings'); c.car.off = true; c.car.ecu.mode = 'none';
    await wait(1000); ok(power(c).torque !== NONE, 'a second old: still there'); await wait(1200); const o = power(c); ok(o.hp === NONE && o.torque === NONE && o.boost === NONE && o.gear === '4', 'old values go, the gear a little later ' + JSON.stringify(o)); await until(() => power(c).gear === NONE, 5000, 'the gear too');
    c.car.off = false; c.car.ecu.mode = 'ok'; await until(() => power(c).torque !== NONE && power(c).boost === '12.0', 6500, 'and come back');
    c.car.raw(I.CDS, 'statusEngineSpeed2', { actualValueRPMEngineCrankshaft: 65535 }); c.car.raw(I.FES, 'statusActualValueTorque2', { actualValueTorqueCrankshaft: 4095 }); await wait(200); ok(power(c).torque === NONE, 'the car says: no data');
    c.close();
});

test('pairs', async () => {
    // horsepower only from a torque and an engine speed close together
    const a = await app({ silent: [I.CDS + '.statusEngineSpeed2'] }); await page(a, 1); await wait(400);
    ok(power(a).torque !== NONE && power(a).hp === NONE, 'no engine speed, no horsepower'); a.close();
});

test('boost: fast, slow, none, errors', async () => {
    const run = async (ecu, ms) => { const a = await app({ ecu, car: { psi: 10 }, log }); await page(a, 1); await wait(ms); return a; };
    const rate = (a, ms) => { const t = Date.now() - ms; return a.car.requests.filter((r) => r.t > t && r.data[0] !== 0x33).length / (ms / 1000); };
    let a = await run({ delay: 15 }, 2500); ok(rate(a, 1000) >= 10, 'fast: ' + rate(a, 1000)); ok(a.car.most === 1, 'one at a time'); ok(power(a).boost === '10.0', 'the value'); a.close();
    a = await run({ delay: 80 }, 3000); ok(rate(a, 1000) >= 10, '80 ms an answer: ' + rate(a, 1000)); ok(a.car.most === 1, 'one at a time'); a.close();
    a = await run({ delay: 300 }, 3500); near(rate(a, 2000), 3.2, 0.8, 'slow, and nothing on top'); ok(a.car.most === 1 && power(a).boost === '10.0', 'slow: the value'); a.close();
    a = await run({ mode: 'none' }, 9000); ok(rate(a, 4000) < 1.5 && power(a).boost === NONE, 'no answer: slows down ' + rate(a, 4000)); ok(a.car.most === 1, 'one at a time');
    a.car.ecu.mode = 'ok'; await until(() => power(a).boost === '10.0', 7000, 'answers again'); await wait(1500); ok(rate(a, 1000) >= 10, 'and fast again ' + rate(a, 1000)); a.close();
    a = await run({ mode: 'refuse' }, 4000); ok(rate(a, 2000) < 5 && power(a).boost === NONE, 'refused: slows down ' + rate(a, 2000)); a.close();
    a = await run({ mode: 'errors' }, 8000); ok(a.car.most === 1 && a.hu.display.sheet === null, 'mixed errors: goes on'); a.close();
    a = await run({ mode: 'skip' }, 6000); ok(a.car.most === 1 && rate(a, 3000) < 3, 'every second one missing'); a.close();
    for (const p of [0x87, 0x0B]) { a = await run({ pids: [p, 0x33] }, 1500); a.car.requests = []; await wait(400); ok(power(a).boost !== NONE && a.car.requests.filter((r) => !ofLines(r)).every((r) => r.data[0] === p), 'PID ' + p.toString(16)); near(Number(power(a).boost), 10, 0.2, 'its value'); a.close(); }
    a = await run({ pids: [0x70] }, 1500); ok(power(a).boost === NONE, 'no outside air, no boost'); a.close();
    a = await run({ pids: [0x0B, 0x33], kpa: 255 }, 200); a.car.ecu.kpa = 255; await wait(3500); ok(power(a).boost === NONE, '0B at its limit'); a.close();
});

test('needles and peaks', async () => {
    const a = await app({ car: { rpm: 5000, nm: 100, psi: 2, gear: 3 } });
    const dial = require(path.join(APP, 'dial')), hands = dial.hands; let seen = [];
    dial.hands = (p, t, o) => { seen.push(o); return hands(p, t, o); };
    await page(a, 1); await until(() => power(a).boost === '2.0', 2500, 'there');
    const last = (u) => seen.filter((o) => o.unit === u).pop();
    a.car.set({ nm: 600 }); const t0 = Date.now(), goal = 600 * 0.737562;
    await until(() => power(a).torque === String(Math.round(goal)), 400, 'the number at once'); await until(() => last('LB-FT').value > goal * 0.93, 160, 'the needle within about 0.1 s'); void t0;
    seen = []; a.car.set({ nm: 200, psi: 1 }); await wait(400); a.car.set({ nm: 201 }); await wait(200);
    near(last('LB-FT').peak, goal, 0.6, 'the torque peak stays'); ok(last('HP').peak > 400 && last('PSI').peak > 1.9, 'and the others');
    // hold the torque dial: only its peak starts over
    const L = { x: HMI === 8 ? 1920 : 0, y: 330 }, G = require(path.join(APP, 'power')).layout(HMI === 8 ? { w: 2880, h: 676, left: 0, id8: true } : { w: 1920, h: a.hu.display.pageArea().y + a.hu.display.pageArea().h, left: a.hu.display.pageArea().x, id8: false }); L.x = G.torque.x; L.y = G.torque.y - 40;
    a.touch(1, L.x, L.y); await wait(300); a.touch(3, L.x, L.y); await wait(100); a.car.set({ nm: 202 }); await wait(150); near(last('LB-FT').peak, goal, 0.6, 'a short touch does nothing');
    a.touch(1, L.x, L.y); await wait(1000); a.touch(3, L.x, L.y); a.car.set({ nm: 199 }); await wait(250); ok(last('LB-FT').peak < 160, 'held: starts over ' + last('LB-FT').peak); ok(last('HP').peak > 400, 'the others stay');
    // a new drive
    a.car.raw(I.COND, 'VehicleCondition', { statusConditionVehicle: 3 }); await wait(50); a.car.raw(I.COND, 'VehicleCondition', { statusConditionVehicle: 10 }); await wait(200); a.car.set({ nm: 198 }); await wait(200); ok(last('HP').peak < 200, 'a new drive starts over ' + last('HP').peak);
    // very long and off the scale: the needle rests at its end, the number still says it
    a.car.set({ nm: 1020, rpm: 16000, psi: 60 }); await wait(500); ok(last('LB-FT').value <= last('LB-FT').max && Number(power(a).hp) > 2000, 'off the scale');
    dial.hands = hands; a.close();
});

test('intro and sweep', async () => {
    const over = require('./shot');
    let a = await over.open({ hmi: HMI, sets: { animations: true }, car: { nm: 100, psi: 0 } });
    const t0 = Date.now(); let veil = [];
    while (Date.now() - t0 < 1500) { veil.push(a.hu.display.veil || 0); await wait(10); }
    ok(veil.some((v) => v > 0.9) && veil[veil.length - 1] === 0, 'dark, then the page'); const dark = veil.filter((v) => v > 0).length * 10; ok(dark < 1000, 'within a second ' + dark);
    const dial = require(path.join(APP, 'dial')), hands = dial.hands; let seen = [];
    dial.hands = (p, t, o) => { if (o.unit === 'LB-FT') seen.push([o.value / o.max, o.number]); return hands(p, t, o); };
    await page(a, 1); await wait(1700); const top = Math.max.apply(null, seen.map((x) => x[0] || 0)); ok(top > 0.97, 'the sweep reaches the end ' + top);
    ok(seen.every((x) => x[1] === NONE || Math.abs(Number(x[1]) - 74) <= 1), 'the numbers stay the real ones'); ok(seen[seen.length - 1][0] < 0.2, 'and it is over');
    seen = []; await page(a, 0); await page(a, 1); a.car.set({ nm: 101 }); await wait(900); ok(seen.every((x) => !(x[0] > 0.3)), 'once only'); dial.hands = hands;
    a.visible(false); await wait(50); a.visible(true); await wait(50); ok(!a.hu.display.veil, 'no second intro'); a.close();
    a = await over.open({ hmi: HMI, sets: { animations: false } }); veil = []; for (let i = 0; i < 40; i++) { veil.push(a.hu.display.veil || 0); await wait(10); } ok(veil.every((v) => v === 0), 'Animations off: none'); a.close();
});

test('drawing only what changed', async () => {
    const a = await app({ car: { mph: 54, rpm: 3000, nm: 200, psi: 5, gear: 3 } });
    await wait(600); let f = a.said.frames; await wait(1500); ok(a.said.frames - f === 0, 'Overview, nothing new: ' + (a.said.frames - f));
    a.car.set({ mph: 55 }); await wait(200); ok(a.said.frames - f >= 1 && a.said.frames - f <= 2, 'one change, one frame: ' + (a.said.frames - f));
    await page(a, 1); await wait(2000); f = a.said.frames; await wait(1500); ok(a.said.frames - f === 0, 'Power, nothing new: ' + (a.said.frames - f)); a.close();
});

test('tabs, swipes, quick taps', async () => {
    const a = await app({ car: { mph: 54, gear: 2 } }); await wait(300);
    const on = () => (a.said.last.includes('HP') ? 1 : a.said.last.includes('TIRES AND G') ? 2 : 0), W = HMI === 8 ? 2880 : 1920;
    const swipe = async (from, to) => { for (let i = 0; i <= 8; i++) { a.touch(i ? 2 : 1, from + (to - from) * i / 8, 300); await wait(8); } a.touch(3, to, 300); await wait(150); };
    await a.tab(1); await wait(100); ok(on() === 1, 'the Power tab'); await a.tab(0); await wait(100); ok(on() === 0, 'the Overview tab');
    await swipe(W * 0.7, W * 0.3); ok(on() === 1, 'swiped to Power'); await swipe(W * 0.3, W * 0.7); ok(on() === 0, 'and back'); await swipe(W * 0.3, W * 0.7); ok(on() === 0, 'nothing before Overview');
    await swipe(W * 0.7, W * 0.3); await swipe(W * 0.7, W * 0.3); await wait(100); ok(on() === 2 && !a.clicked().length, 'past Power: Data'); const has = (x) => a.said.last.includes(x);
    await swipe(W * 0.7, W * 0.3); ok(has('Low pressure fuel'), 'then Fuel & Air'); await swipe(W * 0.7, W * 0.3); ok(has('TOTALS'), 'Trips'); await swipe(W * 0.7, W * 0.3); ok(has('BEST TIMES') && has('LAST RUNS'), 'Timer');
    await swipe(W * 0.7, W * 0.3); ok(has('Gas pedal') && !a.clicked().length, 'and Details');
    await swipe(W * 0.7, W * 0.3); ok(has('REVVED COLD') && has('Coolant') && !a.clicked().length, 'and Warm Up');
    await swipe(W * 0.7, W * 0.3); ok(has('SERVICE') && has('FAULT CODES') && !a.clicked().length, 'and Health');
    await swipe(W * 0.7, W * 0.3); await wait(100); ok(a.clicked().includes('BTN_SETTINGS'), 'and past Health: Settings'); await a.tab(2); await wait(100); ok(on() === 2, 'the Data tab');
    for (let i = 0; i < 40; i++) { a.touch(1, 300 + (i * 397) % (W - 400), 100 + (i * 131) % 500); a.touch(3, 300 + (i * 397) % (W - 400), 100 + (i * 131) % 500); if (i % 3 === 0) a.hu.display.onTab(i % 2); }
    await wait(300); a.hu.display.onTab(1); await wait(200); ok(on() === 1, 'forty quick taps later it still works'); a.close();
});

test('swiping out of Settings', async () => {
    const a = await app({ car: { mph: 54 } }), d = a.hu.display, W = HMI === 8 ? 2880 : 1920; await wait(300);
    const swipe = async (from, to) => { for (let i = 0; i <= 8; i++) { a.touch(i ? 2 : 1, from + (to - from) * i / 8, 300); await wait(8); } a.touch(3, to, 300); await wait(200); };
    const back = () => swipe(W * 0.3, W * 0.7), on = () => swipe(W * 0.7, W * 0.3), health = () => a.said.last.includes('FAULT CODES');
    a.settings(); await wait(200); await on(); ok(d.sheet, 'a swipe onward stays in Settings');
    await back(); ok(!d.sheet && health(), 'a swipe back: Health');
    a.settings(); await wait(200); const sh = d.sheet; await a.pick('Theme'); await wait(100); ok(sh.open, 'a list of values');
    await back(); ok(d.sheet === sh && !sh.open, 'first back to Settings'); await back(); ok(!d.sheet && health(), 'then out'); a.close();
});

test('settings', async () => {
    const a = await app({ car: { mph: 54 } }); await wait(200); a.settings(); await wait(200);
    const sh = a.hu.display.sheet, labels = sh.rows().map((r) => r.label);
    ok(labels.join() === LIST.join(), 'the rows, in their order ' + labels);
    const value = (l) => sh.rows().find((r) => r.label === l).value;
    ok(value('Dials') === 'Automatic (600 hp, 600 lb-ft)' && value('Car') === 'G80 M3, Manual', 'the merged rows say what is set: ' + value('Dials') + ' / ' + value('Car'));
    // a question mark explains, and changes nothing
    const q = a.hu.display.sheetTargets.filter((t) => t.help); ok(q.length >= 3, 'question marks'); const before = JSON.stringify(a.hu.settings.values);
    a.hu.display._touch(1, q[1].x + 20, q[1].y + 20); a.hu.display._touch(3, q[1].x + 20, q[1].y + 20); await wait(80); ok(sh.child && JSON.stringify(a.hu.settings.values) === before, 'help');
    const back = async () => { a.hu.display._paintSheet(); await wait(20); a.hu.display._touch(1, 1480, 78); a.hu.display._touch(3, 1480, 78); await wait(80); };
    await back(); ok(a.hu.display.sheet === sh && !sh.child, 'Back');
    let pages = 0;
    for (let i = 0; i < labels.length; i++) { const v = JSON.stringify(sh.rows()[i] && a.hu.settings.values); sh.focus = i; await sh.choose(); await wait(80); if (!sh.child && !sh.open) { a.hu.settings.values = JSON.parse(v); continue; } pages++; await back(); ok(a.hu.display.sheet === sh && !sh.child && !sh.open, 'Back from ' + labels[i]); }
    ok(pages >= 5, 'pages ' + pages);
    await wait(900); a.car.asks = {}; await wait(500); ok(Object.keys(a.car.asks).every((x) => TRIP_SIGNALS.includes(x)), 'nothing but the trip is asked for while Settings are open'); a.hu.settings.set('trips', false); await wait(100); a.car.asks = {}; await wait(1200); ok(idle(a), 'and without recording only for the lines'); a.car.requests = [];
    await a.pick('Check page'); await wait(1500); ok(Object.keys(a.car.asks).length >= 9 && a.car.requests.length > 5, 'the Check page asks for everything'); await back(); await wait(900); a.car.asks = {}; a.car.requests = []; await wait(500); ok(idle(a) && a.car.requests.every(behind), 'and stops');
    a.close();
});

test('controller', async () => {
    const a = await app({}); await wait(300); const d = a.hu.display;
    ok(typeof d.onCcu === 'function' || typeof d._ccu === 'function', 'has a controller way in');
    const sent = a.knob; sent(1); await wait(60); sent(1); await wait(60); sent(0, true); await wait(150);
    for (let i = 0; i < 9 && !a.clicked().length; i++) { sent(1); await wait(40); sent(0, true); await wait(100); }
    ok(a.said.last.includes('HP') || a.clicked().includes('BTN_SETTINGS'), 'turn and press gets on');
    a.settings(); await wait(150); const sh = d.sheet; sent(1); await wait(50); const f = sh.focus; sent(1); await wait(50); ok(sh.focus === f + 1, 'the rows by the knob');
    await a.pick('Check page'); for (let i = 0; i < 12; i++) { sent(1); await wait(20); } for (let i = 0; i < 25; i++) { sent(-1); await wait(20); } sent(0, true); await wait(100); ok(d.sheet === sh && !sh.child, 'the Check page: to Back, and out'); a.close();
});

if (HMI === 8) test('full screen: a swipe shows the pages for a moment', async () => {
    const a = await app({ sets: { fullscreen: true }, car: { mph: 54 } }), d = a.hu.display, ALL = '0,0,2880,960'; await wait(3200);
    const box = () => [d.place.x, d.place.y, d.place.w, d.place.h].join(), names = () => a.said.last.includes('Fuel & Air') && a.said.last.includes('Settings');
    const swipe = async (from, to) => { for (let i = 0; i <= 8; i++) { a.touch(i ? 2 : 1, from + (to - from) * i / 8, 300); await wait(8); } a.touch(3, to, 300); await wait(250); };
    ok(box() === ALL && !names(), 'no bar'); await swipe(2000, 800); ok(a.said.last.includes('HP') && names() && box() === ALL, 'swiped: the names, the page where it was');
    await wait(1200); ok(!names() && box() === ALL, 'gone again'); a.close();
});

if (HMI === 8) test('full screen: the pages are at the top', async () => {
    const a = await app({ sets: { fullscreen: true }, car: { mph: 54 } }), d = a.hu.display; await wait(3200);
    const bar = () => d.chromeRec.tabRects[0], tap = async () => { a.touch(1, 1440, 600); a.touch(3, 1440, 600); await wait(300); };
    await tap(); ok(bar().y === 0 && d.pageArea().top === bar().h, 'the bars are back, the pages over the page');
    await a.tab(8); await wait(200); ok(a.said.last.includes('FAULT CODES'), 'a tab at the top works');
    const q = d.pageTargets[0], pl = d.place; let ran = 0; const run = q.run; q.run = () => { ran++; };
    ok(q.y * pl.scale + pl.oy >= bar().h, 'the page is under the bar'); a.touch(1, (q.x + q.w / 2) * pl.scale + pl.ox, (q.y + q.h / 2) * pl.scale + pl.oy); a.touch(3, (q.x + q.w / 2) * pl.scale + pl.ox, (q.y + q.h / 2) * pl.scale + pl.oy); await wait(100); ok(ran === 1, 'a button on it is where it is drawn'); q.run = run;
    // the controller: up from a help page to the tabs, down again to it; the knob goes through the tabs first
    const push = async (df) => { const k = d.ccuLast ? d.ccuLast.k : 100; [0, df, 0].forEach((x) => d._ccu({ frontRotaryEncoderOperation: k, frontRotaryEncoderPushButton: 0, frontRotaryEncoderDeflection: x })); await wait(60); };
    ok(d._ring()[0].tab === 0, 'the tabs come first'); a.settings(); await wait(200); await d.sheetTargets.find((x) => x.help).act(); await wait(60); ok(d.sheet.child, 'a help page');
    await push(1); ok(d.sheetHead, 'up: the tabs'); await push(7); ok(!d.sheetHead && d.sheet.child, 'down: the help page'); d.closeSheet(); await wait(100);
    a.hu.settings.set('fullscreen', false); await wait(300); ok(bar().y === d.place.h - bar().h && d.pageArea().top === 0, 'full screen off: at the bottom'); a.close();
});

if (HMI === 8) test('full screen', async () => {
    const a = await app({ sets: { fullscreen: true }, car: { mph: 54 } }), box = () => { const p = a.hu.display.place || {}; return [p.x, p.y, p.w, p.h].join(); }, BARS = '0,76,2880,764', ALL = '0,0,2880,960';
    await until(() => box() === ALL, 1500, 'all of the screen ' + box()); ok(!a.said.last.includes('Settings'), 'no bar of our own');
    a.touch(1, 1440, 400); a.touch(3, 1440, 400); await until(() => box() === BARS, 500, 'a tap: the bars'); const t = Date.now();
    await until(() => box() === ALL, 6000, 'and gone again'); near(Date.now() - t, 2500, 400, 'after two and a half seconds');
    a.hu.display.gpu.emit('closed'); await until(() => box() === BARS, 500, "the car's own strips touched");
    a.settings(); await wait(200); ok(box() === BARS, 'Settings keep the bars'); await wait(3000); ok(box() === BARS, 'as long as they are open'); a.hu.display.closeSheet(); await until(() => box() === ALL, 6000, 'closed');
    a.knob(1); await until(() => box() === BARS, 500, 'the controller brings them back'); a.hu.settings.set('fullscreen', false); await wait(3000); ok(box() === BARS, 'off'); a.close();
});

test('demo', async () => {
    const a = await app({ sets: { demo: true } }); await wait(400); ok(a.said.last.includes('DEMO'), 'Overview says DEMO');
    a.car.asks = {}; await page(a, 2); await wait(300); ok(a.said.last.includes('DEMO') && cell(a, 'Battery') !== NONE, 'Data says DEMO'); await page(a, 1); await wait(500); ok(a.said.last.includes('DEMO') && !Object.keys(a.car.asks).length && !a.car.requests.length, 'Power too, and nothing is asked of the car');
    a.settings(); await wait(150); ok(a.hu.display.tag() === 'DEMO', 'and over the settings'); a.hu.settings.set('demo', false); ok(a.hu.display.tag() === null, 'gone when off'); a.close();
    const spec = require(path.join(APP, 'kit', 'app-spec.json')); ok(spec.settings.find((s) => s.key === 'demo').default === false, 'off from the start');
});

/** Is this pixel in the box [x, y, width, height]. */
const within = (q, x, y) => x >= q[0] && x < q[0] + q[2] && y >= q[1] && y < q[1] + q[3];
test('the seat badges and the wheel\'s marker keep their colours', async () => {
    const { look } = require(path.join(APP, 'colors')), { Pictures } = require(path.join(APP, 'pictures')), BOX = require(path.join(APP, 'badge')), { theme } = require(path.join(APP, 'kit', 'themes'));
    const draw = (id) => { const out = {}, p = new Pictures((i, w, h, d) => { out[i] = { w, h, d }; }, log); p.load(HMI === 8, true); p.tint(look({ get: () => 'theme' }, theme(id))); return out; };
    const plain = draw('fiona'), orange = draw('kyalami');
    (HMI === 8 ? [[1, 'car8'], [3, 'car8full']] : [[4, 'car7']]).forEach(([id, file]) => {
        const a = plain[id], b = orange[id], n = BOX[file].map(() => ({ red: 0, blue: 0 }));
        let seats = 0, badge = 0;
        for (let i = 0; i < a.d.length; i += 4) {
            const px = i / 4 % a.w, py = Math.floor(i / 4 / a.w), diff = a.d[i] !== b.d[i] || a.d[i + 1] !== b.d[i + 1] || a.d[i + 2] !== b.d[i + 2];
            const at = BOX[file].findIndex((q) => within(q, px, py));
            if (at >= 0) {
                if (diff) badge++;
                if (a.d[i] - Math.max(a.d[i + 1], a.d[i + 2]) >= 20) n[at].red++;
                if (a.d[i + 2] - a.d[i] >= 60) n[at].blue++;
            } else if (diff) seats++;
        }
        ok(n.length === 3 && n[0].red >= 4 && n[0].blue >= 8 && n[1].red >= 2 && n[1].blue >= 6 && n[2].red >= 10 && !n[2].blue, file + ': both badges and the marker are there ' + JSON.stringify(n));
        ok(badge === 0 && seats > 500, file + ': Kyalami colours the seats only ' + badge + ' ' + seats);
    });
});

test('seat and headlight colours change nothing else', async () => {
    const { Pictures } = require(path.join(APP, 'pictures')), { SEATS } = require(path.join(APP, 'colors')), BOX = require(path.join(APP, 'badge'));
    const p = new Pictures((i, w, h, d) => { out[i] = { w, h, d }; }, log); let out = {}; p.load(HMI === 8, true);
    const draw = (look) => { out = {}; p.tint(look); return out; };
    const cars = HMI === 8 ? [1, 3] : [4], tubes = HMI === 8 ? 2 : 5, plain = draw(null), parts = (id, now) => {
        const a = plain[id], b = now[id].d, q = BOX[{ 1: 'car8', 3: 'car8full', 4: 'car7' }[id]], n = { cabin: 0, lamps: 0, badge: 0, rest: 0 };
        for (let i = 0; i < b.length; i += 4) if (a.d[i] !== b[i] || a.d[i + 1] !== b[i + 1] || a.d[i + 2] !== b[i + 2]) { const px = i / 4 % a.w, py = Math.floor(i / 4 / a.w), x = px / a.w, y = py / a.h; n[q.some((r) => within(r, px, py)) ? 'badge' : y < 0.35 && x > 0.2 && x < 0.8 ? 'cabin' : y > 0.4 && y < 0.6 && (x < 0.29 || x > 0.71) ? 'lamps' : 'rest']++; }
        return n;
    };
    Object.keys(SEATS).filter((k) => k !== 'fiona').forEach((k) => {
        const now = draw({ seats: SEATS[k], lights: null });
        cars.forEach((id) => { const n = parts(id, now); ok(n.cabin > 500 && !n.lamps && !n.badge && !n.rest, k + ' seats only ' + JSON.stringify(n)); });
    });
    [[255, 255, 255], [255, 30, 30], [30, 255, 60]].forEach((c) => {
        const now = draw({ seats: null, lights: c }), top = [0, 0, 0], k = c.indexOf(255); let odd = 0;
        cars.forEach((id) => { const n = parts(id, now); ok(n.lamps > 3000 && !n.cabin && !n.badge && !n.rest, c + ' lamps only ' + JSON.stringify(n)); });
        const d = now[tubes].d; for (let i = 0; i < d.length; i += 4) { for (let j = 0; j < 3; j++) { top[j] = Math.max(top[j], d[i + j]); if (d[i + j] > d[i + 3] + 1) odd++; } }
        ok(top[k] > 200 && !odd, c + ' the intro\'s headlights too ' + top + ' ' + odd);
    });
    ok(plain[cars[0]].d.length && Object.keys(draw(null)).length === (HMI === 8 ? 3 : 2) && Object.keys(draw(null)).length === 0, 'back as in the photo, and nothing sent twice');
});

// a tap on a sheet, in the sheet's own places
const poke = async (a, x, y) => { a.hu.display._touch(1, x, y); a.hu.display._touch(3, x, y); await wait(40); };

test('a car that still has Night saved', async () => {
    const { THEMES } = require(path.join(APP, 'kit', 'themes'));
    ok(Object.keys(THEMES).join() === 'fiona,kyalami,m_blue,stealth', 'four themes ' + Object.keys(THEMES));
    const a = await app({ saved: { theme: 'night', animations: false, model: 'g80', gearbox: 'M' }, car: { mph: 54 } }); await until(() => after(a, 'VEHICLE SPEED') === '54', 2500, 'it starts, with its readings');
    ok(a.hu.ctx.theme().name === 'Fiona' && a.hu.settings.get('theme') === 'fiona', 'in Fiona: ' + a.hu.settings.get('theme'));
    a.settings(); await wait(100); ok(a.hu.display.sheet.rows().find((r) => r.label === 'Theme').value === 'Fiona', 'and Settings say so'); ok(a.hu.settings.get('model') === 'g80' && a.hu.settings.get('gearbox') === 'M', 'the rest as it was saved');
    await a.pick('Theme'); const rows = a.hu.display.sheet.rows(); ok(rows.map((r) => r.label).join() === 'Fiona,Kyalami,M Blue,Stealth' && rows[0].on, 'no Night to pick'); a.close();
});

test('the seat colour page', async () => {
    const a = await app({}), set = a.hu.settings; await until(() => a.said.last.length > 5, 2500, 'drawn');
    ok(set.get('seats') === 'theme' && set.get('lights') === 'purple', 'as in the photo until chosen');
    a.settings(); await wait(100); await a.pick('Seat color'); await wait(150);
    const sh = a.hu.display.sheet, names = set.item('seats').options;
    ok(a.said.now.includes('Kyalami') && a.said.now.includes('Silverstone') && a.hu.display.sheetTargets.length === 1 + names.length, 'every leather is there');
    const q = a.hu.display.sheetTargets[1 + names.findIndex((n) => n[0] === 'yas')]; await poke(a, q.x + q.w / 2, q.y + q.h / 2); await wait(80);
    ok(set.get('seats') === 'yas' && sh.child, 'a tap picks it and the page stays');
    sh.move(-1); await sh.press(); await wait(50); ok(set.get('seats') === 'tartufo', 'the controller too: ' + set.get('seats'));
    for (let i = 0; i < 12; i++) sh.move(1); ok(sh.end(), 'down to the tabs'); for (let i = 0; i < 12; i++) sh.move(-1); ok(sh.top(), 'up to Back');
    await sh.press(); await wait(50); ok(!sh.child && sh.rows().find((r) => r.label === 'Seat color').value === 'Tartufo', 'Back, and its name in the list'); a.close();
});

test('the headlight colour page', async () => {
    const a = await app({}), set = a.hu.settings, D = a.hu.display; let saves = 0; await until(() => a.said.last.includes(NOW), 2500, 'drawn, on its own screen'); set.onChange((k) => { if (k === 'lights') saves++; });
    a.settings(); await wait(100); await a.pick('Headlight color'); await wait(150);
    const sh = D.sheet; let q = D.sheetTargets[2]; await poke(a, q.x + q.w / 2, q.y + 40); await wait(80); ok(set.get('lights') === '#ffffff', 'white in one tap');
    q = D.sheetTargets[5]; await poke(a, q.x + q.w / 2, q.y + 40); await wait(80); ok(set.get('lights') === '#ff1e1e' && saves === 2, 'red');
    // a finger along the colour bar: the whole gesture is the bar's, saved once when it lets go
    const R = require(path.join(APP, 'kit', 'record')).Recorder.prototype, fill = R.fillRect, met = new Set(); R.fillRect = function (x, y, w, h, c) { if (typeof c === 'string') met.add(c); return fill.apply(this, arguments); };
    const y = 46 + 212 + 18; D._touch(1, 800, y); for (let x = 800; x <= 1200; x += 20) { D._touch(2, x, y + (x - 800) / 3); await wait(5); } ok(saves === 2, 'not saved while moving'); D._touch(3, 1200, y); await wait(60); R.fillRect = fill; ok(met.size < 40, 'its many colours are not kept: ' + met.size);
    const c = set.get('lights'); ok(/^#[0-9a-f]{6}$/.test(c) && saves === 3 && sh.child, 'any colour ' + c); ok(a.said.now.some((x) => x.indexOf('R ' + parseInt(c.substr(1, 2), 16) + ' ') === 0), 'its red, green and blue are written');
    D._touch(1, 1000, y + 88); D._touch(3, 5000, y + 88); await wait(50); ok(/^#(ffffff|fefefe)$/.test(set.get('lights')), 'past the end is the end: white ' + set.get('lights'));
    D._touch(1, 900, y); D._touch(3, 900, y); await wait(50); ok(parseInt(set.get('lights').substr(5, 2), 16) < 40 && set.get('lights') !== '#ffffff', 'a colour picked on white shows ' + set.get('lights'));
    D._touch(1, 1000, y + 176); D._touch(3, 0, y + 176); await wait(50); ok(set.get('lights') === '#000000', 'brightness down to nothing');
    q = D.sheetTargets[1]; await poke(a, q.x + q.w / 2, q.y + 40); await wait(60); ok(set.get('lights') === 'purple', 'and back to the photo\'s purple');
    // the controller: press on a bar, turn, press again
    for (let i = 0; i < 8; i++) sh.move(1); await sh.press(); saves = 0; for (let i = 0; i < 5; i++) sh.move(2); ok(!sh.end() && saves === 0, 'the knob turns the bar'); await sh.press(); await wait(50);
    ok(saves === 1 && set.get('lights') !== 'purple', 'saved ' + set.get('lights')); await sh.press(); sh.move(1); await sh.back(); ok(sh.child, 'back leaves the bar first'); await sh.back(); await wait(30);
    ok(!sh.child && sh.rows().find((r) => r.label === 'Headlight color').value === 'Custom', 'then the page'); a.close();
    const b = await app({ sets: { lights: 'junk', seats: 'nothing' } }); await until(() => b.said.last.length > 5, 2500, 'a value it does not know: as in the photo'); n++; b.close();
});

test('the VIN stays inside', async () => {
    const said = [], VIN = 'WBS53AY02RF012345', l = {}; ['info', 'debug', 'warn', 'error'].forEach((k) => { l[k] = (...x) => said.push(x.map(String).join(' ')); });
    const a = await app({ vin: VIN, sets: { model: 'auto', gearbox: 'auto' }, log: l }); await until(() => a.said.last.includes('G80 M3') && a.said.last.includes('MANUAL'), 2500, 'found by itself');
    a.settings(); await wait(100); await a.pick('Check page'); await wait(300); ok(a.hu.display.sheet.child && a.hu.display.sheet.child.title === 'Check page', 'the Check page is open');
    const fs = require('fs'), files = fs.readdirSync(a.tmp).map((f) => fs.readFileSync(path.join(a.tmp, f)).toString('latin1')).join();
    ok(!said.join().includes('012345') && !files.includes('012345') && !a.said.now.concat(a.said.last).join().includes('012345'), 'not logged, not saved, not shown'); ok(said.join().includes('G80 M3'), 'only the model'); a.close();
    let k = 0; const b = await app({ sets: { model: 'auto', gearbox: 'auto' }, getVin: () => { k++; return new Promise(() => {}); } }); await until(() => b.said.last.includes('BMW'), 3000, 'no answer: BMW'); ok(k === 1, 'asked once, waiting'); b.close();
});

/* ---------------- found by the walkthrough of 1.3.1 ---------------- */
const said = (a, label) => { const l = a.said.last, i = l.indexOf(label) + 1; return l.slice(i, i + 3).find((x) => /^-?[\d,.:]+$|^--$/.test(x)); };
const tilt = (a, df) => { const m = (x) => ({ frontRotaryEncoderOperation: 500, frontRotaryEncoderPushButton: 0, frontRotaryEncoderDeflection: x }); a.hu.display.ccuLast = null; a.hu.display._ccu(m(0)); a.hu.display._ccu(m(df)); a.hu.display._ccu(m(0)); };

test('the car sets its clock back', async () => {
    const real = Date.now, a = await app({ car: { mph: 54, rpm: 3000, psi: 5 } }); await page(a, 2); await until(() => said(a, 'Speed') === '54' && said(a, 'Boost') === '5.0', 3000, 'readings');
    try {
        Date.now = () => real() - 3600000; a.car.set({ mph: 80, psi: 12 });
        await wait(600); ok(said(a, 'Speed') === '80' && said(a, 'Boost') === '12.0', 'the numbers go on: ' + said(a, 'Speed') + ' ' + said(a, 'Boost'));
        a.car.off = true; a.car.ecu.mode = 'none'; await wait(2600); ok(said(a, 'Speed') === NONE && said(a, 'Boost') === NONE, 'and an old one still goes: ' + said(a, 'Speed') + ' ' + said(a, 'Boost'));
        a.car.off = false; a.car.ecu.mode = 'ok'; Date.now = () => real() + 9e9; a.car.set({ mph: 61 }); await wait(500); ok(said(a, 'Speed') === '61', 'set ahead: on with the newest');
    } finally { Date.now = real; }
    const { steady } = require(path.join(APP, 'kit', 'steady')); const t = steady(); await wait(200); near(steady() - t, 200, 40, 'keeps time');
    a.close();
});

test('a headlight colour let go of in no usual way is kept', async () => {
    const a = await app({}), set = a.hu.settings, D = a.hu.display, y = 46 + 212 + 18; await until(() => a.said.last.length > 5, 2500, 'started');
    a.settings(); await wait(100); await a.pick('Headlight color'); await wait(100); const n0 = set.history().length;
    D._touch(1, 800, y); D._touch(2, 900, y); a.visible(false); await wait(500); const c = set.get('lights'); ok(/^#/.test(c), 'the app hidden under the finger: ' + c);
    a.visible(true); D._touch(2, 1000, y); D.closeSheet(); await wait(500); ok(set.get('lights') !== c && /^#/.test(set.get('lights')), 'the page closed under it');
    D._touch(3, 1000, y); ok(set.history().length === n0 + 1, 'one visit is one entry in the history, not ' + (set.history().length - n0)); ok(set.history()[0].before.lights === 'purple', 'to what it was before'); a.close();
});

test('settings history', async () => {
    const a = await app({}), set = a.hu.settings; set.set('theme', 'stealth', 'user'); set.history()[0].before.theme = 'night'; set.restore(0);
    ok(set.get('theme') === 'fiona', 'does not bring Night back: ' + set.get('theme')); a.close();
});

test('the check page in demo mode shows the car\'s own horsepower', async () => {
    const a = await app({ car: { mph: 0, rpm: 0, nm: 0 }, sets: { demo: true } }); await until(() => a.said.last.length > 5, 2500, 'started'); a.settings(); await wait(100); await a.pick('Check page');
    for (let i = 0; i < 45; i++) { await wait(200); const l = a.said.now, k = l.lastIndexOf('Horsepower'); ok(k < 0 || /^(0 hp|--)$/.test(l[k + 3]), 'not the demo\'s: ' + l[k + 3]); }
    ok(a.said.now.includes('Horsepower'), 'there at all'); a.close();
});

test('a VIN that comes late still counts', async () => {
    const a = await app({ sets: { model: 'auto', gearbox: 'auto' }, getVin: () => wait(8600).then(() => 'WBS53AY02RF012345') });
    await wait(8200); ok(a.said.last.includes('BMW'), 'not yet'); await until(() => a.said.last.includes('G80 M3'), 2500, 'then the model'); a.close();
});

test('tires while the car\'s units change', async () => {
    const a = await app({ carOpts: { notify: true } }); await page(a, 2); const deg = () => a.said.last.filter((x) => /\u00b0F$/.test(x) && x.length > 2); await until(() => deg().length === 4, 3000, 'four temperatures'); const was = deg().join();
    a.car.raw(I.VEH, 'statusNewCurrentUnitsStatusExt', { unitOfMeasurementAirPressure: 'BAR', unitOfMeasurementTemperature: 'C' }); await wait(120);
    ok(deg().length === 0, 'the old numbers are not read in the new unit: ' + deg()); a.car.o.bar = true; a.car.set({ tires: a.car.s.tires, tireF: a.car.s.tireF }); await wait(150);
    ok(deg().length === 4 && Math.abs(parseInt(deg()[0], 10) - parseInt(was, 10)) <= 2, 'the same tires in the new one: ' + deg()); a.close();
});

test('the state of a car that only answers when asked', async () => {
    const a = await app({ car: { rpm: 4000, nm: 500 }, carOpts: { notify: false } }); await page(a, 1); await until(() => a.hu.display && power(a).hp !== NONE, 2500, 'readings');
    a.car.set({ rpm: 800, nm: 20 }); await wait(300); a.car.asks = {}; await wait(10500); const k = Object.keys(a.car.asks).filter((x) => /VehicleCondition/.test(x)); ok(k.length === 1, 'its state is asked for');
    ok(a.car.asks[k[0]] <= 2, 'rarely: ' + a.car.asks[k[0]]); a.visible(false); await wait(50); a.car.asks = {}; await wait(300); ok(!Object.keys(a.car.asks).length, 'never while hidden'); a.close();
});

test('an engine computer that takes three seconds', async () => {
    const a = await app({ car: { psi: 8 }, ecu: { delay: 3000 } }); await page(a, 1); await wait(9500); ok(a.car.most === 1 && a.car.requests.length >= 3, 'one request at a time: ' + a.car.most + ' of ' + a.car.requests.length); a.close();
});

test('help pages with the controller', async () => {
    const a = await app({}), D = a.hu.display; await until(() => a.said.last.length > 5, 2500, 'started'); a.settings(); await wait(80); const sh = D.sheet, rows = sh.rows(), items = a.hu.ctx.spec.settings; let seen = 0;
    for (let i = 0; i < rows.length; i++) {
        sh.focus = i; tilt(a, 4); await wait(20);
        if (!rows[i].help) { ok(!sh.child, rows[i].label + ' has none'); continue; }
        ok(sh.child && sh.child.title === rows[i].label, 'pushed right: what ' + rows[i].label + ' does'); seen++; a.knob(0, true); await wait(20); ok(!sh.child && D.sheet === sh, 'pressed: back to the settings');
    }
    ok(seen >= 5 && items.length, 'help pages: ' + seen); a.close();
});

test('impossible raw values', async () => {
    const a = await app({}); await page(a, 2); await until(() => said(a, 'G force') === '0.00', 2500, 'at rest');
    a.car.raw(I.CDS2, 'statusLongitudinalAccelerationMassCenter', { longitudinalAccelerationCentreOfGravity: 0 }); a.car.raw(I.V2, 'statusCarSpeed2', { speedVehicleCentreOfGravity: '' }); await wait(200);
    ok(said(a, 'G force') === NONE && said(a, 'Highest G') === '0.00' && said(a, 'Speed') === NONE, 'shown as none: ' + [said(a, 'G force'), said(a, 'Highest G'), said(a, 'Speed')]); a.close();
});

test('a gear the car stops repeating stays while its display data still comes', async () => {
    const a = await app({ car: { mph: 30, rpm: 3000, gear: 3 }, silent: [I.DDS2 + '.functionalLibraryData', I.PT + '.dataDisplayGearboxSecure'] });
    await until(() => after(a, 'GEAR') === '3', 1500, 'third');
    // from now on every answer is a part without a gear, as after lifting off with the lever left where it is
    a.car.o.part = true; await wait(2500); ok(after(a, 'GEAR') === '3', 'it stays: ' + after(a, 'GEAR'));
    // reverse is not hidden by the gear held from before
    a.car.raw(I.INFO, 'DataPowerTrain2', { statusGearSelectionDrive: 'R' }); await until(() => after(a, 'GEAR') === 'R', 2500, 'reverse');
    a.car.raw(I.INFO, 'DataPowerTrain2', { statusGearSelectionDrive: 'INITIALISIERUNG' }); a.car.o.part = false; await until(() => after(a, 'GEAR') === '3', 1500, 'third again');
    // nothing at all from it any more: not held, and a part that comes later does not bring the old gear back
    a.car.silent.push(I.DDS + '.functionalLibraryData'); a.car.set({ rpm: 0 }); await until(() => after(a, 'GEAR') === NONE, 7000, 'gone');
    a.car.silent.pop(); a.car.o.part = true; await wait(800); ok(after(a, 'GEAR') === NONE, 'not back: ' + after(a, 'GEAR')); a.close();
});

test('the 2024 G80 M3 as its Check page showed it: only DisplayDataServer2 tells the gear', async () => {
    // no display data, no cluster gear, gear selection "INITIALISIERUNG", nothing from the engine computer; 2 reverse, 3, 100 to 105
    const a = await app({ car: { mph: 0, rpm: 750, gear: 'N' }, missing: [I.DDS], silent: [I.PT + '.dataDisplayGearboxSecure', I.INFO + '.DataPowerTrain2'], ecu: { delay: 300 } });
    for (const pg of [0, 1]) {
        await page(a, pg); const shown = () => (pg ? power(a).gear : after(a, 'GEAR'));
        for (const g of ['N', '1', '2', '3', '4', '5', '6', '1', 'N', 'R', 'N']) { a.car.set({ gear: g }); await until(() => shown() === g, 300, 'gear ' + g + ', shown ' + shown()); }
        a.car.set({ gear: '4', mph: 40, rpm: 3000 }); await wait(2500); ok(shown() === '4', 'it stays: ' + shown());
    }
    ok(!ids(a).includes('5881'), 'the engine computer is not asked for the gear'); a.close();
});

test('cruising: the gear stays until another is told, whatever the signal does', async () => {
    const a = await app({ car: { mph: 44, rpm: 1900, gear: 5 }, missing: [I.DDS], silent: [I.PT + '.dataDisplayGearboxSecure', I.INFO + '.DataPowerTrain2'], ecu: { delay: 300 } });
    const f = I.DDS2 + '.functionalLibraryData', send = (v) => a.car.raw(I.DDS2, 'functionalLibraryData', v);
    const held = async (ms, what) => { const t = Date.now(); while (Date.now() - t < ms) { ok(after(a, 'GEAR') === '5', what + ': ' + after(a, 'GEAR')); await wait(40); } };
    await until(() => after(a, 'GEAR') === '5', 1500, 'fifth');
    send({ gear: 0 }); await held(600, 'a number no table has'); send({ gear: 104 }); await wait(150);
    send(null); await held(600, 'an empty answer'); send({ gear: 104 }); await wait(150);
    // the signal pauses; the engine computer, asked meanwhile, answers and then tells none; one it does tell is shown
    a.car.ecu.dids = { 0x5881: [5] }; a.car.silent.push(f); await held(3500, 'the engine computer answers'); a.car.ecu.dids[0x5881] = [0]; await held(5000, 'and tells none');
    a.car.ecu.dids[0x5881] = [6]; await until(() => after(a, 'GEAR') === '6', 1500, 'a shift in the pause'); a.car.silent.splice(a.car.silent.indexOf(f), 1); await wait(300);
    // neutral is said outright and shows at once; dashes come when the signal stays unreadable
    send({ gear: 3 }); await until(() => after(a, 'GEAR') === 'N', 300, 'neutral'); send({ gear: 104 }); await until(() => after(a, 'GEAR') === '5', 300, 'fifth again');
    // the car off: gone at once
    a.car.ecu.dids[0x5881] = [0]; send({ gear: 0 }); await held(3000, 'still unknown'); a.car.raw(I.COND, 'VehicleCondition', { statusConditionVehicle: 3 }); await until(() => after(a, 'GEAR') === NONE, 300, 'the car off');
    a.close();
});

test('two gear signals: whichever tells a shift first is shown, and the slower one does not take it back', async () => {
    const { Gear } = require(path.join(APP, 'gear'));
    const g = new Gear(), now = {}, shown = () => g.now((k) => now[k] || null, 'M').text;
    const data = (x, t) => { now.data = { currentGear: x }; g.note('data', now.data, t); };
    const cluster = (x, t) => { now.cluster = { dummy1: x, dummy4: 7 }; g.note('cluster', now.cluster, t); };
    data(3, 0); cluster(2, 50); ok(shown() === 'N', 'a first word does not take over');
    cluster(2, 900); ok(shown() === 'N', 'nor does one it goes on repeating');
    data(101, 1000); cluster(1, 1100); cluster(2, 1700); ok(shown() === '2', 'second');
    cluster(3, 2000); ok(shown() === '3', 'the cluster signal first');
    data(3, 2100); ok(shown() === '3', 'the other one\'s late neutral is not shown'); data(3, 2900); ok(shown() === '3', 'not later either');
    data(102, 2200); ok(shown() === '3', 'both');
    data(103, 4000); ok(shown() === '4', 'the display data first');
    cluster(3, 4200); ok(shown() === '4', 'the cluster\'s old gear again changes nothing');
    cluster(4, 4300); data(3, 6000); ok(shown() === 'N', 'neutral, told by one of them alone');
    data(77, 7000); ok(shown() === '4', 'one says something unknown: the other\'s gear');
    cluster(15, 7100); ok(shown() === null, 'both: none');
});

/* ---------------- 1.4.0, after the first drive ---------------- */
const shownGear = (a, pg) => (pg ? power(a).gear : after(a, 'GEAR'));

test('a manual whose signals tell no gear: the engine computer\'s', async () => {
    const a = await app({ carOpts: { gearless: true }, car: { mph: 30, rpm: 3000 }, ecu: { dids: { 0x5881: [3], 0x564F: [5] } } });
    for (const pg of [0, 1]) {
        await page(a, pg); await until(() => shownGear(a, pg) === '3', 3500, 'third, page ' + pg + ': ' + shownGear(a, pg));
        for (const g of [4, 5, 6, 1, 2]) { a.car.ecu.dids[0x5881] = [g]; await until(() => shownGear(a, pg) === String(g), 700, 'gear ' + g); }
        a.car.ecu.dids[0x5881] = [0]; await until(() => shownGear(a, pg) === NONE, 700, 'none in: never guessed');
        a.car.set({ gear: 'R' }); await until(() => shownGear(a, pg) === 'R', 700, 'reverse from the car'); a.car.set({ gear: 'N' }); a.car.ecu.dids[0x5881] = [3];
    }
    await page(a, 1); await wait(1500); ok(a.car.most === 1, 'one request at a time'); a.car.requests = []; await wait(2000); const q = a.car.requests, n = (d) => q.filter((r) => r.data[0] === d).length;
    ok(n(0x70) / 2 >= 9 && n(0x58) >= 6, 'boost still nine times a second or more: ' + n(0x70) / 2 + ', the gear ' + n(0x58) / 2); ok(!n(0x56), 'the raw one only on the Check page');
    ok(q.every((r) => r.target === 0x12 && (r.sid === 1 || (r.sid === 0x22 && r.data.join() === '88,129') || ofFill(r))), 'only reading');
    await page(a, 2); await until(() => cell(a, 'Gear') === '3', 2500, 'on Data too');
    a.settings(); await wait(100); await a.pick('Check page'); await a.hu.display.sheetTargets[3].act(); await wait(1500); const l = boostPage(a); ok(l.includes('Engine computer') && l.includes('5') && l.some((x) => /The main pages show: {2}3 {3}\(from Engine computer\)/.test(x)), 'the gear test says so ' + l); a.hu.display.closeSheet();
    // the engine off: nothing is asked for it
    await page(a, 0); a.car.set({ rpm: 0 }); await wait(4500); a.car.requests = []; await wait(1200); ok(!a.car.requests.length, 'engine off: nothing is asked on Overview ' + a.car.requests.length); ok(after(a, 'GEAR') === NONE, 'and no old gear'); a.close();
    // a car whose signals tell one, and an automatic: never asked for
    for (const j of [{ car: { gear: 3, rpm: 3000 } }, { carOpts: { manual: false }, sets: { gearbox: 'A' }, car: { gear: 3, rpm: 3000 } }]) { const b = await app(Object.assign({ ecu: { dids: { 0x5881: [6] } } }, j)); await page(b, 1); await wait(2500); ok(power(b).gear === '3' && !b.car.requests.filter((r) => !ofLines(r)).some((r) => r.sid === 0x22), 'its own signal'); b.close(); }
});

test('a gear sent only when it changes, by a car whose getter never answers', async () => {
    const real = require('./fakecar').FakeCar.prototype.signals;
    require('./fakecar').FakeCar.prototype.signals = function () { const s = real.call(this), w = s.watch; s.watch = async (i, inst, h) => { const r = await w(i, inst, i === I.DDS ? Object.assign({}, h, { functionalLibraryData: (v, asked) => { if (!asked) h.functionalLibraryData(v, false); else r2.fails.functionalLibraryData = 9; } }) : h), r2 = r; return r; }; return s; };
    try { const a = await app({ car: { mph: 30, rpm: 3000, gear: 3 }, silent: [I.PT + '.dataDisplayGearboxSecure'] }); await wait(3500); ok(after(a, 'GEAR') === '3', 'it stays: ' + after(a, 'GEAR'));
        a.car.raw(I.DDS, 'functionalLibraryData', { rpm: 3100 }); await wait(200); ok(after(a, 'GEAR') === '3', 'a part without a gear leaves it'); a.close(); } finally { require('./fakecar').FakeCar.prototype.signals = real; }
});

test('gear and speed that only come by themselves, while the answers lack them', async () => {
    const a = await app({ car: { mph: 30, rpm: 3000, gear: 3 }, carOpts: { part: true }, silent: [I.PT + '.dataDisplayGearboxSecure'] }); await wait(3500); ok(after(a, 'GEAR') === '3', 'it stays ' + after(a, 'GEAR'));
    a.car.requests = []; await wait(800); ok(!ids(a).includes('5881'), 'and the engine computer is not asked for it');
    // at a light with the clutch down: every move of the lever, at once
    a.car.set({ mph: 0, rpm: 850 }); for (const g of ['N', 1, 2, 1, 'N', 1]) { a.car.set({ gear: g }); await until(() => after(a, 'GEAR') === String(g), 150, 'standing: ' + g + ' at once'); await wait(1700); ok(after(a, 'GEAR') === String(g), g + ' stays'); }
    a.car.set({ mph: 38.2, shown: 39.1 }); await until(() => after(a, 'VEHICLE SPEED') === '39', 300, 'the cluster\'s speed'); await wait(2500); ok(after(a, 'VEHICLE SPEED') === '39', 'and it stays'); a.car.set({ mph: 45 }); await until(() => after(a, 'VEHICLE SPEED') === '45', 300, 'but not once the car goes faster'); a.close();
});

test('a car that does not send the cluster\'s speed: rounded up, as a cluster does', async () => {
    const a = await app({ car: { mph: 38.3 } }), v = () => after(a, 'VEHICLE SPEED'); await until(() => v() === '39', 1500, '38.3 is 39 ' + v()); a.car.set({ mph: 38 }); await until(() => v() === '38', 300, '38 is 38 ' + v()); a.car.set({ mph: 0 }); await until(() => v() === '0', 300, 'standing 0'); a.car.set({ mph: 61.6 }); await page(a, 2); await until(() => cell(a, 'Speed') === '62', 800, 'on Data too'); a.close();
});

test('the speed is the cluster\'s', async () => {
    const a = await app({ car: { mph: 54, shown: 56 } }); await until(() => after(a, 'VEHICLE SPEED') === '56', 1500, 'the cluster\'s ' + after(a, 'VEHICLE SPEED'));
    a.car.set({ mph: 70, shown: 72 }); await until(() => after(a, 'VEHICLE SPEED') === '72', 120, 'within a tenth of a second'); await page(a, 2); await until(() => cell(a, 'Speed') === '72', 800, 'on Data'); await page(a, 0);
    a.car.set({ mph: 30, shown: 72 }); await until(() => after(a, 'VEHICLE SPEED') === '30', 300, 'one that does not go with the measured one is not used');
    a.car.set({ mph: 40, shown: 41 }); await until(() => after(a, 'VEHICLE SPEED') === '41', 300, 'again'); a.car.raw(I.DDS, 'functionalLibraryData', { speed: {} }); await until(() => after(a, 'VEHICLE SPEED') === '40', 300, 'gone: the measured one'); a.close();
});

test('the MPG of right now', async () => {
    const run = async (ecu, car, sets) => { const a = await app({ ecu, car: Object.assign({ mph: 60, rpm: 2500 }, car), sets });
        const P = require(path.join(APP, 'pen')).Pen.prototype, rect = P.rect; P.rect = function (x, y, w, h, c) { if (h === (HMI === 8 ? 10 : 8)) { if (c === a.hu.ctx.theme().ring) { a.full = w; a.bar = 0; } else a.bar = w / a.full; } return rect.apply(this, arguments); }; return a; };
    let a = await run({ flow: 11.3562 }); await until(() => Math.abs(a.bar - 0.5) < 0.02, 3000, '3 gallons an hour at 60: 20 mpg, half the bar ' + a.bar); a.car.ecu.flow = 0; await until(() => a.bar > 0.98, 3500, 'coasting: full ' + a.bar);
    a.car.ecu.flow = 3; a.car.set({ mph: 0 }); await until(() => a.bar < 0.01, 3500, 'standing: empty ' + a.bar); a.car.set({ mph: 60 }); a.car.ecu.flow = 11.3562; await until(() => a.bar > 0.3, 3500, 'on'); a.car.ecu.mode = 'none'; await until(() => a.bar < 0.01, 5500, 'old: empty'); ok(after(a, 'AVERAGE MPG') === '19.4', 'the average stays the number'); a.close();
    // the number: over the last three seconds, a new one each second
    const said = (x) => after(x, NOW); a = await run({ flow: 11.3562 }); await until(() => said(a) === '20', 3000, '20 mpg ' + said(a)); ok(!a.said.last.join().match(/instant/i), 'and not the word instant');
    { const seen = [], t = Date.now(); a.car.ecu.flow = 3.7854; while (Date.now() - t < 5000) { const s = said(a); if (s !== seen[seen.length - 1]) seen.push(s); await wait(20); } ok(seen[seen.length - 1] === '60' && seen.length >= 3 && seen.length <= 6, 'glides to 60 in steps ' + seen); }
    a.car.ecu.flow = 0; await until(() => said(a) === '99', 5000, 'no fuel: 99'); a.car.set({ mph: 0 }); a.car.ecu.flow = 3; await until(() => said(a) === '0', 1500, 'standing: 0'); a.car.ecu.mode = 'none'; await until(() => said(a) === '0' || said(a) === NONE, 6000, 'old'); a.close();
    a = await run({ dids: { 0x5656: [Math.round(11.3562 / 3.6 / 0.00119209) >> 8, Math.round(11.3562 / 3.6 / 0.00119209) & 255] } }); await until(() => Math.abs(a.bar - 0.5) < 0.02, 5000, 'BMW\'s own reading where there is no PID 5E ' + a.bar); a.close();
    a = await run({ flow: 9.65606 }, null, { units: 'metric' }); await until(() => Math.abs(a.bar - 0.4) < 0.02, 3000, '10 L/100 km of 25 ' + a.bar); a.close();
});

test('the shifter', async () => {
    const sh = require(path.join(APP, 'shifter')), a = await app({ car: { gear: 3, rpm: 3000 } }); await page(a, 1); await until(() => power(a).gear === '3', 1500, 'third');
    ['R', '1', '2', '3', '4', '5', '6'].forEach((g) => ok(a.said.last.filter((x) => x === g).length === (g === '3' ? 2 : 1), 'the gate has ' + g)); a.close();
    const b = await app({ carOpts: { manual: false }, sets: { gearbox: 'A' }, car: { gear: 3 } }); await page(b, 1); await until(() => power(b).gear === '3', 1500, 'automatic'); ok(!b.said.last.includes('R') && !b.said.last.includes('6'), 'no shifter for an automatic'); b.close();
    // out of the gear, along the middle, into the next: never across the gates
    let k = sh.travel(null, '1', 0); ok(k.x === 1 && k.y === -1, 'first'); let far = 0; for (let i = 0; i < 60; i++) { const was = k; k = sh.travel(k, '6', 10); if (was.x !== k.x) far = Math.max(far, Math.abs(k.y) * (k.x === 3 ? 0 : 1)); } ok(k.x === 3 && k.y === 1 && far === 0, 'sixth, through the middle');
    ok(sh.travel(k, null, 10) === null, 'no gear: no knob');
});

test('a slow engine computer, one that leaves things unanswered, one that pauses', async () => {
    const v = (a, k) => { const at = a.said.last.lastIndexOf(k); return at < 0 ? undefined : a.said.last[at + 1]; }, FASTS = ['Gas pedal', 'Torque', 'Oil pressure', 'High pressure fuel', 'Ignition timing', 'Intake air'];
    const dark = async (a, ms) => { let n = 0; for (let i = 0; i < ms / 250; i++) { await wait(250); if (FASTS.some((k) => v(a, k) === NONE)) n++; } return n; };
    // 80 ms an answer: once there, they stay
    let a = await app({ car: RUN, ecu: FULL }); a.car.ecu.delay = () => 78; await page(a, 6); await until(() => FASTS.every((k) => v(a, k) !== NONE && v(a, k) !== undefined), 6000, 'there ' + FASTS.map((k) => k + ' ' + v(a, k)));
    let n = await dark(a, 14000); ok(n === 0, 'at 78 ms nothing drops out ' + n); ok(a.car.most === 1, 'one at a time');
    // the car says nothing at all to three of them: given up, the others go on
    const ask = a.car._request.bind(a.car); a.car._request = (q) => { const d = q.udsData, id = d[0] * 256 + d[1]; if (q.serviceID === 0x22 && [0x4300, 0x5890, 0x583D].indexOf(id) >= 0) { a.car.requests.push({ t: Date.now(), sid: 0x22, data: Array.prototype.slice.call(d) }); return Promise.resolve({ result: 'NO_ERROR' }); } return ask(q); };
    a.car.ecu.delay = () => 30; await wait(20000); a.car.requests.length = 0; n = await dark(a, 10000); ok(n === 0, 'silence to three: the rest stays ' + n); { const got = a.car.requests.reduce((s, r) => s + (r.sid === 0x22 ? r.data.length / 2 : 1), 0); ok(got > 400, 'and keeps its pace, several readings to a request ' + got); }
    a.car._request = ask;
    // a pause in the readings of a way that works, and one refusal: back at once
    const was = a.car.ecu.dids[0x5814], pedal = v(a, 'Gas pedal'); a.car.ecu.dids[0x5814] = undefined; await wait(2600); a.car.ecu.dids[0x5814] = was; await until(() => v(a, 'Gas pedal') === pedal, 5000, 'the pedal again'); ok(true, 'one refusal is nothing'); a.close();
    // the standard fuel request without an answer: BMW's own
    a = await app({ car: RUN, ecu: { dids: { 0x5656: [0x0A, 0x00] } } }); const r = a.car._request.bind(a.car); a.car._request = (q) => (q.serviceID === 1 && q.udsData[0] === 0x5E ? Promise.resolve({ result: 'NO_ERROR' }) : r(q));
    await page(a, 0); await until(() => a.car.requests.filter((q) => q.sid === 0x22 && q.data[0] === 0x56 && q.data[1] === 0x56).length >= 5, 25000, 'BMW\'s own fuel use'); ok(true, 'fuel'); a.close();
});

test('all time: the car\'s own miles and fuel', async () => {
    const be = (v) => [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
    // 24,859 km on the odometer is 15,447 mi; 3,014 l are 796.2 gallons
    const std = [].concat(be(5000), be(248590), be(600), be(301400)), own = [].concat(be(24859), [24, 3, 1], be(3014), be(9), be(24859), [0, 0, 0]), drive = [0x2F, 0x5C].concat(be(24859000), new Array(24).fill(0));
    const row = (a) => { const l = a.said.last, i = l.findIndex((x) => x === 'All time' || x === 'Since install'); return i < 0 ? [] : l.slice(i, i + 6); };
    const say = async (what, ecu, want, more) => {
        const a = await app({ car: Object.assign({}, RUN, { avg: 22 }), ecu: Object.assign({ dids: {} }, ecu) });
        // Overview, before Trips was ever opened, and Data: the same number as All time
        const mpg = want.split(',')[6], same = async () => { if (!mpg) return; await page(a, 0); await until(() => after(a, 'AVERAGE MPG') === mpg, 8000, what + ': Overview ' + mpg); await page(a, 2); await until(() => after(a, 'Average') === mpg, 3000, what + ': Data ' + mpg); };
        await same(); await page(a, 4);
        await until(() => String(row(a)).indexOf(want) >= 0, 8000, what + ': ' + want + ' '); ok(true, what); if (more) await more(a);
        ok(a.car.most <= 1 && a.car.requests.every((q) => [1, 9, 0x22].indexOf(q.sid) >= 0), what + ': reads, one at a time'); a.close();
    };
    const T = 'All time,from the car,15,447,796.2,19.4';
    await say('the standard request', { info: { 0x17: std } }, T, async (a) => {
        await page(a, 1); await wait(300); a.car.requests.length = 0; await wait(1500); ok(a.car.requests.length > 3 && !a.car.requests.filter((q) => !ofLines(q)).some((q) => q.sid === 9 || (q.sid === 0x22 && q.data[0] !== 0x58)), 'not on Power');
    });
    // kept over a restart, and not lost when the car does not answer
    { const fs = require('fs'), { Store } = require(path.join(APP, 'trips')), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp')), s = new Store(dir, log); s.life = { mi: 15447, gal: 796.2 }; s.trips.ver++; s.save(1e9, true); near(new Store(dir, log).life.gal, 796.2, 0.01, 'kept');
        const a = await app({ car: RUN, ecu: { mode: 'none' }, trips: JSON.parse(fs.readFileSync(path.join(dir, 'trips.json'), 'utf8')) }); await page(a, 4); await until(() => String(row(a)).indexOf(T) === 0, 3000, 'there at once ' + row(a)); await page(a, 0); await until(() => after(a, 'AVERAGE MPG') === '19.4', 3000, 'kept, on Overview'); a.close(); }
    await say('with the count before it', { info: { 0x17: [1].concat(std) } }, T);
    await say('the newer standard', { dids: { 0xF817: std } }, T);
    await say('BMW\'s own total', { dids: { 0x4102: own } }, T);
    await say('BMW\'s average over all miles', { dids: { 0x4095: drive } }, 'All time,from the car,15,447,');
    // the engine computer has none, or one that cannot be: worked out, and marked so
    const W = 'All time,fuel estimated,15,447,702.1,22.0';
    await say('none', {}, W); await say('empty ones', { info: { 0x17: new Array(16).fill(255) } }, W); await say('too short', { info: { 0x17: std.slice(0, 11) } }, W);
    await say('another car\'s miles', { info: { 0x17: [].concat(be(1), be(900000), be(1), be(1000000)) } }, W); await say('fuel that cannot be', { info: { 0x17: [].concat(be(1), be(248590), be(1), be(30)) } }, W);
    await say('no answer at all', { mode: 'none' }, W);
    // no odometer: what was recorded, by its name
    const a = await app({ car: Object.assign({}, RUN, { odoKm: 16777215 }), ecu: { dids: {} } }); await until(() => after(a, 'AVERAGE MPG') === '19.4', 3000, 'no odometer: the car\'s own average'); await page(a, 4); await wait(2500); ok(row(a)[0] === 'Since install', 'no odometer ' + row(a)); a.close();
});

test('dials with an end of one\'s own', async () => {
    const a = await app({ car: { rpm: 5252, nm: 400 } }), D = a.hu.display, set = a.hu.settings, dial = require(path.join(APP, 'dial')), hands = dial.hands, face = dial.face, ends = []; let seen = {}; dial.hands = (p, t, o) => { seen[o.unit] = o; return hands(p, t, o); }; dial.face = (p, t, o) => { ends.push(o.max); return face(p, t, o); };
    await page(a, 1); await until(() => power(a).hp === '295', 1500, 'there'); ok(seen.HP.max === 600 && seen['LB-FT'].max === 600, 'automatic');
    // one page for both: Back, Automatic and the card of horsepower, the same of torque, then the keys
    a.settings(); await wait(100); await a.pick('Dials'); const sh = D.sheet, tap = async (i) => { D._paintSheet(); const q = D.sheetTargets[i]; await poke(a, q.x + q.w / 2, q.y + q.h / 2); }, key = (k) => tap(5 + ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Delete', '0', 'Set'].indexOf(k)), TORQUE_CARD = async () => { D._paintSheet(); const q = D.sheetTargets[4]; await poke(a, q.x + 40, q.y + q.h - 30); };
    const value = () => sh.rows().find((r) => r.label === 'Dials').value;
    for (const k of ['3', '0', '7', 'Delete', '0', 'Set']) await key(k); ok(set.get('hpmax') === '300' && !sh.child, 'typed 300 ' + set.get('hpmax')); ok(value() === '300 hp, Automatic (600 lb-ft)', 'the row says it: ' + value());
    await a.pick('Dials'); await TORQUE_CARD(); for (const k of ['0', '9', '9', 'Set']) await key(k); ok(sh.child && set.get('tqmax') === 'auto' && a.said.now.includes('From 100 to 1500'), 'too small: says so'); for (const k of ['0', 'Set']) await key(k); ok(set.get('tqmax') === '990' && set.get('hpmax') === '300', '990');
    await a.pick('Dials'); await TORQUE_CARD(); for (const k of ['1', '5', '0', '1', 'Set']) await key(k); ok(sh.child && set.get('tqmax') === '990' && a.said.now.includes('From 100 to 1500'), 'over 1500: says so'); for (const k of ['Delete', '0', 'Set']) await key(k); ok(!sh.child && set.get('tqmax') === '1500', '1500 is the most'); set.set('tqmax', '990', 'user');
    D.closeSheet(); await until(() => seen.HP.max === 300 && seen['LB-FT'].max === 990 && seen.HP.value > 290, 1500, 'the dials ' + seen.HP.max); await wait(100); ok(ends.slice(-3).join() === '300,990,30', 'their scales too ' + ends);
    set.set('units', 'metric'); await wait(300); ok(seen.PS.max === 300 && seen.Nm.max === 1340, 'in PS and Nm ' + seen.PS.max + ' ' + seen.Nm.max); set.set('units', 'us');
    // the controller: the card pressed goes on to the keys; 4, 5, 0, then torque's card, and Set keeps both
    a.settings(); await wait(100); await a.pick('Dials'); const s2 = D.sheet, c = s2.child, at = async (i) => { while (c.focus < i) c.move(1); while (c.focus > i) c.move(-1); await s2.press(); };
    ok(c.focus === 0, 'starts on horsepower'); await at(0); ok(c.focus === 4, 'then on the keys'); for (const i of [7, 8, 14]) await at(i); await at(2); for (const i of [9, 14, 14, 15]) await at(i);
    ok(set.get('hpmax') === '450' && set.get('tqmax') === '600' && !s2.child, 'by the controller ' + set.get('hpmax') + ' ' + set.get('tqmax'));
    await a.pick('Dials'); await tap(1); ok(set.get('hpmax') === 'auto' && set.get('tqmax') === '600' && s2.child, 'horsepower automatic again'); await tap(3); ok(set.get('tqmax') === 'auto', 'and torque'); D.closeSheet(); a.close();
    dial.hands = hands; dial.face = face; const { dialEnd } = require(path.join(APP, 'numpad')); ['', 'x', '99', '1501', '3000', '0300', null, '-300'].forEach((v) => ok(dialEnd(v, 'hpmax', false) === null || v === '0300', 'junk is automatic: ' + v)); ok(dialEnd('m480', 'hpmax', true) === 480 && dialEnd('m480', 'hpmax', false) === 470, 'typed in PS');
    // no scale writes two numbers into one another
    for (const max of [100, 130, 251, 300, 399, 401, 475, 505, 1001, 1950, 2999]) { const at = []; dial.face({ arc() {}, line() {}, text: (s, x, y) => at.push([x, y, s]) }, { tick: '#ffffff' }, { max }); let least = 99; at.forEach((p, i) => { if (i) least = Math.min(least, Math.hypot(p[0] - at[i - 1][0], p[1] - at[i - 1][1])); }); ok(least > 12 && at[at.length - 1][2] === String(max) && at.length >= 4 && at.length <= 11, max + ': ' + at.map((p) => p[2]) + ' ' + least.toFixed(1)); }
});

test('the horsepower dial near its end, and torque with it', async () => {
    // (a fresh app is loaded for every car: its own effects.js is the one watched; horsepower is drawn first, then torque)
    let heat = [0, 0], i = 0; const watch = () => { const fx = require(path.join(APP, 'effects')), hot = fx.hot, glow = fx.glow; heat = [0, 0]; let g = 0; fx.glow = (p, h, ...r) => { if (g++ % 2 === 0) i = 0; return glow(p, h, ...r); }; fx.hot = (p, h, ...r) => { heat[i++] = h; return hot(p, h, ...r); }; };
    const a = await app({ car: { rpm: 5252, nm: 400 }, sets: { animations: true, hpmax: '600' } }); watch(); await wait(1100); await page(a, 1); await wait(2000); ok(!heat[0] && !heat[1], 'half way: nothing');
    a.car.set({ rpm: 6800, nm: 610 }); await until(() => heat[0] > 0.9 && heat[1] > 0.9, 700, 'horsepower near its end: both hot ' + heat); let f = a.said.frames; await wait(400); ok(a.said.frames - f > 8, 'it moves'); ok(power(a).hp === '583' && power(a).torque === '450', 'the numbers stay the car\'s ' + power(a).hp + ' ' + power(a).torque);
    a.car.set({ rpm: 2500, nm: 790 }); await until(() => heat[0] === 0 && heat[1] > 0.9, 1800, 'torque near its own end: torque alone ' + heat);
    a.car.set({ nm: 300 }); await until(() => !heat[0] && !heat[1], 1800, 'and gone'); await wait(300); f = a.said.frames; await wait(800); ok(a.said.frames === f, 'and at rest again'); a.close();
    const b = await app({ car: { rpm: 5252, nm: 790 }, sets: { hpmax: '600' } }); watch(); await page(b, 1); await until(() => heat[0] === 1 && heat[1] === 1, 1500, 'Animations off: red'); await wait(300); f = b.said.frames; await wait(600); ok(b.said.frames === f, 'and still'); b.close();
});

test('the first start finds the car by itself, and what is picked stays', async () => {
    const fs = require('fs'), first = (o) => app(Object.assign({ bare: true, saved: {} }, o)), file = (a) => JSON.parse(fs.readFileSync(path.join(a.tmp, 'settings.json'), 'utf8'));
    const a = await first({ vin: 'WBS53AY02RF000000' }); await until(() => a.said.last.includes('G80 M3') && a.said.last.includes('MANUAL'), 3500, 'found: a G80 M3, manual'); const s = a.hu.settings;
    ok(['theme', 'paint', 'seats', 'lights', 'model', 'demo'].map((k) => s.get(k)).join() === 'fiona,black,theme,purple,auto,false', 'its look, and no demo'); await page(a, 1); await wait(200); ok(a.said.last.includes('R') && a.said.last.includes('6'), 'with the shifter');
    s.set('model', 'g82', 'user'); s.set('paint', 'isle', 'user'); s.set('hpmax', '700', 'user'); const kept = file(a); a.close();
    const b = await first({ saved: kept }); await until(() => b.said.last.includes('G82 M4'), 3500, 'started again: still theirs'); ok(b.hu.settings.get('paint') === 'isle' && b.hu.settings.get('hpmax') === '700', 'all of it'); b.close();
    const c = await first({ vin: 'WBS43AZ02RF000000' }); await until(() => c.said.last.includes('G82 M4') && c.said.last.includes('AUTOMATIC'), 3500, 'another car is found as well'); c.close();
    // a friend's automatic, nothing picked yet: the gearbox is the car's own, and no shifter
    const d = await first({ carOpts: { manual: false }, car: { gear: '3' } }); await until(() => d.said.last.includes('BMW') && !d.said.last.includes('G80 M3') && d.said.last.includes('AUTOMATIC'), 3500, 'not found: BMW, and its signals'); await page(d, 1); await wait(200); ok(power(d).gear === '3' && !d.said.last.includes('6'), 'no shifter'); d.close();
});

test('wheelspin', async () => {
    const a = await app({ car: { mph: 20, rpm: 4000, nm: 400, gear: 1 }, sets: { animations: true } }); await wait(1100); await page(a, 1); await wait(1800); const on = () => a.said.last.includes('WHEELSPIN');
    const spin = async (s, n) => { for (let i = 0; i < (n || 12); i++) { a.car.set({ slip: s }); await wait(25); } };
    await spin(0); ok(!on(), 'grip: nothing'); await spin(0.03); ok(!on(), 'a little is normal'); await spin(0.25, 6); ok(on(), 'spinning'); await spin(0.25); ok(on(), 'still'); await spin(0, 60); ok(!on(), 'gone when they grip');
    a.car.set({ nm: 0 }); await wait(250); await spin(0.25); ok(!on(), 'not while braking or rolling'); a.car.set({ nm: 400, mph: 0 }); await wait(250); await spin(0.25); ok(!on(), 'nor standing');
    a.car.set({ mph: 20 }); await wait(250); a.car.set({ slip: 0.4 }); await wait(60); a.car.set({ slip: 0 }); await wait(300); ok(!on(), 'one odd reading is none'); await spin(0.25); ok(on(), 'again'); await wait(1800); ok(!on(), 'the car says no more: gone');
    a.car.set({ mph: 60 }); await wait(250); await spin(0.09, 40); ok(!on(), 'pulling hard, still gripping'); a.car.set({ mph: 12 }); await wait(250); await spin(0.25, 20); ok(!on(), 'three mph is no spin');
    a.car.raw(I.PT, 'ActualValueRPMWheel', { actualValueRPMWheelFLH: 65535, actualValueRPMwheelFRH: 0, actualValueRPMWheelRLH: 900, actualValueRPMWheelRRH: 'x' }); await wait(100); ok(!on(), 'no value is none'); a.close();
});

test('wheelspin with the cluster\'s light', async () => {
    const a = await app({ car: { mph: 40, rpm: 4000, nm: 400, gear: 2, dsc: [1, 1] }, sets: { animations: true } }); await wait(1100); await page(a, 1); await wait(1800); const on = () => a.said.last.includes('WHEELSPIN');
    const roll = async (s, n) => { for (let i = 0; i < (n || 12); i++) { a.car.set({ slip: s }); await wait(25); } };
    await roll(0.05, 20); ok(!on(), 'nothing while DSC rests'); await roll(0.3, 30); ok(!on(), 'the wheels alone are no light, not even before DSC has stepped in');
    a.car.set({ dsc: [3, 1] }); await roll(0, 6); ok(on(), 'on as soon as it steps in, however the wheels turn'); a.car.set({ nm: 0 }); await roll(0.05, 20); ok(on(), 'also while it takes the power away');
    a.car.set({ dsc: [1, 1], nm: 400 }); await roll(0.02, 60); ok(!on(), 'off with it'); await roll(0.3, 30); ok(!on(), 'the wheels alone no longer do');
    // DSC switched off: another number that stays
    a.car.set({ dsc: [7, 7] }); await roll(0, 260); await roll(0.3, 20); ok(!on(), 'switched off: the light stays dark, and so does the sign'); a.car.set({ dsc: [7, 3] }); await roll(0.3, 6); ok(on(), 'M Dynamic Mode steps in'); a.close();
});

test('the wheelspin sign follows DSC\'s own state, and the Check page keeps its changes', async () => {
    // opened while DSC is already at work: 32 / 32 is calm on the G80 whatever it said first
    const a = await app({ car: { mph: 30, rpm: 4000, nm: 400, gear: 2, dsc: [172, 32] }, sets: { animations: true } }); await wait(1100); await page(a, 1); await wait(1800);
    const on = () => a.said.last.includes('WHEELSPIN'), roll = async (n) => { for (let k = 0; k < n; k++) { a.car.set({ slip: 0.01 }); await wait(25); } };
    a.car.set({ dsc: [32, 32] }); await roll(20); ok(!on(), 'calm: nothing');
    a.car.set({ dsc: [172, 32] }); await roll(8); ok(on(), 'it steps in'); a.car.set({ dsc: [32, 32] }); await roll(60); ok(!on(), 'and is done');
    a.car.set({ mph: 0 }); await wait(250); a.car.set({ dsc: [172, 32] }); await roll(8); ok(!on(), 'standing with the wheels even: DSC\'s button, no sign'); a.car.set({ dsc: [32, 32] }); await roll(8);
    a.car.set({ mph: 20 }); await wait(250);
    a.visible(false); await wait(100); a.car.set({ dsc: [172, 32] }); await wait(400); a.car.set({ dsc: [32, 32] }); await wait(100); a.visible(true); await wait(300); ok(!on(), 'a step while another app was up is over');
    a.car.set({ dsc: [7, 7] }); await roll(260); a.car.set({ dsc: [172, 7] }); await roll(260); a.car.set({ dsc: [7, 7] }); await roll(60); ok(!on(), 'back from a long one to another mode\'s rest: calm at once');
    a.car.set({ dsc: [32, 32] }); await roll(20);
    a.settings(); await wait(150); await a.pick('Check page'); await wait(600); const seen = []; for (let i = 0; i < 12; i++) { seen.push(...boostPage(a)); a.hu.display.sheet.child.scroll(120); }
    ok(seen.some((x) => x.startsWith('DSC change at ')) && seen.includes('172 / 32') && seen.some((x) => /^for \d+\.\d s, 20 mph/.test(x)), 'the Check page keeps them: ' + seen.join(' | ')); a.close();
});

test('the red dials and wheelspin at the same time', async () => {
    let heat = [0, 0], i = 0, g = 0; const c = { mph: 34, rpm: 6700, nm: 640, gear: '2' };
    const a = await app({ car: c, sets: { animations: true, hpmax: '600' } }), fx = require(path.join(APP, 'effects')), hot = fx.hot, glow = fx.glow;
    fx.glow = (p, h, ...r) => { if (g++ % 2 === 0) i = 0; return glow(p, h, ...r); }; fx.hot = (p, h, ...r) => { heat[i++] = h; return hot(p, h, ...r); };
    const run = async (o, n) => { for (let k = 0; k < n; k++) { a.car.set(Object.assign({}, c, o, { mph: 34 + (k % 2) * 0.1 })); await wait(25); } }, sign = () => a.said.last.includes('WHEELSPIN');
    await wait(1100); await page(a, 1); await wait(1500); await run({ slip: 0.25 }, 50); ok(heat[0] > 0.9 && heat[1] > 0.9 && sign(), 'both show ' + heat + ' ' + sign());
    const box = a.said.boxes, find = (w) => box.find((b) => b[0] === w), s = find('WHEELSPIN'), hp = find('HP'), lb = find('LB-FT'), psi = find('PSI');
    ok(s && hp && lb && psi && s[1] > hp[2] && s[2] < lb[1] && s[4] < psi[3], 'the sign stands between the dials, over the boost');
    await run({ slip: 0.25, rpm: 4000, nm: 300 }, 80); ok(!heat[0] && !heat[1] && sign(), 'less power: the red goes, the sign stays ' + heat + ' ' + sign());
    await run({ slip: 0 }, 80); ok(heat[0] > 0.9 && !sign(), 'the tires grip: the sign goes, the red stays ' + heat + ' ' + sign()); a.close();
});

test('the car\'s paint', async () => {
    const { Pictures } = require(path.join(APP, 'pictures')), { PAINTS } = require(path.join(APP, 'colors')), { mask } = require(path.join(APP, 'paint')), BOX = require(path.join(APP, 'badge'));
    let out = {}; const p = new Pictures((i, w, h, d) => { out[i] = { w, h, d }; }, log); p.load(HMI === 8, true); p.tint(null); const plain = out;
    const spec = require(path.join(APP, 'kit', 'app-spec.json')).settings.find((s) => s.key === 'paint'); ok(spec.options.length === 24 && spec.options.every((o) => o[0] in PAINTS) && spec.default === 'black' && PAINTS.black === null, 'every name has a colour');
    Object.keys(PAINTS).filter((k) => PAINTS[k]).forEach((k) => {
        out = {}; const t0 = Date.now(); p.tint({ paint: PAINTS[k], seats: null, lights: null }); ok(Date.now() - t0 < 900, k + ' quickly');
        (HMI === 8 ? [[1, 'car8'], [3, 'car8full']] : [[4, 'car7']]).forEach(([id, file]) => {
            const a = plain[id], b = out[id], m = mask(a.w, a.h), q = BOX[file]; let body = 0, off = 0, kept = 0, clear = 0;
            for (let i = 0, n = 0; n < m.length; n++, i += 4) { const x = n % a.w, y = Math.floor(n / a.w), d = a.d[i] !== b.d[i] || a.d[i + 1] !== b.d[i + 1] || a.d[i + 2] !== b.d[i + 2]; if (b.d[i + 3] !== a.d[i + 3] || Math.max(b.d[i], b.d[i + 1], b.d[i + 2]) > b.d[i + 3]) clear++;
                if (!d) continue; if (m[n]) body++; else off++;
                const X = x / a.w, Y = y / a.h; if (q.some((r) => within(r, x, y)) || (Math.hypot((X - 0.501) * 1590, ((Y - 0.447) * 1044) * 1.5) < 34) || (Y < 0.25 && X > 0.29 && X < 0.715) || Y > 0.89) kept++; }
            ok(body > a.w * a.h * 0.25 && !off && !kept && !clear, k + ' ' + file + ' the paint alone: ' + [body, off, kept, clear]);
        });
    });
    out = {}; p.tint(null); const same = Object.keys(out).every((i) => Buffer.compare(Buffer.from(out[i].d), Buffer.from(plain[i].d)) === 0); ok(same, 'Matte Black: the photo as it is');
    p.tint({ paint: PAINTS.isle, seats: null, lights: null }); ok(Object.keys(p.src).every((k) => !p.src[k].painted === !!p.src[k].data) && !Object.keys(p.masks).length, 'a painted picture\'s original is not kept');
    const a = await app({}); await until(() => a.hu.display.gpu && a.hu.display.active('MAIN') && a.said.last.length > 5, 4000, 'drawn'); await wait(300); a.settings(); await wait(100); await a.pick('Car color'); a.hu.display._paintSheet(); const n = a.hu.display.sheetTargets; ok(n.length === 25, 'Back and 24 colours'); const q = n[1 + 6]; await poke(a, q.x + q.w / 2, q.y + q.h / 2); await wait(80); ok(a.hu.settings.get('paint') === 'isle' && a.hu.display.sheet.child, 'a tap picks it');
    a.hu.display.sheet.move(1); await a.hu.display.sheet.press(); ok(a.hu.settings.get('paint') === 'urban', 'and the controller'); a.close();
});

/* ---------------- Fuel & Air, Trips, Details ---------------- */
const FULL = { dids: ENGINE, flow: 11 };
const RUN = { mph: 54, rpm: 2700, psi: 14.2, gear: 4 };

test('engine values: scales and limits', async () => {
    const E = require(path.join(APP, 'engine')), get = (k, i, bytes) => E.read(k, E.VALUES[k].ways[i || 0], bytes);
    near(get('coolant', 0, [0x0E, 0x58]), 201.3, 0.3, 'coolant'); near(get('rail', 0, ENGINE[0x58EF]), 2901, 2, '20 MPa in psi'); near(get('timing', 0, [0xF0]), -12, 0.01, 'below zero');
    near(get('lifeF', 0, ENGINE[0x411A]), 66, 0.3, 'the second number of an answer'); near(get('oilH', 0, ENGINE[0x411A]), 96, 0.2, 'and the third'); near(get('plugs', 0, ENGINE[0x4163]), 21375, 5, 'spark plugs');
    ok(get('oilL', 0, [255]) === null && get('lambda', 0, [255, 255]) === null, 'none is none'); ok(get('coolant', 0, [0, 0]) === null && get('coolant', 0, [14]) === null && get('coolant', 0, []) === null, 'impossible and short ones too');
    ok(get('lamp', 0, [0x83, 1, 2, 3]) === 1 && get('faults', 0, [0x83, 1, 2, 3]) === 3, 'the check engine light and its count');
    const all = [].concat.apply([], Object.keys(E.VALUES).map((k) => E.VALUES[k].ways)); ok(all.every((w) => w.sid === 1 || w.sid === 0x22), 'only services that read');
    ok(!all.some((w) => (w.sid === 1 && w.data[0] === 0x52) || w.data.join() === '85,13') && !/ethanol/i.test(JSON.stringify(E)), 'no ethanol');
    E.GROUPS.forEach((g) => ok(g.list.every((k) => E.about(k)), g.name)); ok(E.TILES.length === 8, 'eight tiles');
});

test('fuel and air', async () => {
    const a = await app({ car: RUN, ecu: FULL }); await wait(150); a.car.requests = []; await page(a, 3); const v = (k) => after(a, k);
    await until(() => ['Boost', 'Boost target', 'Intake air', 'Charge air', 'High pressure fuel', 'Low pressure fuel', 'Ignition timing', 'Exhaust after cat'].every((k) => v(k) !== NONE), 4000, 'all eight ' + a.said.last);
    ok(v('Boost') === '14.2' && v('Intake air') === '89' && v('Charge air') === '100' && v('Ignition timing') === '12.0\u00b0' && v('High pressure fuel') === '2,900' && v('Low pressure fuel') === '73' && v('Boost target') === '20.0' && v('Exhaust after cat') === '1,004', 'the readings ' + a.said.last);
    await wait(1000); a.car.requests = []; a.car.asks = {}; await wait(2000); const seen = ids(a);
    ok(seen.every((x) => ['OBD 70', 'OBD 33', '4201', '4AB0', '580F', '59D4', '59FA', '58EF', '58F3', '5896'].includes(x) || (x === 'OBD 5E' && a.hu.settings.get('trips'))) && seen.length >= 8, 'only what it shows ' + seen); ok(a.car.most === 1, 'one request at a time');
    ['580F', '59FA', '5896'].forEach((x) => { const n = a.car.requests.filter((r) => ids({ car: { requests: [r] } }).includes(x)).length; ok(n >= 2, x + ' again and again ' + n); });
    ok(Object.keys(a.car.asks).every((x) => TRIP_SIGNALS.includes(x)), 'and no signals but the trip\'s ' + Object.keys(a.car.asks));
    // the line's ends: the lowest and the highest of the last two minutes
    a.car.set({ psi: -6.5 }); await wait(1300); const at = a.said.last.indexOf('Boost'), row = a.said.last.slice(at, at + 9); ok(row.includes('14.2') && row.includes('-6.5'), 'low and high ' + row);
    a.car.off = true; a.car.ecu.mode = 'none'; await until(() => v('Exhaust after cat') === NONE && v('Boost') === NONE, 15000, 'gone when the car says nothing more'); a.close();
});

test('the lines go on behind other pages and after the app is left, while the car is on', async () => {
    const a = await app({ car: RUN, ecu: FULL }), state = (n) => a.car.raw(I.COND, 'VehicleCondition', { statusConditionVehicle: n });
    const count = async (ms) => { a.car.requests = []; a.car.asks = {}; await wait(ms); return a.car.requests.length; }, line = () => ['580F', '59D4', '58EF', '5896'].filter((x) => ids(a).includes(x)).length;
    a.hu.settings.set('trips', false);
    // from the start, on Overview, before Fuel & Air was ever opened
    await wait(4500); await count(2500); ok(line() === 4 && ids(a).includes('OBD 70') && a.car.most === 1, 'asked behind Overview ' + ids(a));
    await page(a, 3); await wait(100); const low = a.said.last.indexOf('Charge air'); ok(a.said.last[low + 1] === '100', 'there at once ' + a.said.last);
    await page(a, 1); a.car.set({ psi: -6.5 }); await wait(2000); a.car.set({ psi: 14.2 }); await wait(500); await page(a, 3); await wait(200);
    const at = a.said.last.indexOf('Boost'); ok(a.said.last.slice(at, at + 9).includes('-6.5'), 'what happened behind Power is in the line ' + a.said.last.slice(at, at + 9));
    // left: it goes on, about a request a second each way, and only for this
    await page(a, 0); a.visible(false); await wait(300); a.car.set({ psi: -9 }); await wait(2500); const n1 = await count(3000);
    ok(n1 >= 3 && n1 <= 9, 'left: ' + n1 + ' requests in 3 s'); ok(Object.keys(a.car.asks).every((x) => TRIP_SIGNALS.includes(x)), 'no other signals ' + Object.keys(a.car.asks));
    a.car.set({ psi: 14.2 }); await wait(1500); a.visible(true); await page(a, 3); await wait(200);
    const at2 = a.said.last.indexOf('Boost'); ok(a.said.last.slice(at2, at2 + 9).includes('-9.0'), 'and what happened while away ' + a.said.last.slice(at2, at2 + 9));
    // the engine stopped at a light: only its speed is looked at, and the lines go on when it starts. The car switched off: nothing
    await page(a, 0); a.visible(false); a.car.set({ rpm: 0 }); await wait(4500); ok(await count(2000) === 0 && Object.keys(a.car.asks).some((x) => /EngineSpeed/.test(x)), 'auto stop: only the engine speed');
    a.car.set({ rpm: 800 }); await wait(2500); ok(await count(2500) > 0, 'on at once after it'); a.car.set({ rpm: 0 }); await wait(4500);
    state(5); await wait(1500); ok(await count(2000) === 0 && !Object.keys(a.car.asks).some((x) => /EngineSpeed/.test(x)), 'car off: nothing ' + Object.keys(a.car.asks));
    // on again
    state(10); a.car.set({ rpm: 800 }); await wait(3000); ok(await count(2500) > 0, 'and again when the engine runs'); a.close();
});

test('a new drive starts Fuel & Air fresh; leaving and a stop at a light do not', async () => {
    const a = await app({ car: RUN, ecu: FULL }), state = (n) => a.car.raw(I.COND, 'VehicleCondition', { statusConditionVehicle: n });
    const row = (k) => { const at = a.said.last.indexOf(k); return a.said.last.slice(at, at + 9); };
    await page(a, 3); await wait(300); a.car.set({ psi: -6.5 }); await wait(1500); a.car.set({ psi: 14.2 }); await wait(700); ok(row('Boost').includes('-6.5'), 'the low is in the line ' + row('Boost'));
    a.visible(false); a.car.set({ rpm: 0 }); await wait(3500); a.car.set({ rpm: 800 }); await wait(2000); a.visible(true); await wait(500); ok(row('Boost').includes('-6.5'), 'kept over leaving and a stop at a light ' + row('Boost'));
    state(5); await wait(200); state(10); await wait(2500); ok(!row('Boost').includes('-6.5') && row('Boost').includes('14.2'), 'a new drive: only its own ' + row('Boost'));
    // switched off with M Power away, on again: nothing of the drive before
    a.car.set({ psi: -9 }); await wait(1500); a.visible(false); state(5); a.car.set({ psi: 14.2 }); await wait(1500); state(10); await wait(500); a.visible(true); await wait(2000); ok(!row('Boost').includes('-9.0') && !row('Intake air').includes(undefined), 'and after being away ' + row('Boost')); a.close();
});

test('the lines run from left to right', async () => {
    const { trace } = require(path.join(APP, 'fuelair')), b = { x: 100, y: 0, w: 480, h: 100, line: 4 };
    const draw = (pts, start, now) => { const o = { x: [], dot: null, under: [] }; pts.start = start; trace({ rect() {}, line(x0, y0, x1) { o.x.push(x0, x1); }, circle(x) { o.dot = x; }, under(q) { o.under.push([q[0][0], q[q.length - 1][0]]); } }, { arc: '#ff0000' }, b, { pts, now, ms: 120000, span: 1 }); return o; };
    const some = (n, from) => { const a = []; for (let i = 0; i <= n; i++) a.push([from + i * 500, i % 7]); return a; };
    let o = draw(some(1, 1000), 1000, 1500); near(o.x[0], 100, 0.01, 'the first reading is at the left edge'); ok(o.dot < 105, 'and the newest beside it ' + o.dot);
    o = draw(some(60, 1000), 1000, 31000); near(o.x[0], 100, 0.01, 'still at the left'); near(o.dot, 100 + 473.2 / 4, 0.5, 'half a minute: a quarter of the way'); near(o.under[0][1], o.dot, 0.01, 'shaded as far as the line goes');
    o = draw(some(240, 200000), 1000, 320000); near(o.x[0], 100, 0.01, 'full: from the left edge'); near(o.dot + 6.8, 580, 0.01, 'to the right edge');
    // no reading at first, and a gap: the line starts with the first reading and does not cross the gap
    const g = [[1000, null], [1500, null]].concat(some(4, 2000), [[4500, null]], some(4, 9000)); o = draw(g, 2000, 11000); near(o.x[0], 100, 0.01, 'from its first reading'); ok(o.under.length === 2 && o.under[0][1] < o.under[1][0], 'and a gap stays empty');
    const a = await app({ car: RUN, ecu: FULL }); await page(a, 3); await wait(1500); ok(a.said.last.includes('Fuel & Air') || a.hu.display.pages.indexOf('Fuel & Air') >= 0, 'its name'); a.close();
});

test('fuel and air: metric, nothing, refused', async () => {
    let a = await app({ car: RUN, ecu: FULL, sets: { units: 'metric' } }); await page(a, 3); const v = (k, j) => a.said.last[a.said.last.indexOf(k) + 1 + (j || 0)];
    await until(() => v('Low pressure fuel') === '5.0' && v('High pressure fuel') === '200' && v('Exhaust after cat') === '540' && v('Charge air') === '38', 4000, 'metric ' + a.said.last); ok(v('High pressure fuel', 1) === 'bar' && v('Boost target', 1) === 'bar', 'its units'); a.close();
    a = await app({ nocar: true, ecu: { mode: 'none' } }); await page(a, 3); await wait(700); ok(['Boost', 'Boost target', 'Intake air', 'Exhaust after cat'].every((k) => v(k) === NONE), 'no car: nothing'); a.close();
    // a car that knows only the standard requests
    a = await app({ car: RUN, ecu: { more: { 0x0E: [0x98], 0x23: [0x4E, 0x20], 0x34: [0x80, 0, 0x80, 0] }, flow: 11 } }); await page(a, 3); await until(() => v('Ignition timing') === '12.0\u00b0' && v('High pressure fuel') === '29,010' || (v('Ignition timing') === '12.0\u00b0' && v('Intake air') === '88'), 5000, 'the standard ones instead ' + a.said.last);
    ok(v('Charge air') === NONE && v('Low pressure fuel') === NONE, 'and what it has not stays --'); await wait(1500); a.car.requests = []; await wait(1500); ok(!ids(a).some((x) => ['59D4', '58F3', '5463', '580F'].includes(x)), 'not asked for again and again ' + ids(a)); a.close();
});

test('details: everything on one page', async () => {
    const E = require(path.join(APP, 'engine')), a = await app({ car: Object.assign({}, RUN, { nm: 420, oilF: 203, litres: 41, batt: 83 }), ecu: Object.assign({}, FULL, { more: { 0x06: [0x82], 0x07: [0x7F], 0x1F: [5, 160], 0x01: [0, 7, 0xE5, 0] } }) }); a.car.ecu.delay = () => 35; a.car.ecu.dids = Object.assign({}, a.car.ecu.dids, { 0x4807: [0x15, 0x18] });
    ok(E.EVERYTHING.length === 83 && new Set(E.EVERYTHING).size === 83 && Object.keys(E.VALUES).concat(['boost', 'flow']).every((k) => E.EVERYTHING.includes(k)), 'all of them, none twice');
    const v = (k) => { const at = a.said.last.lastIndexOf(k); return at < 0 ? undefined : a.said.last[at + 1]; }, cyl = (k, n) => a.said.last[a.said.last.indexOf(k, a.said.last.indexOf('Cylinders')) + n], t0 = Date.now();
    await page(a, 6); ok(a.hu.display.pageTargets.length === 0, 'no more pages in it');
    const want = { 'Engine speed': '2,700', 'Gas pedal': '42', Torque: '310', 'Time since start': '24', 'Engine hours': '412', 'Check engine light': 'Off', 'Stored faults': '0', 'Engine oil': '203', Coolant: '201', 'Exhaust after cat': '1,004', 'Oil pressure': '60', 'Oil above minimum': '0.7', 'Oil life by hours': '71', 'Distance on this oil': '3,181',
        Tank: '10.8', 'High pressure target': '2,920', 'Fuel use now': '2.9', 'Fuel quality': '97', 'Boost target': '20.0', 'Air flow': '22.8', 'Wastegate open': '25', 'Ignition timing': '12.0\u00b0', 'Knock pull-back': '-0.8\u00b0', 'Knock right now': 'No', 'Intake cam': '118.3\u00b0', 'Intake valve lift': '6.12', Mixture: '0.92', 'Fuel trim, short': '1.6', 'Battery charge': '83', 'Spark plugs, left': '21,375' };
    await until(() => Object.keys(want).every((k) => v(k) === want[k]) && cyl('Timing', 6) === '-1.5\u00b0' && cyl('Misfires', 3) === '3' && cyl('Roughness', 2) === '-0.9', 9000, 'all of it ' + Object.keys(want).filter((k) => v(k) !== want[k]).map((k) => k + ' ' + v(k)));
    ok(!a.said.last.includes('Transmission') && !ids(a).some((x) => x.includes('4650')) && !a.car.requests.some((r) => r.target === 0x18), 'a manual: no gearbox temperature, and none asked for'); ok(Date.now() - t0 < 8000, 'the whole page within eight seconds ' + (Date.now() - t0));
    ok(!ids(a).some((x) => ['5891', '4402', '4300', '5817', '583B', '56F0'].includes(x)), 'what the car sends by itself is not asked for');
    // from then on: what moves every few seconds, the rest now and then, and nothing goes back to --
    const full = a.said.last.filter((x) => x === NONE).length; let gone = 0; a.car.requests = [];
    for (let i = 0; i < 40; i++) { await wait(250); if (a.said.last.filter((x) => x === NONE).length > full) gone++; }
    const n = (x) => a.car.requests.filter((r) => (r.data.map((b) => ('0' + b.toString(16)).slice(-2)).join('').match(/..../g) || []).includes(x)).length;
    ok(!gone, 'nothing drops out ' + gone); ok(n('5814') >= 3 && n('58ef') >= 3 && n('583d') <= 1 && n('411a') <= 1, 'the pedal often, the hours rarely ' + [n('5814'), n('58ef'), n('583d'), n('411a')]);
    ok(a.car.most === 1, 'one request at a time'); ok(!a.said.last.join().match(/ethanol/i), 'no ethanol');
    // the engine computer stops answering: a snapshot of what it said last stays, also after another page
    a.car.ecu.mode = 'none'; const shot = Object.keys(want).map((k) => v(k)); await wait(14000); ok(String(Object.keys(want).map((k) => v(k))) === String(shot) && v('Boost') === '14.2', 'each keeps its last reading ' + v('Boost') + Object.keys(want).filter((k, i) => v(k) !== shot[i]).map((k) => k + ' ' + v(k)));
    await page(a, 5); await page(a, 6); await wait(200); ok(v('Engine hours') === '412' && v('Gas pedal') === '42', 'and is there at once the next time'); a.car.ecu.mode = 'ok';
    await page(a, 1); await wait(300); a.car.requests = []; await wait(900); ok(a.car.requests.every(behind), 'on Power only the boost and the lines ' + ids(a)); a.close();
});

test('details is filled in slowly from the start, behind any page', async () => {
    const a = await app({ car: Object.assign({}, RUN, { nm: 420, oilF: 203, litres: 41, batt: 83 }), ecu: Object.assign({}, FULL, { more: { 0x06: [0x82], 0x07: [0x7F], 0x1F: [5, 160], 0x01: [0, 7, 0xE5, 0] } }) }); a.car.ecu.delay = () => 35;
    const extra = () => a.car.requests.filter((r) => ofFill(r) && !ofLines(r) && !(r.sid === 1 && [0x70, 0x33].includes(r.data[0]))).length;
    await wait(3500); ok(extra() === 0, 'nothing of it in the first seconds ' + extra());
    await wait(6500); a.car.requests = []; await wait(10000); near(extra(), 10, 2, 'then one a second'); ok(a.car.requests.length <= 52, 'in all ' + a.car.requests.length);
    // Power and Fuel & Air go on with it, the Timer does not
    await page(a, 1); await wait(300); a.car.requests = []; await wait(5000); near(extra(), 5, 2, 'behind Power'); await page(a, 3); a.car.requests = []; await wait(5000); near(extra(), 5, 2, 'and Fuel & Air');
    await page(a, 5); await wait(300); a.car.requests = []; await wait(3000); ok(extra() === 0, 'not on Timer');
    ok(a.car.most === 1, 'one request at a time');
    // left, or the engine off: none of it
    await page(a, 0); await wait(6000); a.visible(false); await wait(300); a.car.requests = []; await wait(4000); ok(extra() === 0, 'not after M Power is left ' + extra());
    a.visible(true); a.car.set({ rpm: 0 }); await wait(4500); a.car.requests = []; await wait(4000); ok(extra() === 0, 'nor with the engine off ' + ids(a)); a.close();
});

test('details opens filled in after a while on another page', async () => {
    const a = await app({ car: Object.assign({}, RUN, { nm: 420, oilF: 203, litres: 41, batt: 83 }), ecu: Object.assign({}, FULL, { more: { 0x06: [0x82], 0x07: [0x7F], 0x1F: [5, 160], 0x01: [0, 7, 0xE5, 0] } }) }); a.car.ecu.delay = () => 35;
    const extra = () => a.car.requests.filter((r) => ofFill(r) && !ofLines(r) && !(r.sid === 1 && [0x70, 0x33].includes(r.data[0]))).length, v = (k) => { const at = a.said.last.lastIndexOf(k); return at < 0 ? undefined : a.said.last[at + 1]; };
    // all there: one every two seconds
    await wait(85000); ok(a.car.most === 1, 'one request at a time'); a.car.requests = []; await wait(10000); near(extra(), 5, 2, 'then one every two seconds');
    // the page opens with its numbers, before the engine computer has said anything more
    a.car.ecu.mode = 'none'; await page(a, 6); await wait(250);
    const want = { 'Gas pedal': '42', 'Time since start': '24', 'Engine hours': '412', 'Stored faults': '0', 'Oil pressure': '60', 'Oil life by hours': '71', 'High pressure target': '2,920', 'Fuel quality': '97', 'Wastegate open': '25', 'Intake valve lift': '6.12', Mixture: '0.92', 'Spark plugs, left': '21,375', 'Engine oil': '203' };
    ok(Object.keys(want).every((k) => v(k) === want[k]), 'filled ' + Object.keys(want).filter((k) => v(k) !== want[k]).map((k) => k + ' ' + v(k))); a.close();
});

test('details filled in on a car that takes one identifier at a time: oil pressure too, and again on a new drive', async () => {
    const { Boost } = require(path.join(APP, 'boost')), E = require(path.join(APP, 'engine')), K = require(path.join(APP, 'kit', 'steady')), T = (x) => x.vals;
    const asked = [], b = new Boost({ physical: (who, sid, data) => { asked.push(sid === 0x22 ? data.map((y) => ('0' + y.toString(16)).slice(-2)).join('').toUpperCase() : 'OBD'); return Promise.resolve(sid === 0x22 && data.length === 2 && ENGINE[data[0] * 256 + data[1]] ? [0x62].concat(data, ENGINE[data[0] * 256 + data[1]]) : [0x7F, sid, 0x31]); } }, log);
    const list = E.wanted(E.EVERYTHING.filter((k) => k !== 'boost' && k !== 'flow')); b.many = 1; b.manyT = 1e15;
    for (let i = 0; i < 400 && list.some((k) => !T(b)[k] || T(b)[k].asked === -1e12); i++) await b._askFill(list);
    const at = asked.indexOf('4436'); ok(at >= 0 && asked[at + 1] === '4201', 'the outside air right after the oil pressure ' + asked.slice(at, at + 3)); const t = K.steady(); ok(b.vals.oilP.v !== null && b.vals.ambient.v !== null, 'both there');
    ok(b.fillDue - t > 1500, 'all asked: the slow pace ' + (b.fillDue - t)); b.forget(); await wait(5); await b._askFill(list); near(b.fillDue - K.steady(), 1000, 50, 'a new drive: the first pace again');
});

test('a value and its target are read equally often', async () => {
    const { VALUES } = require(path.join(APP, 'engine'));
    [['rail', 'railTo'], ['inIs', 'inTo'], ['exIs', 'exTo'], ['lift', 'liftTo'], ['lambda', 'lambdaTo'], ['gate', 'gateD']].forEach(([a, b]) => ok(VALUES[a].every === 2000 && VALUES[b].every === 2000, a + ' and ' + b + ' ' + VALUES[a].every + ' ' + VALUES[b].every));
});

test('details: the oil level from the car where the engine computer has none', async () => {
    const dids = Object.assign({}, ENGINE, { 0x5811: [255], 0x442F: [255] }), a = await app({ car: Object.assign({}, RUN, { dip: 'MOTOROELSTAND_3_4' }), ecu: { dids, flow: 11 } }), v = () => after(a, 'Oil above minimum');
    await wait(150); await page(a, 6); await until(() => v() === '75% est.', 5000, 'by name ' + v());
    a.car.set({ dip: 13 }); await until(() => v() === 'OK', 3000, 'by number ' + v());
    ok(a.hu.display && !a.car.requests.some((r) => r.sid !== 1 && r.sid !== 0x22 && r.sid !== 0x09), 'read only');
    const E = require(path.join(APP, 'engine')), L = (n) => E.read('oilL', E.VALUES.oilL.ways[0], [n]); ok(L(253) === null && L(255) === null && L(66) !== null, '253 and 255 are no amount'); a.close();
    const b = await app({ car: Object.assign({}, RUN, { dip: 15 }), ecu: { dids, flow: 11 } }); await wait(150); await page(b, 6); await wait(2500); ok(after(b, 'Oil above minimum') === NONE, 'none is none'); b.close();
});

test('details: battery and alternator, where the engine computer refuses the usual identifiers', async () => {
    const dids = Object.assign({}, ENGINE, { 0x597F: [0x09, 0xF6], 0x589F: [100], 0x598A: [1, 184] }); [0x5852, 0x5854, 0x4604].forEach((x) => delete dids[x]);
    const a = await app({ car: RUN, ecu: { dids, flow: 11 } }); await wait(150); await page(a, 6); const v = (k) => after(a, k);
    await until(() => v('Battery current') === '4' && v('Battery temperature') === '81' && v('Alternator') === '55', 15000, 'the second ways ' + [v('Battery current'), v('Battery temperature'), v('Alternator')]);
    ok(!a.car.requests.some((r) => r.sid !== 1 && r.sid !== 0x22 && r.sid !== 0x09), 'read only'); a.close();
    const E = require(path.join(APP, 'engine')), R = (k, i, b) => E.read(k, E.VALUES[k].ways[i], b);
    ok(R('amps', 2, [0, 0]) === null && R('amps', 2, [255, 255]) === null && R('amps', 3, [0, 0]) === null && R('batT', 2, [0]) === null && R('batT', 2, [255]) === null && R('alt', 1, [255, 255]) === null && R('alt', 1, [0, 0]) === 0, 'empty answers are no reading');
});

test('details: battery current and temperature from the battery sensor', async () => {
    const dids = Object.assign({}, ENGINE, { 0x40C6: [0x33, 0xEF, 0x00, 0x2C, 0x09, 0x01] }); [0x5852, 0x5854].forEach((x) => delete dids[x]);
    const a = await app({ car: RUN, ecu: { dids, flow: 11 } }); await wait(150); await page(a, 6); const v = (k) => after(a, k);
    await until(() => v('Battery current') === '2' && v('Battery temperature') === '48', 15000, 'as an M3 said it ' + [v('Battery current'), v('Battery temperature')]);
    ok(!a.car.requests.some((r) => r.sid !== 1 && r.sid !== 0x22 && r.sid !== 0x09), 'read only'); a.close();
    const E = require(path.join(APP, 'engine')), R = (k, b) => E.read(k, E.VALUES[k].ways[0], b);
    near(R('amps', [0x38, 0x9A, 0xFF, 0x34, 8, 1]), -10.2, 0.01, 'charging'); ok(Math.round(R('batT', [0x33, 0xEF, 0, 0, 0xF6, 1])) === 14, 'below freezing');
    ok(['amps', 'batT'].every((k) => R(k, [0x33, 0xEF, 0, 0x2C, 9, 0]) === null && R(k, [0x33, 0xEF, 0, 0x2C, 9]) === null), 'not valid or cut short: no reading');
});

test('check page: the engine computer\'s answers as they come', async () => {
    const dids = Object.assign({}, ENGINE, { 0x411A: [0x40, 0x00, 0xFF, 0x00, 0x00, 0x1A, 0x5E, 0x00], 0x5451: [0x00, 0x00, 0x26, 0xB4], 0x40C6: [0x33, 0xEF, 0x00, 0x2C, 0x09, 0x01] }); delete dids[0x4604];
    const a = await app({ car: RUN, ecu: { dids, flow: 11 } }); await wait(200); a.settings(); await wait(100); await a.pick('Check page'); await wait(300);
    const asked = () => ids(a).includes('40C6'); ok(!asked(), 'not before its part is open');
    a.hu.display._paintSheet(); await a.hu.display.sheetTargets[4].act(); const now = () => a.said.now.concat(a.said.last);
    await until(() => now().includes('refused, code 31') && now().includes('32 %') && now().includes('128 %, not possible') && now().includes('40 00 FF 00 00 1A 5E 00') && now().includes('00 00 26 B4') && now().includes('2 A'), 9000, 'the answers ' + now());
    ok(a.car.most === 1 && a.car.requests.every((r) => r.sid === 1 || r.sid === 0x22 || r.sid === 0x09), 'read only, one at a time');
    a.hu.display.closeSheet(); await wait(1500); a.car.requests = []; await wait(1500); ok(!asked(), 'and not after'); a.close();
});

test('several values in one request, as many as the car takes', async () => {
    const go = async (many, then) => { const a = await app({ car: RUN, ecu: Object.assign({}, FULL, { many }) }); a.car.ecu.delay = () => 60; await page(a, 3); const v = (k) => after(a, k), all = () => v('Intake air') === '89' && v('Charge air') === '100' && v('Ignition timing') === '12.0\u00b0' && v('High pressure fuel') === '2,900' && v('Low pressure fuel') === '73' && v('Exhaust after cat') === '1,004';
        await until(all, 5000, 'there ' + a.said.last); await wait(5000); a.car.requests = []; let bad = 0; for (let i = 0; i < 16; i++) { await wait(250); if (!all()) bad++; } ok(!bad && a.car.most === 1, many + ' at most: right, one at a time, none drops out ' + bad); then(a.car.requests.filter((r) => r.sid === 0x22).map((r) => r.data.length / 2)); a.close(); };
    await go(8, (n) => ok(n.length && Math.max(...n) === 6, 'six together ' + n)); await go(3, (n) => ok(Math.max(...n) === 3, 'three ' + n)); await go(1, (n) => ok(Math.max(...n) === 1, 'one ' + n)); await go(0, (n) => ok(Math.max(...n) === 1, 'no answer to several: one ' + n));
});

test('several values in one request: one that falls silent, a bad moment', async () => {
    const a = await app({ car: RUN, ecu: FULL }); a.car.ecu.delay = () => 30; await page(a, 6); await wait(7000); const ask = a.car._request.bind(a.car), most = () => Math.max(0, ...a.car.requests.filter((r) => r.sid === 0x22).map((r) => r.data.length / 2)); ok(most() === 6, 'six together ' + most());
    // whatever holds this one stays without an answer: it is left out, the others go on together
    const holds = (d) => { for (let i = 0; i + 1 < d.length; i += 2) if (d[i] === 0x58 && d[i + 1] === 0x90) return true; return false; };
    a.car._request = (q) => { const d = Array.prototype.slice.call(q.udsData); if (q.serviceID === 0x22 && holds(d)) { a.car.requests.push({ t: Date.now(), sid: 0x22, data: d }); return Promise.resolve({ result: 'NO_ERROR' }); } return ask(q); };
    await wait(12000); a.car.requests = []; await wait(4000); ok(most() === 6, 'still six ' + most()); ok(a.car.most === 1, 'one at a time');
    // nothing at all for a few seconds: together again soon after
    a.car._request = (q) => { a.car.requests.push({ t: Date.now(), sid: q.serviceID, data: Array.prototype.slice.call(q.udsData) }); return Promise.resolve({ result: 'NO_ERROR' }); }; await wait(6000); a.car._request = ask; await wait(9000); a.car.requests = []; await wait(3000); ok(most() === 6, 'six again after a bad moment ' + most()); a.close();
});

test('the boost target', async () => {
    const tile = (a) => after(a, 'Boost target'), T = 0x4AB0, kpa = (n) => { const x = Math.round(n * 10 / 0.0390625); return [x >> 8, x & 255]; };
    const go = async (ecu) => { const a = await app({ car: Object.assign({}, RUN, { psi: -1.9 }), ecu: Object.assign({}, FULL, ecu, { dids: Object.assign({}, FULL.dids, ecu.dids) }) }); await page(a, 3); return a; };
    const pull = async (a) => { for (let i = 0; i < 60; i++) { a.car.set({ psi: 4 + i * 0.2 }); await wait(50); } };
    // the standard request tells it with the pressure: below the outside air off the gas, and no request of its own
    let a = await go({ aim: 99 - 10 }); await until(() => tile(a) === '-1.5', 3000, 'below the outside air ' + a.said.last); a.car.ecu.aim = 99 + 140; await until(() => tile(a) === '20.3', 1500, 'and at once with the boost'); a.car.requests = []; await wait(1500); ok(!ids(a).includes('4AB0'), 'not asked for by itself'); a.close();
    // one that stays at the outside air's pressure while boost builds is no target: BMW's own is
    a = await go({ aim: 99, dids: { [T]: kpa(99 + 124.1) } }); await until(() => tile(a) === '0.0', 3000, 'at first ' + tile(a)); await pull(a); await until(() => tile(a) === '18.0', 3000, 'the other one ' + tile(a)); a.close();
    // neither moves: no number at all
    a = await go({ aim: null, dids: { [T]: kpa(99) } }); await until(() => tile(a) === '0.0', 3000, 'at first'); for (let i = 0; i < 6 && tile(a) !== NONE; i++) await pull(a); ok(tile(a) === NONE, 'never a zero that means nothing ' + tile(a)); a.close();
});

test('details: a V8, nothing, refused', async () => {
    let a = await app({ car: RUN, carOpts: { manual: false }, sets: { model: 'f90', gearbox: 'A' }, ecu: FULL }); const cyl = (k) => { const w = a.said.last, at = w.indexOf(k, w.indexOf('Cylinders')); return w.slice(at + 1, at + 7); };
    await page(a, 6); await until(() => /\u00b0$/.test(cyl('Timing')[3]) && ![undefined, NONE].includes(cyl('Misfires')[0]), 7000, 'its table'); ok(cyl('Timing').slice(0, 4).every((x) => /\u00b0$/.test(x)) && cyl('Timing')[4] === 'Misfires', 'four cylinders in each of a V8\'s two ' + cyl('Timing')); a.close();
    a = await app({ nocar: true, ecu: { mode: 'refuse' } }); await page(a, 6); await wait(1500); ok(!a.said.last.slice(a.said.last.indexOf('Engine')).some((x) => /^-?\d/.test(x) && !/^[1-6]$/.test(x)), 'nothing made up ' + a.said.last);
    await wait(6500); a.car.requests = []; await wait(1200); ok(a.car.requests.length < 14, 'and a car that refuses is left alone ' + a.car.requests.length); a.close();
    // no answer at all: fewer and fewer requests
    a = await app({ nocar: true, ecu: { mode: 'none' } }); await page(a, 6); await wait(3000); a.car.requests = []; await wait(2500); ok(a.car.requests.length <= 3 && a.car.most === 1, 'no answers: few requests ' + a.car.requests.length); a.close();
});

test('the trip computer', async () => {
    const { Trips, END_MS, dayKey } = require(path.join(APP, 'trips')), T0 = new Date(2026, 5, 10, 12).getTime(), D = 86400000;
    const drive = (tc, at, min, mph, gph, on) => { for (let s = 0; s <= min * 60; s++) tc.feed(at + s * 1000, { mph, gph, running: on !== false }); return at + min * 60000; };
    const tc = new Trips(null); tc.price = 4; let t = drive(tc, T0, 10, 60, 3), v = tc.view(t);
    near(v.cur.mi, 10, 0.02, 'ten miles'); near(v.cur.gal, 0.5, 0.002, 'half a gallon'); near(v.cur.mpg, 20, 0.05, 'twenty mpg'); near(v.cur.cost, 2, 0.01, 'two dollars'); near(v.cur.speed, 60, 0.1, 'its speed'); ok(v.cur.top === 60 && v.cur.idleMs === 0, 'top, standing');
    t = drive(tc, t, 5, 0, 0.6); near(tc.view(t).cur.idleMs, 300000, 1000, 'standing'); near(tc.view(t).cur.speed, 60, 0.2, 'the average is of driving');
    // a stop for gas: the same trip; the gap itself is not counted
    t += 8 * 60000; t = drive(tc, t, 10, 60, 3); near(tc.view(t).cur.mi, 20, 0.05, 'the same trip after a stop'); ok(tc.list.length === 0, 'none over');
    for (let s = 0; s < 700; s++) tc.feed(t + s * 1000, { mph: 0, gph: 0, running: false }); ok(tc.cur === null && tc.list.length === 1, 'over ten minutes after'); near(tc.view(t).last[0].mi, 20, 0.05, 'and kept');
    tc.price = 5; near(tc.view(t).last[0].cost, 1.05 * 4, 0.02, 'at the price it was driven with'); v = tc.view(T0 + D); ok(v.totals[0].n === 0 && v.totals[0].mpg === null, 'nothing the next day'); near(v.totals[1].mi, 20, 0.05, 'in the week'); near(v.totals[3].cost, 4.2, 0.02, 'and in all');
    // fuel not known for a while: the average is of the miles it was known for
    const b = new Trips(null); t = drive(b, T0, 10, 60, 3); t = drive(b, t + 1000, 10, 60, null); v = b.view(t); near(v.cur.mpg, 20, 0.1, 'average'); near(v.cur.dark, 10, 0.1, 'without fuel'); ok(v.cur.cost === null && v.totals[0].cost === null, 'no price, no cost');
    // kept over a restart, on another day over; six trips: five kept, all counted; days of long ago are dropped
    const c = new Trips(JSON.parse(JSON.stringify(b))); c.feed(t + 2 * D, { mph: 0, gph: null, running: false }); near(c.view(t + 2 * D).last[0].mi, 20, 0.1, 'over after a restart'); ok(c.cur === null, 'and none new');
    for (let i = 0; i < 6; i++) { drive(c, T0 + (40 + i) * D, 1, 60, 3); c.finish(); } v = c.view(T0 + 45 * D); ok(c.list.length === 5 && v.totals[3].n === 7 && v.totals[2].n === 6, 'five, all of them in the total, and an old one not in the 30 days ' + v.totals[3].n);
    for (let i = 0; i < 40; i++) { drive(c, T0 + (50 + i) * D, 1, 60, 3); c.finish(); } ok(Object.keys(c.days).length === 31 && !c.days[dayKey(T0)], 'never more than 31 days'); near(c.view(T0 + 89 * D).totals[2].mi, 30, 0.1, 'thirty days');
    // one drive with the clock years ahead takes nothing away; a day with 23 hours is one day
    drive(c, T0 + 5000 * D, 5, 60, 3); c.finish(); near(c.view(T0 + 89 * D).totals[1].mi, 7, 0.1, 'the clock was wrong once: the week is still there'); near(c.view(T0 + 89 * D).totals[2].mi, 29, 1.1, 'and the month');
    { const s = new Trips(null), at = (d, h, m) => new Date(2026, 2, d, h, m || 0).getTime(); for (let i = 1; i <= 9; i++) { drive(s, at(i, 12), 1, 60, 3); s.finish(); } ok(s.view(at(9, 0, 30)).totals[1].n === 7 && s.view(at(9, 23, 30)).totals[1].n === 7, 'seven days are seven, also when the clocks change'); }
    // short hops, clock set back, junk
    const e = new Trips(null); drive(e, T0, 0.02, 0, 0.5); e.finish(); ok(e.list.length === 0, 'started and stopped is no trip'); drive(e, T0, 5, 30, 1); e.feed(T0 - D, { mph: 30, gph: 1, running: true }); ok(e.list.length === 1 && e.cur.mi === 0, 'a clock from yesterday: a new one'); ok(END_MS === 600000, 'ten minutes');
    [null, 5, 'x', [], { cur: 5, trips: 7, days: 'x', all: [] }, { cur: { start: 'a' }, trips: [null, { mi: -1 }], days: { x: 1, '2026-06-10': { mi: 'z' } }, all: { mi: NaN } }].forEach((j) => { const x = new Trips(j).view(T0); ok(x.cur === null && !x.last.length && x.totals.every((q) => q.mi === 0 && q.cost === null), 'junk is nothing ' + JSON.stringify(j)); });
});

test('the fuel signal learns its step', async () => {
    const { Flow } = require(path.join(APP, 'trips')), f = new Flow(null); let raw = 65000, t = 1e6, on = 0;
    for (let i = 0; i < 40; i++) { const lph = 8 + 4 * Math.sin(i / 5); raw = (raw + lph / 0.0036) % 65536; t += 1000; f.feed(Math.floor(raw), t); if (f.learn(lph * (1 + 0.03 * Math.sin(i)), t)) on++; if (i < 8) ok(f.lph(t) === null, 'not yet'); }
    ok(on >= 1, 'learned'); near(f.k, 0.0036, 0.0001, 'its step'); near(f.lph(t), 8 + 4 * Math.sin(39 / 5), 0.3, 'and from then on by itself'); ok(f.lph(t + 5000) === null, 'old: none');
    const g = new Flow('x'); for (let i = 0; i < 60; i++) { t += 1000; g.feed((i * 7919) % 65536, t); g.learn(1 + (i * 37) % 29, t); } ok(g.k === null, 'one that does not go with it is never used'); g.feed(65535, t + 1000); g.feed(null, t + 2000); ok(g.last.raw !== 65535, 'none is none');
});

test('trips are recorded', async () => {
    const fs = require('fs'), a = await app({ car: Object.assign({}, RUN, { mph: 60, using: 12 }), ecu: { flow: 12 }, sets: { price: '400' } }), file = path.join(a.tmp, 'trips.json');
    await wait(1500); await page(a, 4); await until(() => Number(after(a, 'Distance')) >= 0.1, 9000, 'it counts ' + a.said.last); ok(a.said.last.includes('THIS TRIP') && after(a, 'Top speed') === '60', 'this trip');
    // until the step of the fuel signal is known the engine computer is asked, once a second
    const fuel = () => a.car.requests.filter((r) => !behind(r)).length;
    { let quiet = 0; await until(() => { const n = fuel(); a.car.requests = []; quiet = n ? Date.now() : quiet; return Date.now() - quiet > 1500; }, 16000, 'learned'); }
    a.car.requests = []; await wait(1500); ok(!fuel(), 'the car\'s own fuel signal is enough: the engine computer is left alone ' + ids(a));
    // another app on the screen: once a second, and still nothing of the engine computer
    a.visible(false); a.car.asks = {}; await wait(3000); ok(Object.keys(a.car.asks).every((x) => TRIP_SIGNALS.includes(x)) && a.car.asks[TRIP_SIGNALS[0]] >= 2 && a.car.asks[TRIP_SIGNALS[0]] <= 4 && !fuel(), 'hidden ' + JSON.stringify(a.car.asks));
    // switched off: nothing more is asked, and it is saved
    a.car.raw(I.COND, 'VehicleCondition', { statusConditionVehicle: 12 }); await wait(100); a.car.requests = []; a.car.asks = {}; await wait(1600); ok(!Object.keys(a.car.asks).length && !a.car.requests.length, 'the car is off: nothing is asked ' + JSON.stringify(a.car.asks));
    const kept = JSON.parse(fs.readFileSync(file, 'utf8')); ok(kept.cur.mi > 0.2 && kept.cur.gal > 0.01 && kept.step > 0.0033 && kept.step < 0.0039, 'saved ' + JSON.stringify(kept.cur) + kept.step); near(kept.cur.fmi / kept.cur.gal, 60 / (12 * 0.264172), 1.5, 'its mpg'); a.close();
    const b = await app({ car: Object.assign({}, RUN, { mph: 0 }), trips: kept, sets: { price: '400' } }); await page(b, 4); await wait(200); ok(Number(after(b, 'Distance')) >= 0.2 && b.said.last.includes('$'), 'there again after a restart ' + b.said.last.slice(0, 20)); b.hu.settings.set('trips', false); await wait(200); ok(b.said.last.includes('LAST TRIP') && JSON.parse(fs.readFileSync(path.join(b.tmp, 'trips.json'), 'utf8')).trips.length === 1, 'recording switched off ends it, and it is kept'); b.close();
});

test('left: only trips go on, and nothing once the car is off', async () => {
    const fs = require('fs'), a = await app({ car: Object.assign({}, RUN, { mph: 60, using: 12 }), ecu: { flow: 12 } }), file = path.join(a.tmp, 'trips.json');
    await wait(1500); a.visible(false); ok(fs.existsSync(file), 'saved on leaving'); await wait(300);
    a.car.set({ gLong: 0.6, gLat: 0, nm: 500, rpm: 5000, oilF: 70 }); await wait(1200); a.car.set({ gLong: 0, nm: 20, rpm: 800 }); await wait(300);
    a.car.asks = {}; a.car.requests = []; await wait(2500);
    ok(a.car.asks[TRIP_SIGNALS[0]] >= 2 && Object.keys(a.car.asks).every((x) => TRIP_SIGNALS.includes(x)), 'only what a trip is made of ' + JSON.stringify(a.car.asks));
    // an auto stop at a light is not the car off
    a.car.set({ rpm: 0, mph: 0 }); await wait(4000); a.car.asks = {}; await wait(1600); ok(a.car.asks[TRIP_SIGNALS[0]] >= 1, 'stopped at a light: the trip goes on');
    a.car.raw(I.COND, 'VehicleCondition', { statusConditionVehicle: 12 }); await wait(400); a.car.asks = {}; a.car.requests = []; await wait(1600);
    ok(!Object.keys(a.car.asks).length && !a.car.requests.length, 'the car is off: nothing is asked ' + JSON.stringify(a.car.asks));
    a.visible(true); await page(a, 2); await wait(300);
    ok(a.said.last.includes('Highest G') && !a.said.last.includes('0.60'), 'no g-force high from while it was left: ' + a.said.last);
    a.close();
});

test('back in M Power after another DSC mode was picked: the wheelspin sign is right', async () => {
    const a = await app({ car: { mph: 40, rpm: 4000, nm: 400, gear: 2, dsc: [1, 1] }, sets: { animations: true } }); await wait(1100); await page(a, 1); await wait(1800);
    const on = () => a.said.last.includes('WHEELSPIN'), roll = async (n) => { for (let k = 0; k < n; k++) { a.car.set({ slip: 0.05 }); await wait(25); } };
    await roll(20); a.car.set({ dsc: [3, 1] }); await roll(12); ok(on(), 'DSC steps in'); a.car.set({ dsc: [1, 1] });
    a.visible(false); await wait(200); a.car.set({ dsc: [7, 7] }); await wait(5600); a.visible(true); await wait(500); a.car.set({ nm: 400, rpm: 4000 }); await roll(20); ok(!on(), 'the new mode is no wheelspin');
    a.car.set({ dsc: [3, 7] }); await roll(12); ok(on(), 'it steps in'); a.car.set({ dsc: [7, 7] }); await roll(110); ok(!on(), 'and is done'); a.close();
});

test('an engine computer without a boost pressure: the fuel use keeps its pace', async () => {
    const a = await app({ car: Object.assign({}, RUN, { using: 12 }), ecu: { flow: 12, pids: [0x33], dids: {} } }); await wait(6000); a.car.requests = []; await wait(6000);
    const n = a.car.requests.filter((r) => r.sid === 1 && r.data[0] === 0x5E).length; ok(n >= 9, 'asked for twice a second: ' + n + ' in 6 s'); ok(a.car.most === 1, 'one at a time'); a.close();
});

test('needs: a quicker pace starts at once', async () => {
    const { Boost } = require(path.join(APP, 'boost')); const b = new Boost({}, log, () => {}); let woke = 0;
    const o = { pressure: 1000, list: ['rail'], rest: 1000 }; b.needs(o); b.wakeUp = () => { woke++; };
    b.needs(Object.assign({}, o)); ok(woke === 0, 'nothing new'); b.needs(Object.assign({}, o, { pressure: true })); ok(woke === 1, 'the pressure'); b.needs({ pressure: true, list: ['rail'], rest: 0 }); ok(woke === 2, 'the list');
});

test('Engine values: old answers are marked', async () => {
    const a = await app({ car: RUN, ecu: { dids: Object.assign({}, ENGINE) } }); await wait(300); a.settings(); await wait(100); await a.pick('Check page'); await wait(300);
    const words = () => boostPage(a); words(); await a.hu.display.sheetTargets[4].act(); await wait(100);        // (Back, then the four parts)
    await until(() => words().includes('Car sends') && !words().includes('not asked yet'), 6000, 'all answered'); ok(!words().some((w) => /\(old\)/.test(w)), 'none is old');
    a.car.ecu.mode = 'none'; await wait(12500); const w = words(), rows = w.filter((x) => /^[0-9A-F]{2}( [0-9A-F]{2})*  |^refused/.test(x)); ok(rows.length >= 10 && rows.every((x) => /\(old\)$/.test(x)), 'silent for 12 s: all are ' + w); a.close();
});

test('trips: the fuel signal missing, recording off, demo, a file that is junk', async () => {
    const fs = require('fs');
    // no fuel signal: the engine computer is asked once a second, never on Power
    let a = await app({ car: RUN, ecu: { flow: 12 } }); await wait(1500); a.visible(false); await wait(200); a.car.requests = []; await wait(3000); const rest = a.car.requests.filter((r) => !behind(r)); near(rest.length, 3, 1, 'once a second'); ok(rest.every((r) => r.data.join() === '94'), 'the fuel use ' + ids(a));
    a.visible(true); await page(a, 1); await wait(300); a.car.requests = []; await wait(1500); ok(a.car.requests.every(behind), 'nothing but boost and the lines on Power ' + ids(a)); a.car.raw(I.COND, 'VehicleCondition', { statusConditionVehicle: 2 }); a.visible(false); await wait(100); a.car.requests = []; a.car.asks = {}; await wait(1500); ok(!a.car.requests.length && !Object.keys(a.car.asks).length, 'parked: nothing'); a.close();
    a = await app({ car: RUN, ecu: { flow: 12 }, sets: { trips: false } }); await page(a, 4); await wait(1300); ok(a.said.last.includes('Recording is off. Turn it on in Settings.') && after(a, 'Distance') === NONE, 'off ' + a.said.last); a.visible(false); await wait(100); a.car.requests = []; a.car.asks = {}; await wait(1300); ok(a.car.requests.every(behind) && idle(a), 'and nothing is asked but for the lines'); ok(!fs.existsSync(path.join(a.tmp, 'trips.json')), 'nor written'); a.close();
    a = await app({ car: RUN, sets: { demo: true } }); for (const i of [3, 4, 5, 6, 7, 8]) { await page(a, i); await wait(200); ok(a.said.last.includes('DEMO'), 'DEMO on ' + i); } ok(!Object.keys(a.car.asks).length && !a.car.requests.length, 'and the car is asked nothing'); await wait(1200); ok(!fs.existsSync(path.join(a.tmp, 'trips.json')), 'a made-up drive is not recorded'); a.close();
    // a disk that cannot be read for a moment: the file is left alone
    { const fs = require('fs'), { Store } = require(path.join(APP, 'trips')), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mp')), f = path.join(dir, 'trips.json'), read = fs.readFileSync, said = []; fs.writeFileSync(f, '{"v":1,"trips":[],"days":{},"all":{"n":3,"mi":50}}');
        fs.readFileSync = function (p) { if (p === f) { const e = new Error('EIO'); e.code = 'EIO'; throw e; } return read.apply(this, arguments); }; let s; try { s = new Store(dir, { warn: (x) => said.push(x) }); } finally { fs.readFileSync = read; }
        s.trips.feed(1e12, { mph: 50, gph: 2, running: true }); s.save(1e9, true); ok(JSON.parse(fs.readFileSync(f, 'utf8')).all.mi === 50 && said.length === 1, 'not written over'); ok(new Store(dir, { warn() {} }).trips.all.mi === 50, 'and there at the next start'); }
    a = await app({ car: RUN, trips: '{ half a file' }); await page(a, 4); await wait(200); ok(a.said.last.includes('TOTALS'), 'junk: an empty start'); ok(fs.readFileSync(path.join(a.tmp, 'trips.json.bad'), 'utf8') === '{ half a file', 'and it is put aside, not lost'); errors.splice(0, errors.length, ...errors.filter((e) => !/cannot be read, put aside/.test(e))); a.close();
});

test('no word touches another on the new pages', async () => {
    const all = { dids: ENGINE, flow: 11 }, sets = [{ demo: true, price: '389' }, { demo: true, price: '1500', units: 'metric' }, { units: 'metric' }, {}].concat(HMI === 8 ? [{ demo: true, fullscreen: true }] : []);
    for (const s of sets) {
        const a = await app({ car: RUN, ecu: all, sets: s }); let seen = 0; await wait(s.fullscreen ? 3200 : 100);
        // the least between a line and the one under it: 8 pixels of the screen (Full screen is laid out 1600 wide, main.js)
        const AIR = s.fullscreen ? 8 * 1600 / 2880 : 8;
        const look = (where) => {
            const B = a.said.boxes.filter((b) => b[0].trim()), bad = []; seen += B.length;
            B.forEach((p, i) => B.slice(i + 1).forEach((q) => { if (p[1] < q[2] - 0.5 && q[1] < p[2] - 0.5 && p[3] < q[4] + AIR && q[3] < p[4] + AIR) bad.push(p[0] + ' on ' + q[0]); }));
            ok(!bad.length, where + ' ' + JSON.stringify(s) + ': ' + bad);
        };
        for (const i of [3, 4, 5, 7, 8]) { await page(a, i); await wait(500); look('page ' + i); }
        await page(a, 6); for (let g = 0; g < 6; g++) { await wait(s.demo ? 400 : 1300); look('Details'); if (s.demo) ok(a.said.last.includes('DEMO'), 'marked DEMO'); }
        ok(seen > 200, 'words looked at ' + seen); a.close();
    }
});

test('the gas price', async () => {
    const { perGallon, priceName } = require(path.join(APP, 'numpad')); near(perGallon('389'), 3.89, 0.001, 'cents'); near(perGallon('m103'), 3.899, 0.001, 'a liter'); ok([null, 'auto', '0', '9', '99999', 'x'].every((x) => perGallon(x) === null), 'none');
    const a = await app({ car: RUN }); await wait(150); a.settings(); const words = () => boostPage(a), T = (i) => a.hu.display.sheetTargets[i].act(); await a.pick('Gas price'); await wait(80); ok(words().includes('Not set: trips show no cost.') && words().includes('a gallon'), 'its page ' + words());
    // Back, No price, then the keys 1 to 9, Delete, 0, Set
    const key = (k) => a.hu.display.sheetTargets.length - 12 + ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'D', '0', 'S'].indexOf(k); for (const k of ['3', '8', '9']) { await T(key(k)); await wait(20); } ok(words().includes('3.89') && words().includes('$'), 'typed ' + words());
    await T(key('S')); await wait(80); ok(a.hu.settings.get('price') === '389' && priceName(a.hu.settings) === '$3.89 a gallon', 'kept'); a.hu.settings.set('units', 'metric'); ok(priceName(a.hu.settings) === '$1.03 a liter', 'a liter ' + priceName(a.hu.settings)); a.close();
});


test('warm up: cold starts and gearbox oil', async () => {
    const { ColdStarts, Moving } = require(path.join(APP, 'warmup'));
    let clock = 100000, wall = 1700000000000;
    const cs = new ColdStarts({ now: () => clock, wall: () => wall });
    cs.oil(24, clock);
    cs.rpm(1200, clock);
    ok(cs.stats().starts === 1 && cs.stats().cold === 1 && cs.stats().revved === 0, 'first cold start counted');
    cs.rpm(5000, clock + 1000);
    ok(cs.stats().revved === 1 && cs.stats().last[0].revved === true, 'revved past cold limit counted');
    cs.rpm(5600, clock + 1200); cs.rpm(4000, clock + 1400);
    ok(cs.stats().hits.length === 1 && cs.stats().hits[0].rpm === 5600 && cs.stats().hits[0].oil === 24 && cs.stats().revved === 1, 'one time, with its highest rpm');
    cs.rpm(2900, clock + 1500); cs.rpm(4200, clock + 1600);
    ok(cs.stats().revved === 2 && cs.stats().hits[0].rpm === 4200 && cs.stats().hits[1].rpm === 5600 && cs.wantsOil(clock + 1600) === 'on', 'back under the limit and past it again: a second time');
    // brief stop (< 30 s, auto start-stop) does not count a second start
    cs.rpm(0, clock + 2000); clock += 15000; cs.rpm(1000, clock);
    ok(cs.stats().starts === 1, 'brief stop ignored');
    // stopped >= 30 s with warm oil counts a warm start
    cs.rpm(0, clock + 1000); clock += 35000; cs.oil(85, clock); cs.rpm(1100, clock);
    ok(cs.stats().starts === 2 && cs.stats().cold === 1, 'warm start counted');
    cs.reset();
    ok(cs.stats().starts === 0 && cs.stats().last.length === 0, 'reset clears counts');

    // how long until warm: told once it has risen for a minute, forgotten after a gap
    { const { Eta, texts } = require(path.join(APP, 'warmup')), e = new Eta();
        for (let i = 0; i <= 5; i++) e.add(104 + i * 2, i * 10000); ok(e.minutes(176, 50000) === null, 'too soon to say');
        for (let i = 6; i <= 12; i++) e.add(104 + i * 2, i * 10000); ok(e.minutes(176, 120000) === 4, 'about 4 minutes: ' + e.minutes(176, 120000));
        ok(e.minutes(176, 200000) === null, 'old readings say nothing'); e.add(140, 400000); ok(e.a.length === 1, 'a gap starts over');
        const U = require(path.join(APP, 'units')).units(false), s = (w) => texts({ units: U, warmup: w }).status;
        ok(s({ oilF: 212, coolantF: 201 }).word === 'Ready' && s({ oilF: 176, coolantF: 176 }).word === 'Ready', 'warm');
        ok(s({ oilF: 104, coolantF: 201, eta: { oil: 7 } }).value === 'about 7 min' && s({ oilF: 104, gearboxF: 86, eta: { oil: 7, gearbox: 12 } }).value === 'about 7 min', 'the time is the engine oil\'s');
        ok(s({ oilF: 104 }).label + s({ oilF: 104 }).value === 'Engine oil ready at176 °F' && s({ oilF: 212, gearboxF: 86, eta: { gearbox: 3 } }).label === 'Gearbox oil ready in', 'no time yet: at which temperature; then what is still cold');
        ok(s({ oilF: 212, coolantF: 201, gearboxF: 86 }).word === 'Warming up' && s({ oilF: 212, gearboxF: 290 }).word === 'Hot' && s({ oilF: 212, gearboxF: 150 }).word === 'Ready', 'an automatic\'s gearbox decides too');
        ok(texts({ units: U, box: 'M', warmup: { oilF: 212, gearboxF: 86 } }).cards.map((q) => q.key).join() === 'oil,coolant,pan' && texts({ units: U, box: 'A', warmup: {} }).cards.map((q) => q.key).join() === 'oil,coolant,gearbox', 'a manual: the oil pan in place of the gearbox');
        const man = (w) => texts({ units: U, box: 'M', warmup: w }).status.word; ok(man({ oilF: 212, coolantF: 201 }) === 'Ready' && man({ oilF: 212, panF: 120 }) === 'Ready' && man({ oilF: 178, panF: 290 }) === 'Ready' && man({ oilF: 104, panF: 151 }) === 'Warming up', 'the oil pan does not decide');
        const d = new Eta(); [150, 160, 170, 140, 142, 144, 146, 148, 150, 152].forEach((f, i) => d.add(f, i * 10000)); ok(d.minutes(176, 90000) === 2, 'after a dip: ' + d.minutes(176, 90000));
        ok(s({ coolantF: 201 }).word === 'No data' && s({ oilF: 284 }).word === 'Hot', 'no oil reading, and hot'); }

    // the bar: blue below the warm point also once warm, green from there, red only past the hot one
    { const { zones } = require(path.join(APP, 'warmup')), th = { cold: 'blue', ok: 'green', crit: 'red', text: 'white' };
        const full = (frac) => { const got = []; zones({ rect: (x, y, w, h, c) => { if (c === 'blue' || c === 'green' || c === 'red') got.push([c, Math.round(x), Math.round(w)]); } }, th, 0, 0, 100, 10, { frac, warm: 0.5, hot: 0.8 }); return JSON.stringify(got); };
        ok(full(0.3) === '[["blue",0,30]]', 'cold ' + full(0.3)); ok(full(0.7) === '[["blue",0,47],["green",50,20]]', 'warm ' + full(0.7)); ok(full(0.9) === '[["blue",0,47],["green",50,27],["red",80,10]]', 'hot ' + full(0.9)); ok(full(null) === '[]', 'no reading'); }

    const mv = new Moving(false);
    mv.put(50, 1000); ok(mv.get(1500) === null, 'unsure source waits until it moves');
    mv.put(51, 2000); ok(mv.get(2500) === 51, 'counts once moved by 1 deg C');

    // his start at a light, a start with an old oil reading, the app opened again, a drive that ended, a file that is junk
    const fs = require('fs'), dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mpw-')), make = (d) => new ColdStarts({ dataDir: d, now: () => clock, wall: () => clock + 1e12, log });
    { clock = 1000; const c = make(null); c.oil(20, clock); clock += 60000; c.rpm(900, clock); ok(c.stats().starts === 0 && c.wantsOil(clock) === 'now', 'an old oil reading is not used'); c.oil(22, clock + 1000); ok(c.stats().starts === 1 && c.stats().last[0].oil === 22 && c.wantsOil(clock) === 'on', 'the next one is'); }
    { clock = 1000; const c = make(null); c.driving(true, clock); c.oil(20, clock); c.rpm(900, clock); c.rpm(0, clock + 1000); clock += 90000; c.oil(40, clock); c.rpm(900, clock); ok(c.stats().starts === 1, 'the engine stopping at a light'); c.driving(false, clock); clock += 60000; c.driving(true, clock); c.oil(38, clock); c.rpm(900, clock); ok(c.stats().starts === 2, 'the next drive counts'); }
    { clock = 1000; let c = make(dir); c.oil(20, clock); c.rpm(900, clock); c.save(); clock += 120000; c = make(dir); c.oil(60, clock); c.rpm(900, clock); ok(c.stats().starts === 1, 'opened again during the drive'); clock += 3 * 3600000; c = make(dir); c.oil(15, clock); c.rpm(900, clock); ok(c.stats().starts === 2, 'and the next start hours later');
        fs.writeFileSync(path.join(dir, 'warmup.json'), '{"starts":3,"last":[null,{"at":"x"},{"at":5,"oil":20}]}'); ok(make(dir).stats().last.length === 1, 'damaged entries go'); fs.writeFileSync(path.join(dir, 'warmup.json'), '{"starts":3,"revved":1,"last":[{"at":5,"oil":20,"revved":true},{"at":4,"oil":30}]}'); const old = make(dir).stats(); ok(old.hits.length === 1 && old.hits[0].at === 5 && old.hits[0].rpm === null && old.last.length === 2, 'a file of 1.6.0: its revved start is listed, its starts are kept'); fs.writeFileSync(path.join(dir, 'warmup.json'), '{"sta'); ok(make(dir).stats().starts === 0, 'a broken file starts over'); }
    // M Power left: a start then is not counted, and coming back is no start
    { clock = 1000; const c = make(null); c.driving(true, clock); c.oil(20, clock); c.rpm(900, clock); c.driving(false, clock += 60000); clock += 3600000; c.driving(true, clock); c.oil(20, clock); c.rpm(900, clock, true); clock += 1500000; c.oil(93, clock); c.rpm(2000, clock); ok(c.stats().starts === 1 && c.wantsOil(clock) === '', 'the next drive began while M Power was left'); c.driving(false, clock); clock += 3600000; c.driving(true, clock); c.oil(12, clock); c.rpm(900, clock); ok(c.stats().starts === 2 && c.stats().cold === 2, 'the one after counts'); }
    { clock = 1000; const c = make(null); c.oil(20, clock); c.rpm(900, clock); c.rpm(0, clock += 5000); c.rpm(900, clock += 60000, true); c.oil(90, clock += 300000); c.rpm(2000, clock); ok(c.stats().starts === 1, 'left at a light, in a car that does not tell its state'); }
    { const d2 = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mpw-')); clock = 1000; let c = make(d2); c.oil(20, clock); c.rpm(900, clock); for (let k = 0; k < 20; k++) c.rpm(2000, clock += 60000, true); c = make(d2); c.oil(90, clock); c.rpm(2000, clock); ok(c.stats().starts === 1, 'left, and the app started again in the same drive'); }
    // (and the app tells it the engine speed all the while)
    { const b = await app({ car: { rpm: 900, oilF: 86 } }), P = require(path.join(APP, 'warmup')).ColdStarts.prototype, was = P.rpm, got = []; P.rpm = function (v, t, away) { got.push([Math.round(v), !!away]); return was.apply(this, arguments); };
        await wait(500); b.visible(false); await wait(100); got.length = 0; b.car.set({ rpm: 0 }); b.car.set({ rpm: 1500 }); ok(got.some((x) => x[0] === 0 && x[1]) && got.some((x) => x[0] === 1500 && x[1]), 'followed while left ' + JSON.stringify(got));
        b.visible(true); await wait(100); b.car.set({ rpm: 1600 }); ok(got.some((x) => x[0] === 1600 && !x[1]), 'and counted again after'); P.rpm = was; b.close(); }
    { clock = 1000; const c = make(null); c.driving(true, clock); c.oil(20, clock); c.rpm(900, clock, true); c.oil(20, clock += 1000); c.rpm(5000, clock, true); ok(c.stats().revved === 0 && !c.stats().hits.length, 'revs while left are not counted'); c.rpm(5000, clock += 1000); ok(c.stats().revved === 1 && c.stats().starts === 0, 'back in M Power, a cold rev counts, though the start was not'); }
    const auto = { carOpts: { manual: false }, sets: { gearbox: 'A' } };
    let m = await app({ car: { rpm: 900, oilF: 86 }, ecu: { egs: { 0x6000: [100] } } }); m.car.requests = []; await page(m, 7); await until(() => after(m, 'Engine oil') === '86', 3000, 'a manual: its engine oil ' + m.said.last); await wait(800);
    ok(m.said.last.includes('Coolant') && !m.said.last.includes('Gearbox oil') && !ids(m).some((x) => x.includes('4650')) && !m.car.requests.some((r) => r.target === 0x18), 'and no gearbox computer is asked'); m.hu.settings.set('units', 'metric'); await until(() => after(m, 'Engine oil') === '30', 500, 'in metric'); m.close();
    m = await app({ car: { rpm: 900, oilF: 86 }, ecu: Object.assign({}, FULL, { dids: Object.assign({}, FULL.dids, { 0x4425: [0x01, 0xF4] }) }) }); await page(m, 7); await until(() => after(m, 'Oil pan') === '122', 5000, 'its oil pan: 50 C ' + m.said.last); m.close();
    const a = await app(Object.assign({ car: { rpm: 900, oilF: 86 }, ecu: { egs: { 0x6000: [100] } } }, auto));
    await page(a, 7);
    await until(() => after(a, 'Gearbox oil') === '140', 3000, 'EGS 6000: 60 C -> 140 F ' + a.said.last);
    ok(a.said.last.includes('Warming up') && a.said.last.includes('REVVED COLD') && a.said.last.includes('Safe rev limit') && a.said.last.includes('Ready at 176 °F'), 'Warm Up labels shown');
    a.hu.settings.set('units', 'metric'); await wait(250);
    ok(after(a, 'Gearbox oil') === '60', 'metric gearbox oil 60 C');
    ok(!a.said.last.includes('Oil pan') && !ids(a).some((x) => x.includes('4425')), 'no oil pan on an automatic');
    await page(a, 6); await until(() => after(a, 'Transmission') === '60', 6000, 'and on Details ' + a.said.last); ok(!ids(a).some((x) => x.includes('4650')), 'never from the engine computer');
    a.car.requests = []; await page(a, 1); await wait(6500); ok(!a.car.requests.some((r) => r.target === 0x18), 'not asked on other pages');
    a.close();
});


test('timer and health read-only gates, splits, braking and cbs', async () => {
    const { checkFaultRead } = require(path.join(APP, 'fault_read'));
    ok(checkFaultRead(0xDF, 0x19, [0x02, 0x0C], true) === true, '19 02 0C functional allowed');
    ok(checkFaultRead(0x12, 0x19, [0x02, 0x0C], false) === true, '19 02 0C physical allowed');
    const blocked = [
        [0xDF, 0x14, [0xFF, 0xFF, 0xFF], true],
        [0x12, 0x14, [0xFF, 0xFF, 0xFF], false],
        [0x60, 0x2E, [0x10, 0x01, 0x00], false],
        [0x12, 0x2F, [0x60, 0xFD, 0x03], false],
        [0x12, 0x31, [0x01, 0x02, 0x03], false],
        [0x12, 0x10, [0x03], false],
        [0x12, 0x11, [0x01], false],
        [0x12, 0x27, [0x01], false],
        [0xDF, 0x19, [0x02, 0xFF], true],
        [0x12, 0x19, [0x04, 0x12, 0x03, 0x08, 0xFF], false],
        [0xDF, 0x19, [0x02, 0x0C], false],
        [0x12, 0x19, [0x02, 0x0C], true],
    ];
    blocked.forEach((b) => {
        let threw = false;
        try { checkFaultRead(b[0], b[1], b[2], b[3]); } catch (e) { threw = true; }
        ok(threw, 'blocked ' + JSON.stringify(b));
    });

    const { parseServiceList, describeFault } = require(path.join(APP, 'health_data'));
    const cbs = parseServiceList([
        { cBSDataServiceListEntry: { cBSIdentifier: 1, cBSColor: 'GREEN', cBSServiceName: 'Engine oil', cBSServiceWay: '8,000 mi', cBSServiceDate: '09/2027' } },
        { cBSDataServiceListEntry: { cBSIdentifier: 3, cBSColor: 'RED', cBSServcieName: 'Brake fluid', cBSServiceWay: '', cBSServiceDate: '11/2026' } },
    ]);
    ok(cbs.length === 2 && cbs[0].name === 'Brake fluid' && cbs[0].status === 'Due now' && cbs[1].way === '8,000 mi', 'misspelled cBSServcieName accepted and urgent sorted first');
    const d12 = describeFault(0x12, '021200');
    ok(d12 && d12.short.length > 3 && describeFault(0x63, '021200') === null, 'per-unit packed fault lookup without cross-unit fallback');

    const { RunTimer, Brakes } = require(path.join(APP, 'timer_math'));
    let doneRun = null;
    const rt = new RunTimer([{ key: '0-100', from: 0, to: 100 }], { onDone: (r) => { doneRun = r; } });
    rt.feed(0, 0); rt.idle(1200);
    ok(rt.state === 'ready', 'armed after 1 s standstill');
    rt.feed(1300, 20); rt.feed(2300, 65); rt.feed(2450, 59); rt.feed(3300, 105); rt.feed(4000, 90);
    ok(doneRun && doneRun.result['0-100'] > 1.5, '6-speed manual shift dip of 6 km/h did not abort run');

    let stopRes = null;
    const br = new Brakes([{ key: '100-0', v: 100 }], (r) => { stopRes = r; });
    br.feed(0, 110, 0);
    for (let t = 100; t <= 3300; t += 100) br.feed(t, Math.max(0, 110 - 35.3 * t / 1000), -1);
    ok(stopRes && stopRes.result['100-0'] && stopRes.result['100-0'].m > 35 && stopRes.result['100-0'].m < 43, '100-0 braking distance integrated accurately');
    for (let t = 3400; t < 13400; t += 50) br.feed(t, 0, -0.12); ok(br.curve.length < 3, 'standing on a slope is not braking that goes on and on');
});

test('timer: what is kept, lost signals, damaged files', async () => {
    const { TimerSession } = require(path.join(APP, 'timer_math')), fs = require('fs'), make = (files, o) => { const dir = fs.mkdtempSync(path.join(require('os').tmpdir(), 'mpt-')); if (files !== undefined) fs.writeFileSync(path.join(dir, 'timer.json'), files); const s = new TimerSession(Object.assign({ dataDir: dir, log }, o)); s.setActive(true); return [s, dir]; };
    // a launch at g (mph a second), from t; stop: at so many mph
    const go = (s, t, rate, top) => { for (let i = 0; i < 30; i++, t += 50) { s.onSpeedMph(t, 0); s.idle(t); } for (let v = 0; v < top; v += rate * 0.05, t += 50) { s.onSpeedMph(t, v); s.idle(t); } for (let v = top; v > 0; v -= 0.8, t += 50) { s.onSpeedMph(t, v); s.idle(t); } for (let i = 0; i < 30; i++, t += 50) { s.onSpeedMph(t, 0); s.idle(t); } return t; };
    let [s, dir] = make(), t = 1000; t = go(s, t, 15, 66); const st = () => s.store(), first = st().best['0-60mph'] || {}; near(first.s, 4, 0.15, '0-60 at 15 mph a second'); const id = first.id;
    for (let i = 0; i < 56; i++) t = go(s, t, 11, 34); ok(st().runs.length <= 52 && st().best['0-60mph'] && st().best['0-60mph'].id === id && st().runs.some((r) => r.id === id), 'the best stays though fifty newer ones came ' + st().runs.length);
    s.flushSave(true); const again = new TimerSession({ dataDir: dir, log }); ok(JSON.stringify(again.store().best) === JSON.stringify(st().best) && again.store().runs.length === st().runs.length, 'and is there the next time'); s.deleteRun(id); ok(!st().best['0-60mph'], 'deleted: gone from the best times too');
    // the speed lost in the middle of a run: it ends, with what it had
    [s] = make(); t = 1000; for (let i = 0; i < 30; i++, t += 50) { s.onSpeedMph(t, 0); s.idle(t); } for (let v = 0; v < 45; v += 0.75, t += 50) s.onSpeedMph(t, v); for (let i = 0; i < 50; i++, t += 50) s.idle(t); ok(!s.isBusy() && !st().runs.some((r) => r.result['0-60mph'] !== undefined), 'lost: ended, and no 0-60 made up');
    // a jump from standing to 40 mph is no launch
    [s] = make(); t = 1000; for (let i = 0; i < 30; i++, t += 50) { s.onSpeedMph(t, 0); s.idle(t); } for (let i = 0; i < 60; i++, t += 50) { s.onSpeedMph(t, 40 + i); s.idle(t); } ok(!st().runs.some((r) => r.kind === 'stand') && !st().best['0-60mph'], 'a jump is no launch ' + JSON.stringify(st().best));
    // files that are junk
    [s, dir] = make('{"v":1,"seq":4,"runs":[null,5,{"id":1},{"id":2,"at":5,"kind":"stand","result":{"0-60mph":"x"}},{"id":3,"at":5,"kind":"stand","result":{"0-60mph":4.1},"trace":[1,[0,0]],"shifts":[null]}]}'); ok(st().runs.length === 1 && st().best['0-60mph'].s === 4.1 && st().runs[0].trace.length === 1, 'damaged entries go, the good one stays');
    errors.length = 0; [s, dir] = make('{"runs":'); ok(!st().runs.length && fs.existsSync(path.join(dir, 'timer.json.bad')), 'a broken file is put aside'); errors.length = 0;
    // on the page: the runs' buttons, and nothing asked of the engine computer
    const a = await app({ car: { mph: 0, rpm: 900 } }); await page(a, 5); await until(() => a.said.last.includes('READY'), 3500, 'ready'); a.car.requests = []; for (let i = 0; i < 150; i++) { a.car.set({ mph: Math.min(66, i * 0.75) }); await wait(50); } a.car.set({ mph: 50 }); await wait(400); await until(() => /^0-60,[34]\.\d\ds/.test(a.said.last.slice(a.said.last.indexOf('LAST RUNS') + 2).join()), 9000, 'a run ' + a.said.last); ok(!a.car.requests.length, 'only the car\'s own signals'); a.close();
});

test('health: reading the codes', async () => {
    const all = () => ({ 0x12: [['120308', 0x09]], 0x01: [['930A2F', 0x08]], 0x29: [], 0x30: [], 0x40: [['80402F', 0x08]], 0x63: 'refuse' });
    const open8 = async (ecu, o) => { const a = await app(Object.assign({ car: { mph: 0, rpm: 0 }, ecu: Object.assign({ units: all() }, ecu) }, o)); await page(a, 8); await wait(300); return a; }, has = (a, re) => a.said.last.some((x) => re.test(x)), H = (a) => { let s; a.hu.display.pageTargets.forEach((q) => { if (q.key === 'health_read_codes') s = q; }); return s; };
    let a = await open8({ shy: [0x30] }); a.car.requests = []; await a.press('health_read_codes'); await until(() => has(a, /units? answered/), 12000, 'read ' + a.said.last);
    ok(has(a, /120308/) && has(a, /930A2F/) && has(a, /80402F/) && has(a, /1 active/), 'the codes ' + a.said.last); ok(a.car.requests.every((r) => r.sid === 0x19 && r.data.join() === '2,12') && a.car.requests.some((r) => r.target === 0xDF) && a.car.requests.some((r) => r.target === 0x30), 'only 19 02 0C, a quiet unit asked again'); ok(a.car.most === 1, 'one request at a time');
    // one repaired: gone the next time, with its history
    a.car.ecu.units[0x12] = []; await a.press('health_read_codes'); await until(() => has(a, /Gone/) && !has(a, /1 active/), 12000, 'gone ' + a.said.last); a.hu.settings.set('units', 'metric'); await wait(300); ok(!has(a, /\bmi\b/), 'metric: no miles'); a.close();
    // hidden until read again: after leaving, after the drive, and in a new start of the app. Not on another tab or an engine auto stop
    const cond = (n) => a.car.raw(I.COND, 'VehicleCondition', { statusConditionVehicle: n }), read = async () => { await a.press('health_read_codes'); await until(() => has(a, /units? answered/), 12000, 'read again ' + a.said.last); };
    const hidden = (why) => ok(!has(a, /120308|930A2F|80402F|answered/) && has(a, /Tap Read codes to check|Car is switched off/), why + ' ' + a.said.last);
    a = await open8(); cond(10); await read(); await page(a, 1); await page(a, 8); cond(8); cond(10); await wait(300); ok(has(a, /120308/), 'kept on another tab and while the car stays on ' + a.said.last);
    a.visible(false); await wait(100); a.visible(true); await wait(300); hidden('hidden after leaving');
    await read(); ok(has(a, /120308/), 'and read again');
    cond(5); await wait(300); hidden('hidden when the drive ends'); await read(); cond(3); await wait(300); hidden('and when the car is shut off');
    cond(10); a.car.ecu.gap = 400; await a.press('health_read_codes'); await wait(500); a.visible(false); await wait(100); a.visible(true); await wait(6000); ok(!has(a, /120308|answered/), 'a read left in the middle shows nothing ' + a.said.last); a.close();
    a = await open8(null, { files: { 'health_history.json': '{"v":1,"units":{},"faults":{"12:120308":{"statusByte":9,"present":true,"firstAt":1700000000000}},"lastAt":1700000000000}' } }); hidden('an earlier read is not shown at a new start'); a.close();
    a = await open8(null, { sets: { demo: true } }); await a.press('health_read_codes'); await until(() => has(a, /120308/), 2000, 'demo'); a.visible(false); await wait(100); a.visible(true); await wait(300); hidden('the demo\'s too'); a.close();
    // driving: the same
    a = await open8(); a.car.set({ mph: 65, rpm: 2500 }); await wait(1300); ok(H(a) && !has(a, /Stop the car|vehicle speed/), 'ready at 65 mph ' + a.said.last); a.car.requests = []; await a.press('health_read_codes'); for (let i = 0; i < 20; i++) { a.car.set({ mph: 65 + i }); await wait(50); } await until(() => has(a, /units? answered/), 12000, 'read while driving ' + a.said.last); ok(has(a, /120308/) && has(a, /930A2F/) && a.car.most === 1, 'the codes'); a.close();
    a = await open8(null, { missing: [I.V2] }); await a.press('health_read_codes'); await until(() => has(a, /120308/), 12000, 'and without a speed ' + a.said.last); a.close(); a = await open8();
    // the page left in the middle: nothing is written down, and boost is back
    a.car.ecu.gap = 400; await a.press('health_read_codes'); await wait(500); a.car.requests = []; a.car.set({ rpm: 900 }); await page(a, 1); await until(() => ids(a).includes('OBD 70'), 9000, 'boost again after leaving'); ok(a.car.most === 1, 'still one at a time'); ok(!require('fs').existsSync(path.join(a.tmp, 'health_history.json')), 'half a read is not kept'); a.close();
    // no unit answers; the demo asks nothing
    a = await open8({ units: {} }); await a.press('health_read_codes'); await until(() => has(a, /ignition/i), 25000, 'says why ' + a.said.last); ok(!has(a, /No faults/), 'and never "no faults"'); a.close();
    a = await open8(null, { sets: { demo: true } }); a.car.requests = []; await a.press('health_read_codes'); await until(() => has(a, /120308/), 2000, 'demo'); ok(!a.car.requests.length && a.said.last.includes('DEMO'), 'made up, marked, nothing sent'); a.close();
    // the service list, one that never comes, a history that is junk
    const item = (id, name, color, way) => ({ cBSDataServiceListEntry: { cBSIdentifier: id, cBSColor: color, cBSServcieName: name, cBSServiceWay: way, cBSServiceDate: '09/2027' } });
    a = await open8(null, { raws: [[I.KOMBI2, 'cbsDataServiceList', [item(1, 'Engine oil', 'GREEN', '8,000 mi'), item(3, 'Brake fluid', 'RED', '')]]], files: { 'health_history.json': '{"v":1,"faults":{"12:120308":5,"x":{}},"units":7}' } }); await until(() => has(a, /Brake fluid/) && has(a, /Engine oil/), 2000, 'the list'); ok(a.said.last.indexOf('Brake fluid') < a.said.last.indexOf('Engine oil'), 'what is due first'); a.close();
    a = await open8(); await until(() => has(a, /sends no service list/), 17000, 'says that none comes ' + a.said.last); a.close();
});

test('Stay in M Sport: the setting reaches its tool, and the Check page shows what it sees', async () => {
    const fs = require('fs'), os = require('os'), service = require('../native/m-power-mmode/service'), { FakeHeadUnit } = require('./fakemdrive');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpsport-')), hu = new FakeHeadUnit();
    fs.writeFileSync(path.join(dir, 'db.json'), JSON.stringify(hu.database())); fs.writeFileSync(path.join(dir, 'm_power.json'), '{"appId":"m_power","userId":12300}'); fs.writeFileSync(path.join(dir, 'uptime'), '1 0');
    process.env.M_POWER_MMODE_SOCKET = path.join(dir, 'run', 'ctl.sock');
    const words = (a) => a.said.last.concat(a.said.now);
    // not installed: the help says so (iDrive 8); iDrive 7 has no such row
    let a = await app({}); await wait(500); a.settings(); await wait(150);
    const row = () => a.hu.display.sheet.rows().find((r) => r.label === 'Stay in M Sport');
    if (HMI === 7) {
        ok(!row(), 'no row on iDrive 7'); await a.pick('Check page'); await wait(400); ok(!words(a).includes('M Mode'), 'no M Mode part'); a.close(); return;
    }
    ok(row() && !a.hu.settings.get('msport'), 'the row, off by default');
    const help = () => [].concat(a.hu.settings.item('msport').help).join(' ');
    ok(/Its tool is not installed/.test(help()) && /lane departure/.test(help()), help()); a.close();
    const tool = await service.run({ database: path.join(dir, 'db.json'), native: hu.native(), generate: hu.generate, registry: path.join(dir, 'm_power.json'), data: path.join(dir, 'data'), runtime: path.join(dir, 'run'), state: path.join(dir, 'state.json'), uptime: path.join(dir, 'uptime'), tickMs: 50 });
    a = await app({}); await wait(500); a.settings(); await wait(150); ok(!/not installed/.test(help()), 'installed');
    hu.presses.length = 0; await a.pick('Stay in M Sport'); await until(() => hu.presses.length === 2, 5000, 'switched once it is on'); ok(hu.presses[0] === 2 && hu.presses[1] === 0, 'SPORT, released ' + hu.presses);
    await a.pick('Check page'); await wait(300); const sh = a.hu.display.sheet.child;
    const part = a.hu.display.sheetTargets[5]; await part.act(); await wait(1500); a.hu.display._paintSheet(); await wait(100);
    ok(words(a).includes('keeping SPORT') && words(a).includes('mDriveThree') === false && words(a).some((x) => /mDriveThree/.test(x)), 'the M Mode part ' + words(a).join(' | '));
    // ROAD by the button on the page: the tool sends it, and leaves it
    for (let i = 0; i < 6; i++) sh.move(1); sh.press(); await until(() => hu.presses.length === 4, 3000, 'ROAD pressed ' + hu.presses); ok(hu.presses[2] === 1, 'ROAD'); sh.scroll(-9999);
    await until(() => words(a).some((x) => /ROAD: sent, car switched/.test(x)), 5000, 'says so ' + words(a).join(' | ')); await until(() => words(a).includes('ROAD, your choice'), 2000, 'your choice ' + words(a).join(' | '));
    await wait(3000); ok(hu.presses.length === 4, 'left in ROAD'); a.close();
    await new Promise((r) => tool.close(r)); delete process.env.M_POWER_MMODE_SOCKET;
});

/** the Settings list, in its order (iDrive 7 has neither of the two that are iDrive 8's) */
const LIST = ['Stay in M Sport', 'Units', 'Full screen', 'Theme', 'Car color', 'Seat color', 'Headlight color', 'Dials', 'Car', 'Record trips', 'Gas price', 'One-foot rollout', 'Animations', 'Demo', 'Check page']
    .filter((l) => HMI === 8 || (l !== 'Stay in M Sport' && l !== 'Full screen'));

test('every setting from its place in the list is saved', async () => {
    const fs = require('fs'), a = await app({}), D = a.hu.display, set = a.hu.settings;
    await until(() => a.said.last.length > 5, 2500, 'started');
    const saved = (k) => JSON.parse(fs.readFileSync(path.join(a.tmp, 'settings.json'), 'utf8'))[k];
    const sheet = () => { a.settings(); return D.sheet; };
    let sh = sheet(); await wait(100);
    ok(sh.rows().map((r) => r.label).join() === LIST.join(), 'the list ' + sh.rows().map((r) => r.label));
    const done = {}, keep = (k, v) => { done[k] = v; ok(set.get(k) === v && saved(k) === v, k + ' is saved as ' + v + ': ' + saved(k)); };
    const tap = async (i, dy) => { D._paintSheet(); const q = D.sheetTargets[i]; await poke(a, q.x + q.w / 2, q.y + (dy === undefined ? q.h / 2 : dy)); };
    const back = async () => { D._paintSheet(); await tap(0); ok(D.sheet === sh && !sh.child && !sh.open, 'Back to the list'); };
    // a switch: its row flips it
    const flip = async (label, k) => { const was = set.get(k); await a.pick(label); keep(k, !was); };
    // a list of values: its row, then the value
    const choose = async (label, k, v) => { await a.pick(label); const i = set.item(k).options.findIndex((o) => o[0] === v); sh.sub = i; await sh.choose(); keep(k, v); };
    if (HMI === 8) { await flip('Stay in M Sport', 'msport'); await flip('Full screen', 'fullscreen'); }
    await choose('Units', 'units', 'metric'); await choose('Theme', 'theme', 'stealth');
    for (const [label, k, v] of [['Car color', 'paint', 'isle'], ['Seat color', 'seats', 'ivory']]) { await a.pick(label); await tap(1 + set.item(k).options.findIndex((o) => o[0] === v)); keep(k, v); await back(); }
    await a.pick('Headlight color'); await tap(1 + set.item('lights').options.findIndex((o) => o[0] === '#ffd800'), 40); keep('lights', '#ffd800'); await back();
    // the dials' page: keys from target 5 on (1-9, Delete, 0, Set); torque's card is target 4
    await a.pick('Dials'); for (const i of [5 + 3, 5 + 10, 5 + 10]) await tap(i); await tap(4, 150); for (const i of [5 + 4, 5 + 10, 5 + 10, 5 + 11]) await tap(i); keep('hpmax', 'm400'); keep('tqmax', 'm500');
    // the car's page: the three transmissions, then the cars
    await a.pick('Car'); await tap(1 + set.item('gearbox').options.findIndex((o) => o[0] === 'A')); keep('gearbox', 'A'); await tap(4 + set.item('model').options.findIndex((o) => o[0] === 'g09')); keep('model', 'g09'); ok(sh.child, 'both on the one page'); await back();
    ok(sh.rows().find((r) => r.label === 'Car').value === 'XM, Automatic', 'the row says both');
    await flip('Record trips', 'trips');
    await a.pick('Gas price'); for (const k of [0, 8, 10, 11]) await tap(2 + k); keep('price', 'm190');
    await flip('One-foot rollout', 'rollout'); await flip('Animations', 'animations'); await flip('Demo', 'demo');
    const offered = a.hu.ctx.spec.settings.filter((x) => HMI === 8 || (x.key !== 'msport' && x.key !== 'fullscreen')).map((x) => x.key);
    ok(offered.every((k) => k in done) && Object.keys(done).length === offered.length, 'every one of them: ' + offered.filter((k) => !(k in done)));
    D.closeSheet(); a.close();
});

(async () => {
    const only = process.argv[2], part = (process.env.MP_PART || '1/1').split('/').map(Number);
    for (const [i, [name, fn]] of tests.entries()) {
        if (i % part[1] !== part[0] - 1) continue;
        if (only && name.indexOf(only) < 0) continue;
        const t = Date.now(); await fn(); console.log('ok   ' + name + '  (' + ((Date.now() - t) / 1000).toFixed(1) + ' s)');
    }
    assert.deepStrictEqual(errors.filter((e) => !/refused|no answer|request failed/.test(e)), []);
    console.log('iDrive ' + HMI + ', Node ' + process.version + ': ' + n + ' checks passed');
    process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
