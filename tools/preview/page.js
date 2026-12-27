/* The preview page: M Power itself, on a pretend head unit (iDrive 8 or 7) in a pretend car. */
(function () {
    'use strict';
    const F = window.MPOWER, $ = (id) => document.getElementById(id);
    const JS = '/app/source/javascript', DATA = '/app/data';
    const store = Node.memoryFs(F.text, F.binary);            // settings stay while the page is open, also from one iDrive to the other
    const view = $('screen'), g = view.getContext('2d');
    let run = null, playing = true, vt = 0, lastT = performance.now(), dead = false;

    /** Starts the app as the car would. hmi: 8 or 7. -> what the page needs of it */
    function start(hmi) {
        const T = Node.timers(), cache = {}, W = hmi === 7 ? 1920 : 2880, H = hmi === 7 ? 720 : 960;
        const process = { env: {}, pid: 1, platform: 'browser', cwd: () => DATA, uptime: () => performance.now() / 1000, memoryUsage: () => ({ rss: 0, heapUsed: 0, heapTotal: 0, external: 0 }), on() {}, version: 'preview' };
        const quiet = { info() {}, debug() {}, warn() {}, error: (...a) => console.error(...a) };
        const said = (l) => (...a) => { store.appendFileSync(DATA + '/m_power.log', new Date().toISOString() + ' ' + l + ' ' + a.join(' ') + '\n'); quiet[l.toLowerCase()](...a); };
        const log = { info: said('INFO'), warn: said('WARN'), error: said('ERROR'), debug() {} };

        /* the graphics renderer the app talks to: it draws on this page's canvas */
        class RenderClient extends Node.EventEmitter {
            constructor() { super(); this.ready = this.connected = false; this.native = true; this.touch = true; this.visible = false; this.waiting = false; this.info = null; }
            static available() { return true; }
            connect() { T.setImmediate(() => { this.ready = this.connected = true; this.screen = { w: W, h: H }; this.emit('ready', this.screen); }); return this; }
            place(p) { this.at = Object.assign({}, p); if (!this.c || this.c.width !== p.w || this.c.height !== p.h) this.c = Screen.canvas(p.w, p.h); }
            show(on) { this.visible = !!on; }
            frame(r) { if (!this.at) return false; play(this.c.getContext('2d'), r.words().slice(), this.at.scale, this.at.ox || 0, this.at.oy || 0); this.shown = true; return true; }
            grab() {} wheel() {} claim() {} dropLayer() {} reconnect() { return false; } close() {}
        }
        const special = {
            fs: store, path: Node.path, zlib: Node.zlib, events: Node.EventEmitter, net: {}, os: { tmpdir: () => '/tmp' },
            'oap-sdk': { getVin: () => Promise.resolve(F.vin) },
        };
        const load = (file) => {
            if (cache[file]) return cache[file].exports;
            const m = cache[file] = { exports: {} };
            if (file === JS + '/kit/renderd.js') { m.exports = { RenderClient, SOCKET: '', SOCKETS: [] }; return m.exports; }
            if (file === JS + '/kit/mgu.js') { m.exports = { run: (impl) => { app = impl; } }; return m.exports; }
            if (/\.json$/.test(file)) { m.exports = JSON.parse(store.readFileSync(file, 'utf8')); return m.exports; }
            if (!F.code[file]) throw new Error('no ' + file);
            const dir = Node.path.dirname(file);
            const need = (r) => { if (special[r]) return special[r]; if (r.charAt(0) !== '.') throw new Error('Cannot find module ' + r); const p = Node.path.join(dir, r); return load(F.code[p] || F.text[p] ? p : p + '.js'); };
            F.code[file](m.exports, need, m, file, dir, process, Node.Buffer, T.setTimeout, T.clearTimeout, T.setInterval, T.clearInterval, T.setImmediate, window);
            return m.exports;
        };
        let app = null, looping = null, busy = false;
        const kit = (n) => load(JS + '/kit/' + n + '.js'), spec = load(JS + '/kit/app-spec.json');
        const play = Screen.player(kit('record')), { Settings, wireSettings } = load(JS + '/kit/from-mgu.js')(DATA, log, spec);

        /* the head unit's side, as kit/mgu.js gives it to the app */
        const settings = new Settings(spec.settings), theme = () => kit('themes').theme(settings.get('theme')), acts = {}, rows = [];
        const comp = (n) => ({ on() {}, emit: () => { if (acts[n]) Promise.resolve().then(() => acts[n]({})).catch((e) => log.error(e && e.stack || e)); } });
        const ui = {
            image: (n, cv) => display.present(n, cv, () => Promise.resolve()), _image: () => Promise.resolve(), id8: hmi === 8, rhmi: { getByName: comp }, comp,
            text: async () => {}, cells: async () => {}, rows: async () => {}, selected: async () => {}, visible: async () => {}, enabled: async () => {}, checked: async () => {},
            onClick: (n, f) => { acts[n] = f; }, open: async () => {}, close: async () => {}, isVisible: (n) => n === 'MAIN', onVisible() {},
        };
        const { Display } = kit('display'), display = new Display(ui, log, spec, settings, theme);
        ui.display = display;
        const car = new (load('/tests/fakecar.js').FakeCar)({ manual: true });
        const ctx = {
            app: {}, ui, settings, log, spec, dataDir: DATA, display, widget: null, background: null, signals: car.signals(), theme,
            canvas: (w, h) => display.canvas(w, h), onTab(f) { display.onTab = f; }, onTap(f) { display.onTap = f; }, onTouch(f) { display.onTouch = f; }, sheet: (s) => display.openSheet(s),
            settingsRow(r) { rows.push(r); }, hideButton(id) { display.hideButton(id); }, onScroll(f) { display.onScroll = f; }, onLayout(f) { display.onLayout(f); }, onPanic() {},
            controller: { grab() {}, onInput() {} }, wheel: { hold() {}, onInput() {}, available: () => false },
            loop: (n, fps, f) => { looping = f; return { stop() {}, kick() {} }; },
            kitFirstRows: () => [], kitRows: kit('kitpages').kitRows({ panic: { on: false, set() {} }, saved: () => settings }).rows,
        };
        display.onTick(() => {});
        wireSettings(ctx, rows);
        load(JS + '/app.js');
        Promise.resolve(app.start(ctx)).catch((e) => log.error(e && e.stack || e));

        const drive = new (load(JS + '/demo.js').DemoDrive)(); drive.t0 = 0;
        const { LOOP } = load(JS + '/demo.js'); let ccu = 100;
        const turn = (k, press, tilt) => display._ccu({ frontRotaryEncoderOperation: k, frontRotaryEncoderPushButton: press || 0, frontRotaryEncoderDeflection: tilt || 0 });
        return {
            hmi, W, H, LOOP, settings, display, car, log,
            /** the car at moment t of the drive */
            drive(t) {
                const auto = settings.get('gearbox') === 'A', d = drive.at(t, { hp: 600, torque: 600, tank: 15.6 }, auto ? 'A' : 'M');
                if (car.o.manual === auto) { car.o.manual = !auto; car.v = {}; car.set(car.s); car.raw('de.bmw.infrastructure.VehicleCondition', 'VehicleCondition', { statusConditionVehicle: 10 }); }
                car.off = dead; car.ecu.load = d.load; car.ecu.mode = dead ? 'none' : 'ok';
                car.set({ mph: d.speed, rpm: d.rpm, nm: d.torque / 0.737562, oilF: d.oil, litres: Math.round(d.fuel * 3.785411784), km: Math.round(d.range / 0.621371), odoKm: Math.round(d.odo / 0.621371), psi: d.boost, gear: d.gear, coolF: d.coolant, outF: d.outside, gLong: d.gLong, gLat: d.gLat, avg: d.avg, time: d.time, tires: d.tires.map((x) => x.p), tireF: d.tires.map((x) => x.t) });
            },
            frame() { if (!looping || busy) return; busy = true; Promise.resolve(looping()).catch((e) => log.error(e && e.stack || e)).then(() => { busy = false; }); },
            picture() { const q = display.gpu; return q && q.c && q.visible && q.shown ? { c: q.c, x: q.at.x, y: q.at.y, whole: q.at.h >= H && hmi === 8 } : null; },
            touch(ph, x, y) { const q = display.gpu && display.gpu.at; if (q) display._touch(ph, (x - q.x - (q.ox || 0)) / q.scale, (y - q.y - (q.oy || 0)) / q.scale); },
            inside(x, y) { const q = display.gpu && display.gpu.at; return !!q && x >= q.x && y >= q.y && x < q.x + q.w && y < q.y + q.h && !(hmi === 7 && ((x < 84 && y < 530) || (x > 1340 && y < 76))); },
            outside() { if (display.onOutside) display.onOutside(); },
            knob(d) { if (!display.ccuLast) turn(ccu); ccu += d; turn(ccu); }, press() { if (!display.ccuLast) turn(ccu); turn(ccu, 1); turn(ccu); }, back() { if (!display.ccuLast) turn(ccu); turn(ccu, 0, 10); turn(ccu); },
            end() { T.end(); },
        };
    }

    /* BMW's own parts of the screen, only so that the app's place on it is right */
    const clock = () => { const d = new Date(), h = d.getHours() % 12 || 12; return h + ':' + (d.getMinutes() < 10 ? '0' : '') + d.getMinutes(); };
    function around(r) {
        g.fillStyle = '#000'; g.fillRect(0, 0, r.W, r.H);
        g.fillStyle = '#7d828c'; g.font = '500 30px system-ui, sans-serif'; g.textBaseline = 'middle';
        if (r.hmi === 8) {
            g.textAlign = 'left'; g.fillText('M Power', 60, 38); g.textAlign = 'right'; g.fillText(clock(), 2820, 38);
            g.textAlign = 'center'; g.fillText('BMW\u2019s own bar', 1440, 900);
        } else {
            g.textAlign = 'right'; g.fillText(clock(), 1880, 38);
            g.strokeStyle = '#7d828c'; g.lineWidth = 4; g.beginPath(); g.moveTo(50, 246); g.lineTo(32, 265); g.lineTo(50, 284); g.stroke();
        }
    }
    const text = (t) => { const s = Math.floor(t / 1000); return Math.floor(s / 60) + ':' + (s % 60 < 10 ? '0' : '') + s % 60; };
    function step(now) {
        const dt = Math.min(100, now - lastT); lastT = now;
        if (playing) vt = (vt + dt) % run.LOOP;
        run.drive(vt); run.frame();
        around(run);
        const p = run.picture();
        if (p) g.drawImage(p.c, p.x, p.y);
        if (document.activeElement !== $('time') || playing) $('time').value = vt;
        $('at').textContent = text(vt) + ' / ' + text(run.LOOP);
        requestAnimationFrame(step);
    }
    function choose(hmi) {
        if (run) run.end();
        run = start(hmi); window.preview = run;
        view.width = run.W; view.height = run.H;
        $('time').max = run.LOOP - 1;
        ['8', '7'].forEach((k) => $('i' + k).setAttribute('aria-pressed', String(Number(k) === hmi)));
    }

    /* touch, or the mouse in its place */
    const at = (e) => { const b = view.getBoundingClientRect(); return [(e.clientX - b.left) * run.W / b.width, (e.clientY - b.top) * run.H / b.height]; };
    let down = false;
    view.addEventListener('pointerdown', (e) => { const p = at(e); if (!run.inside(p[0], p[1])) { run.outside(); return; } down = true; view.setPointerCapture(e.pointerId); run.touch(1, p[0], p[1]); e.preventDefault(); });
    view.addEventListener('pointermove', (e) => { if (down) { const p = at(e); run.touch(2, p[0], p[1]); } });
    const up = (e) => { if (down) { down = false; const p = at(e); run.touch(3, p[0], p[1]); } };
    view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);

    $('i8').onclick = () => choose(8); $('i7').onclick = () => choose(7);
    const pause = () => { playing = !playing; $('play').textContent = playing ? 'Pause' : 'Play'; };
    $('play').onclick = pause;
    $('time').oninput = () => { vt = Number($('time').value); };
    $('dead').onclick = () => { dead = !dead; $('dead').setAttribute('aria-pressed', String(dead)); };
    $('left').onclick = () => run.knob(-1); $('right').onclick = () => run.knob(1); $('push').onclick = () => run.press(); $('back').onclick = () => run.back();
    document.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT') return;
        const k = { ArrowLeft: () => run.knob(-1), ArrowUp: () => run.knob(-1), ArrowRight: () => run.knob(1), ArrowDown: () => run.knob(1), Enter: () => run.press(), Escape: () => run.back(), ' ': pause }[e.key];
        if (k && !(e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' '))) { k(); e.preventDefault(); }
    });
    choose(8);
    requestAnimationFrame(step);
}());
