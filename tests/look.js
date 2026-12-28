'use strict';
/**
 * look.js - the same pictures every time, to see that a change left a screen as it was.
 *   node tests/look.js 8 <folder>              writes them (8: iDrive 8, 7: iDrive 7)
 *   node tests/look.js 8 <folder> <reference>  ... and compares them with an earlier folder, pixel by pixel
 * MP_PART=1/3 makes every third picture, for running the parts side by side.
 */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { shot } = require('./shot');
const { ENGINE } = require('./fakecar');
const HMI = Number(process.argv[2]), dir = path.resolve(process.argv[3]), ref = process.argv[4];
const car = { mph: 54, rpm: 4200, nm: 420, oilF: 203, litres: 38, km: 412, odoKm: 24859, gear: '4', psi: 14.2, gLong: 0.42, gLat: -0.18 }, fuel = { flow: 11 };
const jobs = {}, NAMES = ['overview', 'power', 'data', 'fuelair', 'trips', 'timer', 'details', 'warmup', 'health'], PAGES = NAMES.map((n, i) => i);
['fiona', 'kyalami', 'm_blue', 'stealth'].forEach((theme) => {
    PAGES.forEach((page) => (HMI === 8 ? [0, 1] : [0]).forEach((full) => {
        const n = [NAMES[page], theme].concat(full ? 'full' : []).join('-');
        jobs[n] = { theme, page, car, sets: full ? { fullscreen: true } : {} };
    }));
    jobs['settings-' + theme] = { theme, car, do: ['settings'] };
});
PAGES.forEach((page) => {
    const n = NAMES[page];
    jobs[n + '-metric'] = { page, car, sets: { units: 'metric' } };
    jobs[n + '-nodata'] = { page, nocar: true };
    jobs[n + '-old'] = { page, car, stale: page === 1 ? 7000 : 36000 };
    jobs[n + '-automatic'] = { page, car, carOpts: { manual: false }, sets: { gearbox: 'A', model: 'f90' } };
    jobs[n + '-other'] = { page, car, sets: { model: 'bmw' } };
    jobs[n + '-long'] = { page, car: { mph: 620, rpm: 16000, nm: 1020, gLong: -2.95, gLat: 2.4, oilF: 392, litres: 120, km: 2500, odoKm: 1609340, avg: 99.9, gear: 'R', psi: 39 } };
    jobs[n + '-reverse'] = { page, car: Object.assign({}, car, { gear: 'R', psi: -8 }) };
});
['Theme', 'Units', 'Car model', 'Transmission', 'Demo', 'Check page'].forEach((r) => { jobs['settings ' + r.toLowerCase()] = { car, do: ['settings', r], wait: 1800 }; });

// the Check page's other parts (its targets: Back, then the parts), the list's end, a help page, and the settings by the controller
['boost', 'gear'].forEach((k, i) => { jobs['check ' + k] = { car, do: ['settings', 'Check page', { press: [2 + i, 1500] }] }; });
jobs['check nodata'] = { nocar: true, do: ['settings', 'Check page', { press: [2, 900] }] };
jobs['check gear used'] = { theme: 'm_blue', car: Object.assign({}, car, { gear: 'R' }), do: ['settings', 'Check page', { press: [3, 900] }] };
jobs['settings end'] = { car, do: ['settings', { scroll: 400 }], wait: 1200 };
jobs['settings help'] = { car, do: ['settings', { press: [1, 300] }] };
// the car's own colours: Overview in each, and the two pages that choose them
const CARS = [['black', '#ffffff'], ['silverstone', '#1e64ff'], ['ivory', '#ffd800'], ['fiona', '#1eff3c'], ['kyalami', '#ff7a00'], ['tartufo', '#ff1e1e'], ['yas', '#1ee6ff'], ['fjord', 'purple']];
CARS.forEach(([seats, lights]) => { jobs['overview-seats-' + seats] = { page: 0, car, sets: { seats, lights } }; });
['fiona', 'kyalami', 'm_blue', 'stealth'].forEach((theme, i) => {
    jobs['colors seats ' + theme] = { theme, car, sets: { seats: ['theme', 'theme', 'yas', 'ivory'][i] }, do: ['settings', 'Seat color'], wait: 400 };
    jobs['colors lights ' + theme] = { theme, car, sets: { lights: ['purple', '#ff7a00', '#ffffff', '#3cb48c'][i] }, do: ['settings', 'Headlight color'], wait: 1200 };
});
require('../apps/m_power/app.json').settings.find((s) => s.key === 'paint').options.forEach(([paint]) => { jobs['overview-paint-' + paint] = { page: 0, car, sets: { paint } }; });
['fiona', 'stealth'].forEach((theme) => { jobs['colors paint ' + theme] = { theme, car, sets: { paint: 'isle' }, do: ['settings', 'Car color'], wait: 400 }; });
jobs['dial pad'] = { car, sets: { hpmax: '475' }, do: ['settings', 'Horsepower dial'], wait: 300 };
jobs['dial pad typed'] = { theme: 'm_blue', car, do: ['settings', 'Horsepower dial', { press: [3, 100] }, { press: [2, 100] }, { press: [11, 100] }], wait: 300 };
// Power near its end, with the wheels spinning, with dials of its own, and in every gear
const hard = Object.assign({}, car, { rpm: 6400, nm: 640, psi: 24, slip: 0.2 });
['fiona', 'kyalami', 'm_blue', 'stealth'].forEach((theme) => { jobs['power-hot-' + theme] = { theme, page: 1, car: Object.assign({}, hard, { slip: 0 }), sets: { animations: true, hpmax: '600' }, wait: 1700 }; });
jobs['power-slip'] = { page: 1, car: hard, sets: { hpmax: '800' }, do: [{ spin: 0.2 }], wait: 50 };
if (HMI === 8) jobs['power-slip-full'] = { page: 1, car: hard, sets: { hpmax: '600', fullscreen: true, theme: 'm_blue' }, do: [{ spin: 0.2 }], wait: 50 };
['350', '475', '1250'].forEach((hpmax) => { jobs['power-dial-' + hpmax] = { page: 1, car, sets: { hpmax, tqmax: '330' } }; });
['N', '1', '2', '3', '5', '6'].forEach((gear) => { jobs['power-gear-' + gear] = { page: 1, car: Object.assign({}, car, { gear }) }; });
// Fuel & Air after a while, Trips with some behind it, and all three in Demo
const DAY = 86400000, now = Date.now(), one = (ago, mi, gal, min, top) => ({ start: now - ago, end: now - ago + min * 60000, mi, gal, fmi: mi, driveMs: min * 60000, idleMs: 180000, top, price: 3.89 });
const kept = { cur: one(24 * 60000, 14.2, 0.73, 24, 84), trips: [one(3 * DAY, 27.4, 1.35, 38, 88), one(2 * DAY, 1108.3, 58.49, 995, 151), one(DAY, 42.7, 1.94, 51, 92), one(9 * 3600000, 5.6, 0.28, 12, 58), one(5 * 3600000, 11.8, 0.61, 21, 79)],
    all: { n: 208, mi: 23911.7, gal: 1201.5, fmi: 23880, cost: 4673.8, open: 0 }, days: {}, step: 0.0036 };
kept.cur.end = now - 1000;
[0, 1, 2, 3].forEach((i) => { const d = new Date(now - i * DAY), k = [d.getFullYear(), ('0' + (d.getMonth() + 1)).slice(-2), ('0' + d.getDate()).slice(-2)].join('-'); kept.days[k] = { n: 3, mi: 61.6 * (i + 1), gal: 3.12 * (i + 1), fmi: 61.6 * (i + 1), cost: 12.13 * (i + 1), open: 0 }; });
const trips = { page: 4, car, trips: kept, sets: { price: '389' } };
jobs['trips-some'] = trips; jobs['trips-some-metric'] = Object.assign({}, trips, { sets: { price: '389', units: 'metric' }, theme: 'm_blue' });
// Timer with some runs behind it, and Health with its codes read
const t60 = [3.94, 4.02, 3.87, 4.11, 3.98], ran = t60.map((s, i) => ({ id: i + 1, at: now - (i + 1) * DAY / 3, kind: 'stand', result: { '0-30mph': Math.round((s * 0.44) * 100) / 100, '0-60mph': s, '0-100mph': Math.round(s * 2.17 * 100) / 100, em: Math.round((s + 3.9) * 100) / 100, qm: Math.round((s + 8.1) * 100) / 100 }, trap: { em: 149.7, qm: 188.3 }, vmax: 192, trace: [], shifts: [], slope: {}, slopeAll: 0.3 }));
ran.push({ id: 6, at: now - 2 * DAY, kind: 'brake', result: { '60-0mph': { m: 33.4, s: 2.51 } }, peakG: 1.18, vmax: 101, trace: [], shifts: [] });
jobs['timer-some'] = { page: 5, car: { mph: 0, rpm: 780, gear: 'N' }, files: { 'timer.json': { v: 1, seq: 7, runs: ran } }, wait: 1500 };
jobs['health-read'] = { page: 8, sets: { demo: true }, do: [{ key: 'health_read_codes' }, { wait: 1500 }] };
jobs['trips-off'] = Object.assign({}, trips, { sets: { trips: false } });
// (Fuel & Air for two minutes, so its lines are full)
[3, 4, 5, 6, 7, 8].forEach((page) => { jobs[NAMES[page] + '-demo'] = { page, sets: { demo: true, price: '389' }, wait: page === 3 ? 126000 : 400 }; });
if (HMI === 8) { jobs['trips-some-full'] = Object.assign({}, trips, { sets: { price: '389', fullscreen: true } });  }
jobs['price pad'] = { car, sets: { price: '389' }, do: ['settings', 'Gas price'], wait: 300 };
Object.keys(jobs).forEach((n) => { if (!jobs[n].nocar) jobs[n].ecu = Object.assign({ dids: jobs[n].page > 2 ? ENGINE : undefined }, fuel); if (jobs[n].page > 2 && !jobs[n].stale && !jobs[n].wait) jobs[n].wait = jobs[n].page === 4 ? 300 : jobs[n].page === 5 ? 9000 : 2600; });
// (the Data page: until each of the slow readings has been asked for)
Object.keys(jobs).forEach((n) => { if (jobs[n].page === 2 && !jobs[n].stale) jobs[n].wait = 1800; });

(async () => {
    fs.mkdirSync(dir, { recursive: true });
    const part = (process.env.MP_PART || '1/1').split('/').map(Number);
    const names = Object.keys(jobs).filter((n, i) => i % part[1] === part[0] - 1 && (!process.env.ONLY || process.env.ONLY.split(',').some((x) => n.indexOf(x) >= 0)));
    let bad = 0;
    for (const n of names) {
        const file = path.join(dir, n.replace(/ /g, '-') + '.png');
        await shot(file, Object.assign({ hmi: HMI }, jobs[n]));
        if (!ref) { console.log(n); continue; }
        const out = execFileSync('python3', ['-I', '-c', 'import sys\nfrom PIL import Image,ImageChops\na,b=[Image.open(f).convert("RGB") for f in sys.argv[1:3]]\nif a.size!=b.size: print("size",a.size,b.size)\nelse:\n d=ImageChops.difference(a,b).convert("L").point(lambda v:255 if v>2 else 0)\n print(d.getbbox() or "same")', file, path.join(ref, path.basename(file))]).toString().trim();
        if (out !== 'same') bad++;
        console.log((out === 'same' ? 'same      ' : 'DIFFERENT ') + n + (out === 'same' ? '' : ' at ' + out));
    }
    console.log(ref ? names.length + ' pictures, ' + bad + ' different' : names.length + ' pictures');
    process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
