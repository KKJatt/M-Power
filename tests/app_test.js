'use strict';
/**
 * app_test.js - the built app with a fake car, on this Node (the car's is 8):
 *   python3 kit/tools/build.py m_power && node tests/app_test.js [part of a test's name]
 * MP_SCREEN=7 runs all of it on iDrive 7's screen. MP_PART=1/3 runs every third test, for running the parts side by side.
 */
const assert = require('assert'), path = require('path');
const { open, wait } = require('./shot');
const { I } = require('./fakecar');
const APP = path.join(__dirname, '..', 'dist', 'm_power', 'source', 'javascript');
const HMI = process.env.MP_SCREEN === '7' ? 7 : 8;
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
const page = async (a, i) => { a.hu.display.onTab(i); await wait(60); };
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
    await wait(200);
    ok(after(a, 'ENGINE OIL') === '198' && after(a, 'AVERAGE MPG') === '19.4' && a.said.last.includes('40') && after(a, 'GEAR') === '4' && after(a, 'ESTIMATED RANGE') === '236' && !a.said.last.includes('FUEL REMAINING'), 'the readings ' + a.said.last);
    ok(!a.said.last.some((x) => /15,447/.test(x)) && a.said.last.includes('INSTANT') && a.said.last.includes('G80 M3') && a.said.last.includes('MANUAL'), 'the car, and no total miles');
    ok(!/ethanol|balkan|bishal/i.test(a.said.last.join()), 'nothing that does not belong');
    ok(!a.said.last.includes('DEMO'), 'no DEMO on real values');
    // asked for: only what this page shows, about as often as told; nothing of the engine computer
    a.car.asks = {}; await wait(2000);
    const q = a.car.asks, k = (i, f) => q[i + '.' + f] || 0;
    near(k(I.V2, 'statusCarSpeed2'), 38, 7, 'speed twenty times a second'); near(k(I.CDS, 'statusEngineTemperature'), 2, 1, 'oil once a second');
    ok(k(I.KOMBI, 'statusRangeTankStatus') <= 1 && k(I.KOMBI, 'statusBordcomputerAverage') <= 1, 'fuel and mpg rarely'); ok(k(I.CDS, 'statusEngineSpeed2') <= 3 && !k(I.FES, 'statusActualValueTorque2') && !k(I.FES, 'statusSwitchDriveDynamicSport2') && !k(I.DDS2, 'functionalLibraryData'), 'nothing it does not show ' + JSON.stringify(q));
    ok(a.car.requests.every((r) => r.target === 0x12 && (r.sid === 1 ? r.data.join() === '94' : r.sid === 0x22 && r.data.join() === '86,86')) && a.car.most === 1, 'of the engine computer only its fuel use');
    a.visible(false); await wait(60); a.car.asks = {}; await wait(700); ok(Object.keys(a.car.asks).length === 0, 'off the screen: nothing is asked');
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
    ok(a.car.requests.every((r) => r.target === 0x12 && r.sid === 1 && r.data.length === 1 && [0x70, 0x33].includes(r.data[0])), 'only the pressure PID found, and the outside air');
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
    a.car.requests = []; await wait(1500); const q = a.car.requests; ok(q.length > 8 && q.every((r) => r.target === 0x12 && r.sid === 1 && [0x70, 0x33, 0x04, 0x0F, 0x42].includes(r.data[0])), 'only reading'); ok(a.car.most === 1, 'one at a time');
    ok(q.filter((r) => r.data[0] === 0x70).length / 1.5 >= 9, 'boost nine times a second or more ' + q.length);
    // one of the three others about every 0.6 s, each in its turn; they never go to "--" between two readings
    { a.car.requests = []; const seen = { 'Engine load': 0, 'Intake air': 0, Battery: 0 }, t0 = Date.now(); let n0 = 0;
        while (Date.now() - t0 < 4000) { Object.keys(seen).forEach((k) => { if (cell(a, k) === NONE) seen[k]++; }); n0++; a.car.set({ rpm: 3000 + n0 }); await wait(20); }
        const o = a.car.requests.filter((r) => [0x04, 0x0F, 0x42].includes(r.data[0])); near(o.length, 6.5, 1.5, 'the others about every 0.6 s'); ok([0x04, 0x0F, 0x42].every((p) => o.some((r) => r.data[0] === p)), 'each of them'); ok(o.slice(1).every((r, i) => r.t - o[i].t >= 580), 'never sooner ' + o.map((r) => r.t - o[0].t));
        ok(o.length / a.car.requests.length < 0.2, 'nearly all for boost: ' + o.length + ' of ' + a.car.requests.length); ok(!seen['Engine load'] && !seen['Intake air'] && !seen.Battery, 'never "--" between readings ' + JSON.stringify(seen)); ok(a.car.most === 1, 'still one at a time'); }
    let f = a.said.frames; for (let i = 0; i < 50; i++) { a.car.set({ mph: 40 + i }); await wait(20); } ok(a.said.frames - f <= 36, 'at most thirty frames a second: ' + (a.said.frames - f));
    await page(a, 1); await wait(300); a.car.requests = []; a.car.asks = {}; await wait(700); ok(a.car.requests.every((r) => [0x70, 0x33].includes(r.data[0])), 'on Power only the pressure again'); ok(!Object.keys(a.car.asks).some((k) => /CDS2|TPMS|Bordcomputer|Temperature/.test(k)), 'and nothing of the Data page');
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
    a = await app({ car: CAR, carOpts: { manual: true, bar: true } }); await wait(500); ok(Math.abs(Number(after(a, 'AVERAGE MPG')) - 19.4) <= 0.1, 'Overview: mpg from a car set to l/100 km ' + a.said.last); await page(a, 2); await wait(900); ok(a.said.last.includes('36') && a.said.last.includes('95\u00b0F') && Math.abs(Number(cell(a, 'Average')) - 19.4) <= 0.1, 'a car set to bar, C and l/100 km ' + a.said.last); a.close();
});

test('the MPG bar', async () => {
    const { texts } = require(path.join(APP, 'overview')), { units } = require(path.join(APP, 'units')), dials = { shown: () => ({}) };
    const part = (avg, metric) => texts(units(metric).all({ name: '', box: '', speed: 0, oil: 0, range: 0, odo: 0, gear: null, avg: 19.4, instant: avg, dials })).part;
    ok(part(20) === 0.5 && part(0) === 0 && part(99.9) === 1 && part(null) === null && Math.abs(part(18.8, true) - 0.5) < 0.002, 'a share of 40 mpg, or of 25 L/100 km');
});

test('metric', async () => {
    const a = await app({ car: Object.assign({}, CAR, { mph: 62.1371 }), sets: { units: 'metric' } }); await wait(300);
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
        a.car.raw(I.DDS, 'functionalLibraryData', { currentGear: 77 }); await until(() => shown() === NONE, 600, 'an unknown number');
        a.car.set({ gear: '2' }); await until(() => shown() === '2', 600, 'and back');
    }
    // the first source gone: the cluster's
    a.car.silent = [I.DDS + '.functionalLibraryData']; a.car.set({ gear: 'N' }); await wait(1800); a.car.set({ gear: '3' }); await until(() => power(a).gear === '3', 800, 'the next source');
    a.car.silent.push(I.PT + '.dataDisplayGearboxSecure'); await until(() => power(a).gear === NONE, 2500, 'DisplayDataServer2 is not used');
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
        ok(after(b, 'VEHICLE SPEED') === (m === I.V2 ? NONE : '54') && after(b, 'ENGINE OIL') === (m === I.CDS ? NONE : '199') && after(b, 'GEAR') === '4' && after(b, 'ESTIMATED RANGE') === (m === I.KOMBI ? NONE : '236') && after(b, 'AVERAGE MPG') === (m === I.KOMBI ? NONE : '19.4'), 'without ' + m + ' ' + b.said.last);
        await page(b, 1); await wait(300); const q = power(b); ok((q.torque === NONE) === (m === I.FES) && (q.hp === NONE) === (m === I.FES || m === I.CDS), 'power without ' + m + JSON.stringify(q));
        b.close();
    }
    const c = await app({ car: { mph: 54, nm: 300, rpm: 4000, psi: 12, gear: 4 } });
    await page(c, 1); await until(() => power(c).boost === '12.0', 2500, 'readings'); c.car.off = true; c.car.ecu.mode = 'none';
    await wait(1000); ok(power(c).torque !== NONE, 'a second old: still there'); await wait(1200); const o = power(c); ok(o.hp === NONE && o.torque === NONE && o.boost === NONE && o.gear === NONE, 'old values go ' + JSON.stringify(o));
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
    for (const p of [0x87, 0x0B]) { a = await run({ pids: [p, 0x33] }, 1500); a.car.requests = []; await wait(400); ok(power(a).boost !== NONE && a.car.requests.every((r) => r.data[0] === p), 'PID ' + p.toString(16)); near(Number(power(a).boost), 10, 0.2, 'its value'); a.close(); }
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
    await swipe(W * 0.7, W * 0.3); await swipe(W * 0.7, W * 0.3); await wait(100); ok(on() === 2 && !a.clicked().length, 'past Power: Data'); await swipe(W * 0.7, W * 0.3); await wait(100); ok(a.clicked().includes('BTN_SETTINGS'), 'and past Data: Settings'); await a.tab(2); await wait(100); ok(on() === 2, 'the Data tab');
    for (let i = 0; i < 40; i++) { a.touch(1, 300 + (i * 397) % (W - 400), 100 + (i * 131) % 500); a.touch(3, 300 + (i * 397) % (W - 400), 100 + (i * 131) % 500); if (i % 3 === 0) a.hu.display.onTab(i % 2); }
    await wait(300); a.hu.display.onTab(1); await wait(200); ok(on() === 1, 'forty quick taps later it still works'); a.close();
});

test('settings', async () => {
    const a = await app({ car: { mph: 54 } }); await wait(200); a.settings(); await wait(200);
    const sh = a.hu.display.sheet, labels = sh.rows().map((r) => r.label);
    ok(['Theme', 'Units', 'Car model', 'Transmission', 'Animations', 'Demo', 'Check page'].every((l) => labels.some((x) => x.indexOf(l) === 0)), 'the rows ' + labels);
    ok(labels.includes('Full screen') === (HMI === 8), 'Full screen on iDrive 8 only');
    // a question mark explains, and changes nothing
    const q = a.hu.display.sheetTargets.filter((t) => t.help); ok(q.length >= 3, 'question marks'); const before = JSON.stringify(a.hu.settings.values);
    a.hu.display._touch(1, q[1].x + 20, q[1].y + 20); a.hu.display._touch(3, q[1].x + 20, q[1].y + 20); await wait(80); ok(sh.child && JSON.stringify(a.hu.settings.values) === before, 'help');
    const back = async () => { a.hu.display._paintSheet(); await wait(20); a.hu.display._touch(1, 1480, 78); a.hu.display._touch(3, 1480, 78); await wait(80); };
    await back(); ok(a.hu.display.sheet === sh && !sh.child, 'Back');
    let pages = 0;
    for (let i = 0; i < labels.length; i++) { const v = JSON.stringify(sh.rows()[i] && a.hu.settings.values); sh.focus = i; await sh.choose(); await wait(80); if (!sh.child && !sh.open) { a.hu.settings.values = JSON.parse(v); continue; } pages++; await back(); ok(a.hu.display.sheet === sh && !sh.child && !sh.open, 'Back from ' + labels[i]); }
    ok(pages >= 5, 'pages ' + pages);
    await wait(900); a.car.asks = {}; await wait(500); ok(Object.keys(a.car.asks).length === 0, 'nothing is asked while Settings are open'); a.car.requests = [];
    await a.pick('Check page'); await wait(1500); ok(Object.keys(a.car.asks).length >= 9 && a.car.requests.length > 5, 'the Check page asks for everything'); await back(); await wait(900); a.car.asks = {}; a.car.requests = []; await wait(500); ok(!Object.keys(a.car.asks).length && !a.car.requests.length, 'and stops');
    a.close();
});

test('controller', async () => {
    const a = await app({}); await wait(300); const d = a.hu.display;
    ok(typeof d.onCcu === 'function' || typeof d._ccu === 'function', 'has a controller way in');
    const sent = a.knob; sent(1); await wait(60); sent(1); await wait(60); sent(0, true); await wait(150);
    for (let i = 0; i < 6 && !a.clicked().length; i++) { sent(1); await wait(40); sent(0, true); await wait(100); }
    ok(a.said.last.includes('HP') || a.clicked().includes('BTN_SETTINGS'), 'turn and press gets on');
    a.settings(); await wait(150); const sh = d.sheet; sent(1); await wait(50); const f = sh.focus; sent(1); await wait(50); ok(sh.focus === f + 1, 'the rows by the knob');
    await a.pick('Check page'); for (let i = 0; i < 12; i++) { sent(1); await wait(20); } for (let i = 0; i < 25; i++) { sent(-1); await wait(20); } sent(0, true); await wait(100); ok(d.sheet === sh && !sh.child, 'the Check page: to Back, and out'); a.close();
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

test('the seat badge keeps its colours', async () => {
    const { look } = require(path.join(APP, 'colors')), { Pictures } = require(path.join(APP, 'pictures')), BOX = require(path.join(APP, 'badge')), { theme } = require(path.join(APP, 'kit', 'themes'));
    const draw = (id) => { const out = {}, p = new Pictures((i, w, h, d) => { out[i] = { w, h, d }; }, log); p.load(HMI === 8, true); p.tint(look({ get: () => 'theme' }, theme(id))); return out; };
    const plain = draw('fiona'), orange = draw('kyalami');
    (HMI === 8 ? [[1, 'car8'], [3, 'car8full']] : [[4, 'car7']]).forEach(([id, file]) => {
        const a = plain[id], b = orange[id], [x, y, w, h] = BOX[file];
        let red = 0, blue = 0, seats = 0, badge = 0;
        for (let i = 0; i < a.d.length; i += 4) {
            const px = i / 4 % a.w, py = Math.floor(i / 4 / a.w), diff = a.d[i] !== b.d[i] || a.d[i + 1] !== b.d[i + 1] || a.d[i + 2] !== b.d[i + 2];
            if (px >= x && px < x + w && py >= y && py < y + h) {
                if (diff) badge++;
                if (a.d[i] - Math.max(a.d[i + 1], a.d[i + 2]) >= 20) red++;
                if (a.d[i + 2] - a.d[i] >= 60) blue++;
            } else if (diff) seats++;
        }
        ok(red >= 4 && blue >= 8, file + ': its red and blue are there ' + red + ' ' + blue);
        ok(badge === 0 && seats > 500, file + ': Kyalami colours the seats only ' + badge + ' ' + seats);
    });
});

test('seat and headlight colours change nothing else', async () => {
    const { Pictures } = require(path.join(APP, 'pictures')), { SEATS } = require(path.join(APP, 'colors')), BOX = require(path.join(APP, 'badge'));
    const p = new Pictures((i, w, h, d) => { out[i] = { w, h, d }; }, log); let out = {}; p.load(HMI === 8, true);
    const draw = (look) => { out = {}; p.tint(look); return out; };
    const cars = HMI === 8 ? [1, 3] : [4], tubes = HMI === 8 ? 2 : 5, plain = draw(null), parts = (id, now) => {
        const a = plain[id], b = now[id].d, q = BOX[{ 1: 'car8', 3: 'car8full', 4: 'car7' }[id]], n = { cabin: 0, lamps: 0, badge: 0, rest: 0 };
        for (let i = 0; i < b.length; i += 4) if (a.d[i] !== b[i] || a.d[i + 1] !== b[i + 1] || a.d[i + 2] !== b[i + 2]) { const px = i / 4 % a.w, py = Math.floor(i / 4 / a.w), x = px / a.w, y = py / a.h; n[px >= q[0] && px < q[0] + q[2] && py >= q[1] && py < q[1] + q[3] ? 'badge' : y < 0.35 && x > 0.2 && x < 0.8 ? 'cabin' : y > 0.4 && y < 0.6 && (x < 0.29 || x > 0.71) ? 'lamps' : 'rest']++; }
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
    a.settings(); await wait(100); ok(a.hu.display.sheet.rows()[0].value === 'Fiona', 'and Settings say so'); ok(a.hu.settings.get('model') === 'g80' && a.hu.settings.get('gearbox') === 'M', 'the rest as it was saved');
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
    const a = await app({}), set = a.hu.settings, D = a.hu.display; let saves = 0; await until(() => a.said.last.length > 5, 2500, 'drawn'); set.onChange((k) => { if (k === 'lights') saves++; });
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
    a.settings(); await wait(100); await a.pick('Check page'); await wait(300);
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

/* ---------------- 1.4.0, from the owner's own drive ---------------- */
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
    ok(q.every((r) => r.target === 0x12 && (r.sid === 1 || (r.sid === 0x22 && r.data.join() === '88,129'))), 'only reading');
    await page(a, 2); await until(() => cell(a, 'Gear') === '3', 2500, 'on Data too');
    a.settings(); await wait(100); await a.pick('Check page'); await a.hu.display.sheetTargets[3].act(); await wait(1500); const l = boostPage(a); ok(l.includes('Engine computer') && l.includes('5') && l.some((x) => /The main pages show: {2}3 {3}\(from Engine computer\)/.test(x)), 'the gear test says so ' + l); a.hu.display.closeSheet();
    // the engine off: nothing is asked for it
    await page(a, 0); a.car.set({ rpm: 0 }); await wait(4500); a.car.requests = []; await wait(1200); ok(!a.car.requests.length, 'engine off: nothing is asked on Overview ' + a.car.requests.length); ok(after(a, 'GEAR') === NONE, 'and no old gear'); a.close();
    // a car whose signals tell one, and an automatic: never asked for
    for (const j of [{ car: { gear: 3, rpm: 3000 } }, { carOpts: { manual: false }, sets: { gearbox: 'A' }, car: { gear: 3, rpm: 3000 } }]) { const b = await app(Object.assign({ ecu: { dids: { 0x5881: [6] } } }, j)); await page(b, 1); await wait(2500); ok(power(b).gear === '3' && !b.car.requests.some((r) => r.sid === 0x22), 'its own signal'); b.close(); }
});

test('a gear sent only when it changes, by a car whose getter never answers', async () => {
    const real = require('./fakecar').FakeCar.prototype.signals;
    require('./fakecar').FakeCar.prototype.signals = function () { const s = real.call(this), w = s.watch; s.watch = async (i, inst, h) => { const r = await w(i, inst, i === I.DDS ? Object.assign({}, h, { functionalLibraryData: (v, asked) => { if (!asked) h.functionalLibraryData(v, false); else r2.fails.functionalLibraryData = 9; } }) : h), r2 = r; return r; }; return s; };
    try { const a = await app({ car: { mph: 30, rpm: 3000, gear: 3 }, silent: [I.PT + '.dataDisplayGearboxSecure'] }); await wait(3500); ok(after(a, 'GEAR') === '3', 'it stays: ' + after(a, 'GEAR'));
        a.car.raw(I.DDS, 'functionalLibraryData', { rpm: 3100 }); await wait(200); ok(after(a, 'GEAR') === '3', 'a part without a gear leaves it'); a.close(); } finally { require('./fakecar').FakeCar.prototype.signals = real; }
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

test('dials with an end of one\'s own', async () => {
    const a = await app({ car: { rpm: 5252, nm: 400 } }), D = a.hu.display, set = a.hu.settings, dial = require(path.join(APP, 'dial')), hands = dial.hands, face = dial.face, ends = []; let seen = {}; dial.hands = (p, t, o) => { seen[o.unit] = o; return hands(p, t, o); }; dial.face = (p, t, o) => { ends.push(o.max); return face(p, t, o); };
    await page(a, 1); await until(() => power(a).hp === '295', 1500, 'there'); ok(seen.HP.max === 600 && seen['LB-FT'].max === 600, 'automatic');
    a.settings(); await wait(100); await a.pick('Horsepower dial'); const sh = D.sheet, key = async (k) => { D._paintSheet(); const q = D.sheetTargets[2 + ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Delete', '0', 'Set'].indexOf(k)]; await poke(a, q.x + q.w / 2, q.y + q.h / 2); };
    for (const k of ['3', '0', '7', 'Delete', '0', 'Set']) await key(k); ok(set.get('hpmax') === '300' && !sh.child, 'typed 300 ' + set.get('hpmax')); ok(sh.rows().find((r) => r.label === 'Horsepower dial').value === '300 hp', 'the row says it');
    await a.pick('Torque dial'); for (const k of ['0', '9', '9', 'Set']) await key(k); ok(sh.child && set.get('tqmax') === 'auto' && a.said.now.includes('From 100 to 1500'), 'too small: says so'); for (const k of ['0', 'Set']) await key(k); ok(set.get('tqmax') === '990', '990');
    await a.pick('Torque dial'); for (const k of ['1', '5', '0', '1', 'Set']) await key(k); ok(sh.child && set.get('tqmax') === '990' && a.said.now.includes('From 100 to 1500'), 'over 1500: says so'); for (const k of ['Delete', '0', 'Set']) await key(k); ok(!sh.child && set.get('tqmax') === '1500', '1500 is the most'); set.set('tqmax', '990', 'user');
    D.closeSheet(); await wait(300); ok(seen.HP.max === 300 && seen['LB-FT'].max === 990 && seen.HP.value > 290, 'the dials ' + seen.HP.max); ok(ends.slice(-3).join() === '300,990,30', 'their scales too ' + ends);
    set.set('units', 'metric'); await wait(300); ok(seen.PS.max === 300 && seen.Nm.max === 1340, 'in PS and Nm ' + seen.PS.max + ' ' + seen.Nm.max); set.set('units', 'us');
    // the controller: 4, 5, 0, Set, and back to automatic
    a.settings(); await wait(100); await a.pick('Horsepower dial'); const s2 = D.sheet, c = s2.child; for (const i of [4, 5, 11, 12]) { while (c.focus < i) c.move(1); while (c.focus > i) c.move(-1); await s2.press(); } ok(set.get('hpmax') === '450' && !s2.child, 'by the controller ' + set.get('hpmax'));
    await a.pick('Horsepower dial'); D._paintSheet(); const q = D.sheetTargets[1]; await poke(a, q.x + 40, q.y + 40); ok(set.get('hpmax') === 'auto', 'automatic again'); D.closeSheet(); a.close();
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
    a.car.raw(I.PT, 'ActualValueRPMWheel', { actualValueRPMWheelFLH: 65535, actualValueRPMwheelFRH: 0, actualValueRPMWheelRLH: 900, actualValueRPMWheelRRH: 'x' }); await wait(100); ok(!on(), 'no value is none'); a.close();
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
                const X = x / a.w, Y = y / a.h; if ((x >= q[0] && x < q[0] + q[2] && y >= q[1] && y < q[1] + q[3]) || (Math.hypot((X - 0.501) * 1590, ((Y - 0.447) * 1044) * 1.5) < 34) || (Y < 0.25 && X > 0.29 && X < 0.715) || Y > 0.89) kept++; }
            ok(body > a.w * a.h * 0.25 && !off && !kept && !clear, k + ' ' + file + ' the paint alone: ' + [body, off, kept, clear]);
        });
    });
    out = {}; p.tint(null); const same = Object.keys(out).every((i) => Buffer.compare(Buffer.from(out[i].d), Buffer.from(plain[i].d)) === 0); ok(same, 'Matte Black: the photo as it is');
    const a = await app({}); await until(() => a.hu.display.gpu && a.hu.display.active('MAIN') && a.said.last.length > 5, 4000, 'drawn'); await wait(300); a.settings(); await wait(100); await a.pick('Car color'); a.hu.display._paintSheet(); const n = a.hu.display.sheetTargets; ok(n.length === 25, 'Back and 24 colours'); const q = n[1 + 6]; await poke(a, q.x + q.w / 2, q.y + q.h / 2); await wait(80); ok(a.hu.settings.get('paint') === 'isle' && a.hu.display.sheet.child, 'a tap picks it');
    a.hu.display.sheet.move(1); await a.hu.display.sheet.press(); ok(a.hu.settings.get('paint') === 'urban', 'and the controller'); a.close();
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
