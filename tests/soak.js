'use strict';
/**
 * soak.js - the app left running with a car driving: memory, frames and answers over time.
 *   node --expose-gc tests/soak.js [minutes, 31]      MP_SCREEN=7 for iDrive 7
 * A drive that never stops, a look at every page and at Settings now and then, the engine computer's answers uneven.
 */
const { open, wait } = require('./shot');
const { DemoDrive } = require('../dist/m_power/source/javascript/demo');
const minutes = Number(process.argv[2]) || 31;
(async () => {
    const said = [], log = { info() {}, debug() {}, warn(...x) { said.push(x.join(' ')); }, error(...x) { said.push(x.map((e) => (e && e.stack) || e).join(' ')); } };
    const a = await open({ hmi: process.env.MP_SCREEN === '7' ? 7 : 8, stream: '/dev/null', sets: { animations: true, theme: 'fiona' }, log });
    a.car.ecu.delay = () => 15 + Math.random() * 60 + (Math.random() < 0.01 ? 700 : 0);
    const drive = new DemoDrive(), t0 = Date.now(), marks = [];
    let frames = 0, spent = 0, worst = 0, step = 0;
    const own = a.hu.loopFn; a.hu.loopFn = async () => { const t = process.hrtime(); const r = await own(); const d = process.hrtime(t), ms = d[0] * 1e3 + d[1] / 1e6; frames++; spent += ms; worst = Math.max(worst, ms); return r; };
    const themes = ['fiona', 'kyalami', 'm_blue', 'stealth', 'night'];
    while (Date.now() - t0 < minutes * 60000) {
        const d = drive.at(Date.now(), { hp: 600, torque: 600 }, 'M');
        a.car.set({ mph: d.speed, rpm: d.rpm, gLong: d.gLong, gLat: d.gLat, coolF: d.coolant, nm: d.torque / 0.737562, psi: d.boost, gear: d.gear, litres: 40 - Math.floor((Date.now() - t0) / 120000) });
        await wait(100); step++;
        if (step % 300 === 0) a.hu.display.onTab((step / 300) % 3);
        if (step % 900 === 450) { a.settings(); await wait(1500); await a.pick('Check page'); await wait(3000); a.hu.display.closeSheet(); }
        // the car's colours: a finger along the headlight's bar, then a seat, picked over and over
        if (step % 900 === 750) {
            const d = a.hu.display, n = Math.floor(step / 900); a.settings(); await wait(200); await a.pick('Headlight color'); await wait(200);
            d._touch(1, 800, 276); for (let x = 800; x < 1500; x += 10) { d._touch(2, x, 276); await wait(15); } d._touch(3, 800 + n % 700, 276); await wait(200);
            d.closeSheet(); a.settings(); await a.pick('Seat color'); await wait(200); const q = d.sheetTargets[1 + n % 9]; await q.act(); await wait(300); d.closeSheet();
        }
        if (step % 1200 === 0) a.hu.settings.set('theme', themes[(step / 1200) % 5]);
        if (step % 1500 === 0) { a.visible(false); await wait(2000); a.visible(true); }
        if (step % 600 === 0) {
            if (global.gc) { global.gc(); global.gc(); }
            const m = process.memoryUsage();
            marks.push([m.heapUsed / 1048576, spent / frames]);
            console.log(((Date.now() - t0) / 60000).toFixed(1) + ' min  heap ' + (m.heapUsed / 1048576).toFixed(2) + ' MB  rss ' + (m.rss / 1048576).toFixed(0) + ' MB  ' + (spent / frames).toFixed(2) + ' ms a frame, worst ' + worst.toFixed(0) + '  requests ' + a.car.requests.length + ' (at once: ' + a.car.most + ')');
            a.car.requests.length = 0; frames = 0; spent = 0; worst = 0;
        }
    }
    const third = Math.max(2, Math.floor(marks.length / 3)), avg = (l, i) => l.reduce((x, y) => x + y[i], 0) / l.length, first = marks.slice(1, 1 + third), last = marks.slice(-third);
    const grew = avg(last, 0) - avg(first, 0), slower = avg(last, 1) / avg(first, 1);
    console.log('heap ' + (grew >= 0 ? '+' : '') + grew.toFixed(2) + ' MB from the first third to the last, frames ' + slower.toFixed(2) + ' x the time');
    if (said.length) console.log('said: ' + said.slice(0, 5).join(' | '));
    a.close();
    if (grew > 2 || slower > 1.5 || a.car.most > 1 || said.length) { console.log('FAILED'); process.exit(1); }
    console.log('Node ' + process.version + ': ran ' + minutes + ' minutes, passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
