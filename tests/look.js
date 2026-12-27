'use strict';
/**
 * look.js - the same pictures every time, to see that a change left a screen as it was.
 *   node tests/look.js 8 <folder>              writes them (8: iDrive 8, 7: iDrive 7)
 *   node tests/look.js 8 <folder> <reference>  ... and compares them with an earlier folder, pixel by pixel
 * MP_PART=1/3 makes every third picture, for running the parts side by side.
 */
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { shot } = require('./shot');
const HMI = Number(process.argv[2]), dir = path.resolve(process.argv[3]), ref = process.argv[4];
const car = { mph: 54, rpm: 4200, nm: 420, oilF: 203, litres: 38, km: 412, odoKm: 24859, gear: '4', psi: 14.2, gLong: 0.42, gLat: -0.18 };
const jobs = {}, NAMES = ['overview', 'power', 'data'];
['fiona', 'kyalami', 'm_blue', 'stealth', 'night'].forEach((theme) => {
    [0, 1, 2].forEach((page) => (HMI === 8 ? [0, 1] : [0]).forEach((full) => {
        const n = [NAMES[page], theme].concat(full ? 'full' : []).join('-');
        jobs[n] = { theme, page, car, sets: full ? { fullscreen: true } : {} };
    }));
    jobs['settings-' + theme] = { theme, car, do: ['settings'] };
});
[0, 1, 2].forEach((page) => {
    const n = NAMES[page];
    jobs[n + '-metric'] = { page, car, sets: { units: 'metric' } };
    jobs[n + '-nodata'] = { page, nocar: true };
    jobs[n + '-old'] = { page, car, stale: page === 1 ? 7000 : 36000 };
    jobs[n + '-automatic'] = { page, car, carOpts: { manual: false }, sets: { gearbox: 'A', model: 'f90' } };
    jobs[n + '-other'] = { page, car, sets: { model: 'bmw' } };
    jobs[n + '-long'] = { page, car: { mph: 1999, rpm: 9999, nm: 1500, oilF: 392, litres: 120, km: 2500, odoKm: 1609340, gear: 'R', psi: 39 } };
    jobs[n + '-reverse'] = { page, car: Object.assign({}, car, { gear: 'R', psi: -8 }) };
});
['Theme', 'Units', 'Car model', 'Transmission', 'Boost source', 'Demo', 'Check page'].forEach((r) => { jobs['settings ' + r.toLowerCase()] = { car, do: ['settings', r], wait: 1200 }; });

(async () => {
    fs.mkdirSync(dir, { recursive: true });
    const part = (process.env.MP_PART || '1/1').split('/').map(Number);
    const names = Object.keys(jobs).filter((n, i) => i % part[1] === part[0] - 1 && (!process.env.ONLY || n.indexOf(process.env.ONLY) >= 0));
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
