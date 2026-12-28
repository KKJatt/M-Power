'use strict';
/**
 * shot.js - a picture of the app as the car's renderer draws it: the built app on a stubbed head unit with a fake car,
 * and mgu-render's offline mode (the Store's own renderer, built for the PC).
 *
 *   MGU_RENDER=<mgu-render> node tests/shot.js out.png '{"hmi":8,"page":1,"theme":"stealth","sets":{},"car":{"mph":54},"do":["settings"]}'
 *   (a list of jobs on stdin with "-" as the first word: [{ "out": ..., ... }, ...])
 */
const path = require('path'), fs = require('fs'), os = require('os');
const { execFileSync } = require('child_process');
const { FakeCar } = require('./fakecar');
const APP = path.join(__dirname, '..', 'dist', 'm_power');
const quiet = { info() {}, debug() {}, warn: (...a) => { if (!/no getVin|not available/.test(a.join())) console.warn(...a); }, error: console.error };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** One running app: { hu, car, frame(), tap(x, y) in the page's pixels, close() } */
async function open(job) {
    process.setMaxListeners(0);             // (each app opened here saves its trips when the process ends)
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mp-')), stream = job.stream || path.join(tmp, 'stream');
    process.env.MGU_RENDERD_FILE = stream;
    // (saved: the settings file a car already has, read as the car reads it)
    if (job.saved) fs.writeFileSync(path.join(tmp, 'settings.json'), JSON.stringify(job.saved));
    // (files: other files the app finds in its data folder, by name)
    Object.keys(job.files || {}).forEach((n) => fs.writeFileSync(path.join(tmp, n), typeof job.files[n] === 'string' ? job.files[n] : JSON.stringify(job.files[n])));
    if (job.trips) fs.writeFileSync(path.join(tmp, 'trips.json'), typeof job.trips === 'string' ? job.trips : JSON.stringify(job.trips));
    process.env.MGU_RENDERD_SCREEN = job.hmi === 7 ? '1920x720' : '2880x960';
    Object.keys(require.cache).forEach((k) => { if (k.indexOf(APP) === 0 || /hu-stub/.test(k)) delete require.cache[k]; });
    const { headUnit } = require('../kit/tools/hu-stub');
    // (an app closed goes on in the background of the test: it says nothing any more)
    const said0 = job.log || quiet, log = {}; let closed = false;
    ['info', 'debug', 'warn', 'error'].forEach((k) => { log[k] = (...x) => { if (!closed) said0[k](...x); }; });
    const hu = headUnit(APP, { dataDir: tmp, fresh: !job.saved, log, image: () => Promise.resolve(), sets: job.bare ? {} : Object.assign({ demo: false, animations: false, model: 'g80', gearbox: 'M', theme: job.theme || 'fiona' }, job.sets) });
    const real = console.log; console.log = () => {};
    const car = new FakeCar(Object.assign({ manual: true }, job.carOpts));
    if (job.missing) car.missing = job.missing;
    if (job.silent) car.silent = job.silent;
    if (job.ecu) Object.assign(car.ecu, job.ecu);
    if (job.nocar) car.off = true;
    if (job.car) car.set(job.car);
    (job.raws || []).forEach((r) => car.raw(r[0], r[1], r[2]));
    hu.ctx.signals = car.signals();
    const visH = [], clicks = []; let ccu = 100;
    hu.ctx.ui.rhmi = { getByName: (id) => ({ emit: () => clicks.push(id) }) };
    hu.ctx.ui.onVisible = (fn) => visH.push(fn);
    // the BMW SDK: only getVin is used. Each app keeps its own: one closed before may still ask again, and must not reach this one's
    const Module = require('module'), load = Module._load;
    Module._load = function (r, from) { return r === 'oap-sdk' ? (from.sdk = from.sdk || { getVin: job.getVin || (() => (job.vin ? Promise.resolve(job.vin) : Promise.reject(new Error('no getVin')))) }) : load.apply(this, arguments); };
    // the words of the newest frame, for the tests
    const { Recorder } = require(path.join(APP, 'source', 'javascript', 'kit', 'record')), said = { now: [], last: [], frames: 0, blank: [], box: [], boxes: [] };
    const fonts = require(path.join(APP, 'source', 'javascript', 'kit', 'fonts'));
    const text = Recorder.prototype.text;
    Recorder.prototype.text = function (s, x, y, size, c, o) {
        said.now.push(String(s));
        // where its letters stand: [text, left, right, top, baseline]
        { const q = o || {}, w = this.textWidth(s, size, q), l = q.align === 'center' ? x - w / 2 : q.align === 'right' ? x - w : x; said.box.push([String(s), l, l + w, y - size * 0.7, y, this]); }
        // a character its font has no drawing of would be blank on the screen
        const f = fonts.get((o && o.font) || 'label', size, String(s));
        for (const ch of String(s)) if (!f.glyphs[ch.codePointAt(0)]) said.blank.push(ch + ' in ' + s + ' (' + ((o && o.font) || 'label') + ')');
        return text.apply(this, arguments); };
    const present = hu.ctx.ui.image;
    hu.ctx.ui.image = (n, cv) => { said.last = said.now; said.now = []; said.boxes = said.box.filter((b) => b[5] === cv); said.box = []; said.frames++; return present.call(hu.ctx.ui, n, cv); };
    hu.start();
    console.log = real;
    const frame = async () => { await hu.loopFn(); };
    const timer = setInterval(frame, 15);
    const px = (x, y) => { const a = hu.display.pageArea() || { ox: 0, oy: 0, scale: 1 }; return [(x - a.ox) / a.scale, (y - a.oy) / a.scale]; };
    const touch = (ph, x, y) => { const p = px(x, y); hu.display._touch(ph, p[0], p[1]); };
    return {
        hu, car, tmp, stream, frame, touch, said,
        clicked: () => clicks,
        /** the controller: turned by d, or pressed */
        knob(d, press) { const m = (k, b) => ({ frontRotaryEncoderOperation: k, frontRotaryEncoderPushButton: b, frontRotaryEncoderDeflection: 0 }); if (!hu.display.ccuLast) hu.display._ccu(m(ccu, 0)); ccu += d; hu.display._ccu(m(ccu, press ? 1 : 0)); if (press) hu.display._ccu(m(ccu, 0)); },
        visible(on) { visH.forEach((fn) => fn('MAIN', on)); },
        async tap(x, y) { touch(1, x, y); touch(3, x, y); await wait(40); },
        async tab(i) { const q = hu.display.chromeRec.tabRects.find((r) => r.i === i); await this.tap(q.x + q.w / 2, q.y + q.h / 2); },
        /** presses what a page drew under this name */
        async press(key) { const q = (hu.display.pageTargets || []).find((x) => x.key === key); if (!q) throw new Error('nothing to press: ' + key); q.run(); await wait(120); },
        // (a test can get here before the renderer's 'ready', one turn after the start, has placed the screen)
        settings() { if (!hu.display.place) hu.display._place(); hu.display.openSheet(require('../kit/runtime/sheet').listSheet(hu.ctx.settings, 'Settings', { version: hu.ctx.spec.version, extra: () => hu.settingsRows })); hu.display.sheet.settings = true; },
        async pick(label) { const sh = hu.display.sheet, i = sh.rows().findIndex((r) => r.label === label); if (i < 0) throw new Error('no row ' + label); sh.focus = i; await sh.choose(); await wait(120); },
        shoot(out) {
            clearInterval(timer); closed = true;
            const pam = path.join(tmp, 'x.pam');
            execFileSync(process.env.MGU_RENDER || '/home/user/tools/store-run/native/mgu-render/build/host/mgu-render', ['--replay', stream, '--out', pam],
                { env: Object.assign({}, process.env, { EGL_PLATFORM: 'surfaceless', LIBGL_ALWAYS_SOFTWARE: '1' }), stdio: 'pipe' });
            execFileSync('python3', ['-I', '-c', 'import sys\nfrom PIL import Image\nd=open(sys.argv[1],"rb").read()\ne=d.index(b"ENDHDR\\n")+7\nh=dict(l.split(b" ",1) for l in d[:e].split(b"\\n") if b" " in l)\nw,hh=int(h[b"WIDTH"]),int(h[b"HEIGHT"])\nim=Image.frombytes("RGBA",(w,hh),d[e:])\nb=Image.new("RGBA",im.size,(0,0,0,255));b.alpha_composite(im);b.convert("RGB").save(sys.argv[2])', pam, out]);
        },
        close() { closed = true; clearInterval(timer); if (hu.display.sheet) hu.display.closeSheet(); if (said.blank.length) throw new Error('no drawing for: ' + Array.from(new Set(said.blank)).join(', ')); hu.display.gpu && hu.display.gpu.close && hu.display.gpu.close(); fs.rmSync ? fs.rmSync(tmp, { recursive: true, force: true }) : 0; },
    };
}

async function shot(out, job) {
    const a = await open(job);
    if (job.early) { await wait(job.early); a.shoot(out); a.close(); return; }
    await wait(500);
    if (job.page) { a.hu.display.onTab(job.page); await wait(500); }
    if (job.car) { a.car.set(job.car); await wait(450); }
    if (job.stale) { a.car.off = true; await wait(job.stale); }
    for (const d of job.do || []) {
        if (d === 'settings') { a.settings(); await wait(250); } else if (typeof d === 'string') await a.pick(d);
        else if (d.key) await a.press(d.key);
        else if (d.tap) await a.tap(d.tap[0], d.tap[1]); else if (d.set) { a.hu.settings.set(d.set[0], d.set[1]); await wait(400); } else if (d.wait) await wait(d.wait); else if (d.press) { const q = a.hu.display.sheetTargets[d.press[0]]; await q.act(); await wait(d.press[1] || 200); }
        else if (d.spin) { for (let i = 0; i < 40; i++) { a.car.set({ slip: d.spin }); await wait(25); } }   // the wheels' speeds keep coming
        else if (d.scroll) { for (let i = 0; i < 10; i++) { a.hu.display.sheet.scroll(d.scroll / 10); a.hu.display._paintSheet(); await wait(20); } a.hu.display.sheet.release(); await wait(300); }
    }
    if (job.wait) await wait(job.wait);
    a.shoot(out);
    a.close();
}

module.exports = { open, shot, wait, quiet };
if (require.main === module) {
    (async () => {
        const jobs = process.argv[2] === '-' ? JSON.parse(fs.readFileSync(0, 'utf8')) : [Object.assign({ out: process.argv[2] }, JSON.parse(process.argv[3] || '{}'))];
        for (const j of jobs) { await shot(j.out, j); console.log(j.out); }
        process.exit(0);
    })().catch((e) => { console.error(e); process.exit(1); });
}
