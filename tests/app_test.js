'use strict';
/**
 * app_test.js - the built app with a fake car, on this Node (the car's is 8):
 *   python3 kit/tools/build.py m_power && node tests/app_test.js [part of a test's name]
 * MP_SCREEN=7 runs all of it on iDrive 7's screen.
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
const power = (a) => { const l = a.said.last, at = (u) => l[l.indexOf(u) - 1]; return { hp: at('HP'), torque: at('LB-FT'), boost: at('PSI'), gear: l.filter((x) => x !== 'DEMO').pop() }; };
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
    ok(after(a, 'ENGINE OIL') === '198' && after(a, 'FUEL REMAINING') === '10.8' && after(a, 'GEAR') === '4' && after(a, 'ESTIMATED RANGE') === '236', 'the readings ' + a.said.last);
    ok(a.said.last.some((s) => /15447/.test(s)) && a.said.last.includes('G80 M3') && a.said.last.includes('MANUAL'), 'miles and car');
    ok(!/ethanol|balkan|bishal/i.test(a.said.last.join()), 'nothing that does not belong');
    ok(!a.said.last.includes('DEMO'), 'no DEMO on real values');
    // asked for: only what this page shows, about as often as told; nothing of the engine computer
    a.car.asks = {}; await wait(2000);
    const q = a.car.asks, k = (i, f) => q[i + '.' + f] || 0;
    near(k(I.V2, 'statusCarSpeed2'), 20, 4, 'speed ten times a second'); near(k(I.CDS, 'statusEngineTemperature'), 2, 1, 'oil once a second');
    ok(k(I.KOMBI, 'statusRangeTankStatus') <= 1, 'fuel rarely'); ok(!k(I.CDS, 'statusEngineSpeed2') && !k(I.FES, 'statusActualValueTorque2') && !k(I.FES, 'statusSwitchDriveDynamicSport2') && !k(I.DDS2, 'functionalLibraryData'), 'nothing it does not show ' + JSON.stringify(q));
    ok(a.car.requests.length === 0, 'no OBD requests');
    a.visible(false); await wait(60); a.car.asks = {}; await wait(700); ok(Object.keys(a.car.asks).length === 0, 'off the screen: nothing is asked');
    a.visible(true); await wait(400); ok(k(I.V2, 'statusCarSpeed2') >= 0 && a.car.asks[I.V2 + '.statusCarSpeed2'] > 0, 'and again on it');
    a.close();
});

test('power', async () => {
    const a = await app({ car: { rpm: 5252, nm: 400, psi: 18.4, gear: 3 } });
    await wait(200); await page(a, 1);
    await until(() => power(a).boost === '18.4', 2500, 'boost ' + JSON.stringify(power(a)));
    const p = power(a); near(Number(p.hp), 295, 1, 'horsepower'); near(Number(p.torque), 295, 1, 'torque'); ok(p.gear === '3' && a.said.last.includes('EST.'), 'gear, and EST.');
    a.car.asks = {}; a.car.requests = []; await wait(1500);
    const k = (i, f) => a.car.asks[i + '.' + f] || 0;
    ok(k(I.CDS, 'statusEngineSpeed2') > 10 && k(I.FES, 'statusActualValueTorque2') > 10 && !k(I.V2, 'statusCarSpeed2') && !k(I.CDS, 'statusEngineTemperature') && !k(I.KOMBI, 'statusRangeTankStatus') && !k(I.FES, 'statusSwitchDriveDynamicSport2'), 'only what it shows ' + JSON.stringify(a.car.asks));
    ok(a.car.requests.every((r) => r.target === 0x12 && r.sid === 1 && r.data.length === 1 && [0x70, 0x33].includes(r.data[0])), 'only the pressure PID found, and the outside air');
    a.car.set({ nm: -50 }); await wait(250); ok(power(a).torque === '0' && power(a).hp === '0', 'negative torque is 0');
    a.car.set({ psi: -8.2 }); await wait(250); near(Number(power(a).boost), -8.2, 0.1, 'under the outside air');
    a.hu.display.onTab(0); await wait(1200); a.car.requests = []; await wait(600); ok(a.car.requests.length === 0, 'back on Overview: no more OBD requests');
    a.close();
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
    ['VEHICLE SPEED', 'ENGINE OIL', 'FUEL REMAINING', 'GEAR', 'ESTIMATED RANGE'].forEach((l) => ok(after(a, l) === NONE, l + ' ' + after(a, l)));
    await page(a, 1); await wait(1300); const p = power(a); ok(p.hp === NONE && p.torque === NONE && p.boost === NONE && p.gear === NONE, JSON.stringify(p));
    a.close();
    for (const m of [I.V2, I.CDS, I.FES, I.KOMBI, I.INFO, I.PT, I.DDS, I.DDS2, I.COND]) {
        const b = await app({ missing: [m], car: { mph: 54, nm: 300, rpm: 4000, gear: 4 } }); await wait(450);
        ok(after(b, 'VEHICLE SPEED') === (m === I.V2 ? NONE : '54') && after(b, 'ENGINE OIL') === (m === I.CDS ? NONE : '199') && after(b, 'GEAR') === '4' && after(b, 'FUEL REMAINING') === (m === I.KOMBI ? NONE : '10.6'), 'without ' + m + ' ' + b.said.last);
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
    const on = () => (a.said.last.includes('HP') ? 1 : 0), W = HMI === 8 ? 2880 : 1920;
    const swipe = async (from, to) => { for (let i = 0; i <= 8; i++) { a.touch(i ? 2 : 1, from + (to - from) * i / 8, 300); await wait(8); } a.touch(3, to, 300); await wait(150); };
    await a.tab(1); await wait(100); ok(on() === 1, 'the Power tab'); await a.tab(0); await wait(100); ok(on() === 0, 'the Overview tab');
    await swipe(W * 0.7, W * 0.3); ok(on() === 1, 'swiped to Power'); await swipe(W * 0.3, W * 0.7); ok(on() === 0, 'and back'); await swipe(W * 0.3, W * 0.7); ok(on() === 0, 'nothing before Overview');
    await swipe(W * 0.7, W * 0.3); await swipe(W * 0.7, W * 0.3); await wait(100); ok(a.clicked().includes('BTN_SETTINGS'), 'and past Power: Settings');
    for (let i = 0; i < 40; i++) { a.touch(1, 300 + (i * 397) % (W - 400), 100 + (i * 131) % 500); a.touch(3, 300 + (i * 397) % (W - 400), 100 + (i * 131) % 500); if (i % 3 === 0) a.hu.display.onTab(i % 2); }
    await wait(300); a.hu.display.onTab(1); await wait(200); ok(on() === 1, 'forty quick taps later it still works'); a.close();
});

test('settings', async () => {
    const a = await app({ car: { mph: 54 } }); await wait(200); a.settings(); await wait(200);
    const sh = a.hu.display.sheet, labels = sh.rows().map((r) => r.label);
    ok(['Theme', 'Car model', 'Transmission', 'Boost source', 'Animations', 'Demo', 'Check page'].every((l) => labels.some((x) => x.indexOf(l) === 0)), 'the rows ' + labels);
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
    await until(() => box() === ALL, 6000, 'and gone again'); near(Date.now() - t, 5000, 400, 'after five seconds');
    a.hu.display.gpu.emit('closed'); await until(() => box() === BARS, 500, "the car's own strips touched");
    a.settings(); await wait(200); ok(box() === BARS, 'Settings keep the bars'); await wait(5200); ok(box() === BARS, 'as long as they are open'); a.hu.display.closeSheet(); await until(() => box() === ALL, 6000, 'closed');
    a.knob(1); await until(() => box() === BARS, 500, 'the controller brings them back'); a.hu.settings.set('fullscreen', false); await wait(5300); ok(box() === BARS, 'off'); a.close();
});

test('demo', async () => {
    const a = await app({ sets: { demo: true } }); await wait(400); ok(a.said.last.includes('DEMO'), 'Overview says DEMO');
    a.car.asks = {}; await page(a, 1); await wait(500); ok(a.said.last.includes('DEMO') && !Object.keys(a.car.asks).length && !a.car.requests.length, 'Power too, and nothing is asked of the car');
    a.settings(); await wait(150); ok(a.hu.display.tag() === 'DEMO', 'and over the settings'); a.hu.settings.set('demo', false); ok(a.hu.display.tag() === null, 'gone when off'); a.close();
    const spec = require(path.join(APP, 'kit', 'app-spec.json')); ok(spec.settings.find((s) => s.key === 'demo').default === false, 'off from the start');
});

test('the VIN stays inside', async () => {
    const said = [], VIN = 'WBS53AY02RF012345', l = {}; ['info', 'debug', 'warn', 'error'].forEach((k) => { l[k] = (...x) => said.push(x.map(String).join(' ')); });
    const a = await app({ vin: VIN, sets: { model: 'auto', gearbox: 'auto' }, log: l }); await until(() => a.said.last.includes('G80 M3') && a.said.last.includes('MANUAL'), 2500, 'found by itself');
    a.settings(); await wait(100); await a.pick('Check page'); await wait(300);
    const fs = require('fs'), files = fs.readdirSync(a.tmp).map((f) => fs.readFileSync(path.join(a.tmp, f)).toString('latin1')).join();
    ok(!said.join().includes('012345') && !files.includes('012345') && !a.said.now.concat(a.said.last).join().includes('012345'), 'not logged, not saved, not shown'); ok(said.join().includes('G80 M3'), 'only the model'); a.close();
    let k = 0; const b = await app({ sets: { model: 'auto', gearbox: 'auto' }, getVin: () => { k++; return new Promise(() => {}); } }); await until(() => b.said.last.includes('BMW'), 3000, 'no answer: BMW'); ok(k === 1, 'asked once, waiting'); b.close();
});

(async () => {
    const only = process.argv[2];
    for (const [name, fn] of tests) {
        if (only && name.indexOf(only) < 0) continue;
        const t = Date.now(); await fn(); console.log('ok   ' + name + '  (' + ((Date.now() - t) / 1000).toFixed(1) + ' s)');
    }
    assert.deepStrictEqual(errors.filter((e) => !/refused|no answer|request failed/.test(e)), []);
    console.log('iDrive ' + HMI + ', Node ' + process.version + ': ' + n + ' checks passed');
    process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
