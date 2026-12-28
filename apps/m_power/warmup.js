'use strict';
/**
 * warmup.js - the Warm Up page: oil, coolant and gearbox temperatures, when all of them are warm, and the times the engine
 * was revved past the safe limit before its oil was warm. Engine starts are still counted and saved, but no longer shown.
 */
const fs = require('fs');
const path = require('path');
const { steady } = require('./kit/steady');
const { commas } = require('./units');
const { backdrop, demoTag } = require('./backdrop');
const { isNum, toneColor, day, when, button } = require('./common');
const { withAlpha } = require('./kit/canvas');

const RUN_RPM = 400, STOP_RPM = 300;
const OFF_MS = 30000, OIL_WAIT_MS = 30000, OIL_FRESH_MS = 30000;
const SEEN_MS = 60000, RESUME_MS = 10 * 60000;    // how often a running engine is noted, and how soon after it the app was only opened again
const COLD_C = 40, WARM_OIL_C = 80;
const COLD_LIMIT_RPM = 3500, REDLINE_RPM = 7200;
const REARM_RPM = 500, PEAK_SAVE_MS = 1000;     // back this far under the limit, the next time past it counts again
const LAST = 8;

// each temperature of the page, in C: warm from, hot from
const TEMPS = [['oil', 'Engine oil', WARM_OIL_C, 135], ['coolant', 'Coolant', WARM_OIL_C, 118], ['gearbox', 'Gearbox oil', 60, 125]];
const BAR_C = [0, 150];
const ETA_WINDOW_MS = 180000, ETA_STEP_MS = 5000, ETA_SPAN_MS = 60000, ETA_GAP_MS = 60000, ETA_RISE_F = 3.5, ETA_MOST_MIN = 30;

const EGS = 0x18, POLL_MS = 5000, SLOW_MS = 30000, FRESH_MS = 20000;
const DIDS = [
    { did: 0x6000, offset: -40, sure: true },
    { did: 0xDA12, offset: -48, sure: false },
];
const ABSENT = [0x11, 0x12, 0x31];
const MIN_C = -40, MAX_C = 160, MOVE_C = 1;

const toF = (c) => (isNum(c) ? c * 1.8 + 32 : null);
const toC = (f) => (isNum(f) ? (f - 32) / 1.8 : null);
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

/** Rev threshold while oil is below operating temperature, climbing from 30 C to warm. */
function coldRevLimit(oilC) {
    if (!isNum(oilC)) return null;
    if (oilC >= WARM_OIL_C) return REDLINE_RPM;
    const f = clamp((oilC - 30) / (WARM_OIL_C - 30), 0, 1);
    return Math.round((COLD_LIMIT_RPM + (REDLINE_RPM - COLD_LIMIT_RPM) * f) / 100) * 100;
}

/** How long until a temperature gets to a mark, from how fast it has risen over the last minutes. */
class Eta {
    constructor() { this.a = []; }
    add(f, now) {
        if (!isNum(f)) return;
        const a = this.a, last = a[a.length - 1];
        if (last && now - last.t > ETA_GAP_MS) a.length = 0;
        if (a.length && now - a[a.length - 1].t < ETA_STEP_MS) return;
        a.push({ t: now, f });
        while (now - a[0].t > ETA_WINDOW_MS) a.shift();
        // (after a dip, as when the thermostat opens: from its lowest point on)
        let low = 0;
        a.forEach((q, i) => { if (q.f < a[low].f) low = i; });
        a.splice(0, low);
    }
    /** Whole minutes to targetF, or null while it cannot be told */
    minutes(targetF, now) {
        const a = this.a, n = a.length;
        if (n < 2 || now - a[n - 1].t > ETA_GAP_MS) return null;
        const span = a[n - 1].t - a[0].t;
        if (span < ETA_SPAN_MS || a[n - 1].f - a[0].f < ETA_RISE_F) return null;
        // (the slope of the line through all of them: the car sends whole degrees)
        let mt = 0, mf = 0, top = 0, bottom = 0;
        a.forEach((q) => { mt += q.t / n; mf += q.f / n; });
        a.forEach((q) => { top += (q.t - mt) * (q.f - mf); bottom += (q.t - mt) * (q.t - mt); });
        if (!(top > 0)) return null;
        const min = Math.max(1, Math.ceil((targetF - a[n - 1].f) / (top / bottom) / 60000));
        return min <= ETA_MOST_MIN ? min : null;
    }
}

/** A reading that counts once it has moved by MOVE_C from the first value seen (unless sure). */
class Moving {
    constructor(sure) {
        this.sure = !!sure;
        this.first = null;
        this.moved = this.sure;
        this.v = null;
        this.at = -1e9;
    }
    put(v, now) {
        if (!isNum(v) || v < MIN_C || v > MAX_C) return;
        if (this.first === null) this.first = v;
        if (Math.abs(v - this.first) >= MOVE_C) this.moved = true;
        this.v = v;
        this.at = now;
    }
    get(now) {
        return this.moved && this.v !== null && now - this.at < FRESH_MS ? this.v : null;
    }
}

/** Gearbox oil temperature from the gearbox control unit (0x18: 22 6000, else 22 DA12) or vehicle signal. */
class Gearbox {
    constructor(link, log) {
        this.link = link;
        this.log = log;
        this.egs = DIDS.map((d) => Object.assign({ gone: false, val: new Moving(d.sure) }, d));
        this.sig = new Moving(false);
        this.active = false;
        this.silent = 0;
        this.failed = 0;
        this.timer = null;
        this.busy = false;
        this.logged = {};
    }
    onSignal(v, now) {
        const raw = v && v.valueTemperatureTransmissionOil;
        if (typeof raw === 'number' && raw >= 0 && raw !== 255) {
            this.sig.put(raw - 48, isNum(now) ? now : steady());
            this._once('sig', 'gearbox: signal oil ' + raw);
        }
    }
    setActive(on) {
        const want = !!on;
        if (want === this.active) return;
        this.active = want;
        if (!want) {
            clearTimeout(this.timer);
            this.timer = null;
            return;
        }
        this._next(120);
    }
    temp(now) {
        const p = this._pick(isNum(now) ? now : steady());
        return p ? p.v : null;
    }
    tempF(now) {
        const c = this.temp(now);
        return c === null ? null : toF(c);
    }
    source(now) {
        const p = this._pick(isNum(now) ? now : steady());
        return p ? p.name : null;
    }
    detail(now) {
        const p = this._pick(isNum(now) ? now : steady());
        if (p) return p.detail;
        if (this.egs.every((e) => e.gone)) return 'Signal only';
        return null;
    }
    _pick(now) {
        for (let i = 0; i < this.egs.length; i++) {
            const e = this.egs[i], v = e.val.get(now);
            if (v !== null) return { v, name: 'EGS', detail: 'EGS ' + e.did.toString(16).toUpperCase() };
        }
        const v = this.sig.get(now);
        return v !== null ? { v, name: 'signal', detail: 'Vehicle signal' } : null;
    }
    _next(ms) {
        clearTimeout(this.timer);
        if (!this.active) { this.timer = null; return; }
        this.timer = setTimeout(() => this._poll(), ms);
        if (this.timer.unref) this.timer.unref();
    }
    async _poll() {
        clearTimeout(this.timer);
        this.timer = null;
        if (!this.active || this.busy) return;
        const ask = this.egs.filter((e) => !e.gone);
        if (!ask.length) {
            this._once('noegs', 'gearbox: control unit has no oil temperature identifier');
            return;
        }
        if (!this.link || !this.link.ready) { this._next(1000); return; }
        this.busy = true;
        if (this.link.wake) this.link.wake(EGS);
        const e = ask.find((x) => x.val.v !== null) || ask[0];
        let r = null;
        try {
            r = await this.link.read(EGS, e.did, 1500);
        } catch (err) {
            this.busy = false;
            this._once('err', 'gearbox: ' + (err && err.message || err));
            this.failed++;
            this._next(this.failed >= 15 ? SLOW_MS : 2000);
            return;
        }
        this.busy = false;
        if (!this.active || r === undefined) return;
        const now = steady();
        this.failed = 0;
        if (r && r[0] === 0x62 && r.length >= 4 && ((r[1] << 8) | r[2]) === e.did) {
            this.silent = 0;
            e.val.put(r[3] + e.offset, now);
            this._once('egs' + e.did, 'gearbox: EGS ' + e.did.toString(16).toUpperCase() + ' -> ' + (r[3] + e.offset) + ' deg C');
            this._next(POLL_MS);
        } else if (r && r[0] === 0x7F) {
            this.silent = 0;
            if (ABSENT.indexOf(r[2]) >= 0) {
                e.gone = true;
                if (this.log && this.log.info) this.log.info('gearbox: EGS has no ' + e.did.toString(16).toUpperCase());
            } else {
                this._once('nrc' + r[2], 'gearbox: EGS refused ' + e.did.toString(16).toUpperCase() + ' (NRC ' + r[2].toString(16) + ')');
            }
            this._next(e.gone ? 100 : POLL_MS);
        } else {
            this._once('none', 'gearbox: no answer from gearbox unit (' + e.did.toString(16).toUpperCase() + ')');
            this.silent++;
            this._next(this.silent >= 3 ? SLOW_MS : POLL_MS);
        }
    }
    _once(key, msg) {
        if (!this.logged[key]) {
            this.logged[key] = true;
            if (this.log && this.log.info) this.log.info(msg);
        }
    }
}

/** Engine starts, how many came with cold oil (< 40 C), and each cold run that exceeded the cold rev limit (hits: when, oil, highest rpm). */
class ColdStarts {
    constructor(o) {
        const opts = o || {};
        this.file = opts.dataDir ? path.join(opts.dataDir, 'warmup.json') : null;
        this.log = opts.log;
        this.limit = opts.limit || coldRevLimit;
        this.warm = opts.warm || (() => WARM_OIL_C);
        this.now = opts.now || steady;
        this.wall = opts.wall || Date.now;
        this.oilC = null; this.oilT = -Infinity;
        this.drive = null;              // true: the car says a drive goes on, false: it ended, null: it does not say
        this.running = false;
        this.stoppedAt = -Infinity;
        this.run = null;
        this.ver = 0;
        this.s = this._load();
    }
    _empty() {
        return { starts: 0, cold: 0, revved: 0, since: this.wall(), seen: 0, last: [], hits: [] };
    }
    _load() {
        if (!this.file) return this._empty();
        try {
            const j = JSON.parse(fs.readFileSync(this.file, 'utf8'));
            if (j && isNum(j.starts) && j.starts >= 0 && Array.isArray(j.last)) {
                return {
                    starts: j.starts,
                    cold: isNum(j.cold) ? j.cold : 0,
                    revved: isNum(j.revved) ? j.revved : 0,
                    since: isNum(j.since) ? j.since : this.wall(),
                    seen: isNum(j.seen) ? j.seen : 0,
                    last: j.last.filter((r) => r && isNum(r.at) && isNum(r.oil)).slice(0, LAST).map((r) => ({
                        at: r.at,
                        oil: r.oil,
                        cold: !!r.cold,
                        revved: !!r.revved,
                    })),
                    // (a file of an earlier version has no list of its own: the starts it marked as revved)
                    hits: (Array.isArray(j.hits) ? j.hits : j.last.filter((r) => r && r.revved)).filter((r) => r && isNum(r.at) && isNum(r.oil)).slice(0, LAST)
                        .map((r) => ({ at: r.at, oil: r.oil, rpm: isNum(r.rpm) ? r.rpm : null })),
                };
            }
        } catch (e) {}
        return this._empty();
    }
    save() {
        if (!this.file) return;
        try {
            const tmp = this.file + '.' + process.pid + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(this.s));
            fs.renameSync(tmp, this.file);
        } catch (e) {
            if (this.log && this.log.warn) this.log.warn('warmup save: ' + e);
        }
    }
    stats() { return this.s; }
    reset() {
        this.s = this._empty();
        this.run = this.running ? { counted: true, revved: true } : null;       // (the start before the reset is not counted again)
        this.ver++;
        this.save();
    }
    oil(c, now) {
        if (!isNum(c)) return;
        const t = isNum(now) ? now : this.now();
        this.oilC = c; this.oilT = t;
        const r = this.run;
        if (r && !r.counted && t - r.t0 <= OIL_WAIT_MS) this._count(c);
    }
    oilF(f, now) {
        const c = toC(f);
        if (isNum(c)) this.oil(c, now);
    }
    _oilNow(t) { return isNum(this.oilC) && t - this.oilT <= OIL_FRESH_MS ? this.oilC : null; }
    /** The oil is needed: 'now' for a start not counted yet, 'on' while a cold engine warms up, else '' */
    wantsOil(now) {
        const r = this.run;
        if (!r || !this.running) return '';
        if (!r.counted) return now - r.t0 <= OIL_WAIT_MS ? 'now' : '';
        return isNum(this.oilC) && this.oilC < this.warm() ? 'on' : '';
    }
    /** What the car says of itself: a drive goes on, or it is over (then the engine is off, whether or not its speed was sent) */
    driving(on, now) {
        this.drive = !!on;
        if (!on) { this.over = true; if (this.running) { this.running = false; this.stoppedAt = isNum(now) ? now : this.now(); } }
    }
    /** away: M Power is not on the screen. Whether the engine runs is followed, but nothing is counted: not then, and not as a start on coming back */
    rpm(r, now, away) {
        if (!isNum(r)) return;
        const t = isNum(now) ? now : this.now();
        if (!this.running && r > RUN_RPM) {
            this.running = true;
            // (the engine stopping by itself at a light is no new start: the car's drive goes on)
            const again = !this.run || (t - this.stoppedAt >= OFF_MS && (this.drive === null || this.over));
            // (opened again during a drive: that engine start is counted already)
            const gap = this.wall() - this.s.seen;
            if ((!this.run && gap >= 0 && gap < RESUME_MS) || (again && away)) this.run = { counted: true, revved: true };
            else if (again) {
                this.run = { t0: t, at: this.wall(), oil: null, cold: false, revved: false, counted: false };
                const c = this._oilNow(t);
                if (c !== null) this._count(c);
            }
            this.over = false;
        } else if (this.running && r < STOP_RPM) {
            this.running = false;
            this.stoppedAt = t;
            if (this.run && this.run.hit) { this.run.hit = null; this.save(); }
        }
        if (this.running && Math.abs(this.wall() - this.s.seen) >= SEEN_MS) { this.s.seen = this.wall(); this.save(); }
        if (!away) this._revs(r, t);
    }
    /** Each time the revs go past the safe limit of a cold engine: counted, and kept with its oil and highest rpm.
     *  (A drive whose start is not in the count, opened again or begun while left, is counted here like any other.) */
    _revs(r, t) {
        const run = this.run, oil = this._oilNow(t);
        if (!this.running || !run || !run.counted || oil === null) return;
        const cold = oil < this.warm(), lim = cold ? this.limit(oil) : null;
        if (run.hit) {
            if (!cold || r < lim - REARM_RPM) { run.hit = null; this.save(); return; }
            if (r < run.hit.rpm + 100) return;
            run.hit.rpm = Math.round(r);
            this.ver++;
            if (t - run.savedT >= PEAK_SAVE_MS) { run.savedT = t; this.save(); }
        } else if (isNum(lim) && r > lim) {
            run.revved = true;
            this.s.revved += 1;
            if (run.entry) run.entry.revved = true;
            run.hit = { at: this.wall(), oil: Math.round(oil), rpm: Math.round(r) };
            run.savedT = t;
            this.s.hits = [run.hit].concat(this.s.hits).slice(0, LAST);
            this.ver++;
            this.save();
        }
    }
    _count(c) {
        const r = this.run;
        r.counted = true;
        r.oil = Math.round(c);
        r.cold = c < COLD_C;
        const entry = { at: r.at, oil: r.oil, cold: r.cold, revved: r.revved };
        r.entry = entry;
        this.s.starts += 1;
        if (r.cold) this.s.cold += 1;
        this.s.last = [entry].concat(this.s.last).slice(0, LAST);
        this.ver++;
        this.save();
    }
}

function demoColdStarts(nowWall) {
    const H = 3600000, D = 86400000;
    return {
        starts: 24,
        cold: 15,
        revved: 2,
        since: nowWall - 18 * D,
        hits: [{ at: nowWall - D - 2 * H, oil: 18, rpm: 5200 }, { at: nowWall - 9 * D - 5 * H, oil: 44, rpm: 6100 }],
        last: [
            { at: nowWall - 25 * 60000, oil: 22, cold: true, revved: false },
            { at: nowWall - 5 * H, oil: 64, cold: false, revved: false },
            { at: nowWall - D - 2 * H, oil: 18, cold: true, revved: true },
            { at: nowWall - 2 * D - 4 * H, oil: 26, cold: true, revved: false },
            { at: nowWall - 3 * D - H, oil: 71, cold: false, revved: false },
        ],
    };
}

const SMALL = { font: 'label' }, BOLD = { font: 'bold' }, NUM = { font: 'num' };
let confirmUntil = 0;

/** Words and values shown on the Warm Up page. */
function texts(d) {
    const U = d.units, w = d.warmup || {};
    const oilF = isNum(w.oilF) ? w.oilF : null, limit = coldRevLimit(toC(oilF));
    const tempStr = (f) => (isNum(f) ? U.text('°F', f) : '--');
    const tempFromC = (c) => tempStr(toF(c));
    const unitT = U.name('°F');
    const frac = (c) => Math.round(clamp((c - BAR_C[0]) / (BAR_C[1] - BAR_C[0]), 0, 1) * 500) / 500;

    const cards = TEMPS.map(([key, name, warmC, hotC]) => {
        const f = isNum(w[key + 'F']) ? w[key + 'F'] : null, c = toC(f), min = w.eta && isNum(w.eta[key]) ? w.eta[key] : null;
        // (half a degree of slack: the car's whole Celsius degrees come here as Fahrenheit)
        const state = c === null ? 'none' : c >= hotC - 0.05 ? 'hot' : c >= warmC - 0.05 ? 'ready' : 'cold';
        return {
            key, name, state, min,
            temp: tempStr(f),
            chip: state === 'none' ? 'No data' : state === 'hot' ? 'Hot' : state === 'ready' ? 'Ready' : 'Cold',
            line: state === 'none' ? 'Not sent yet' : state === 'hot' ? 'Above ' + tempFromC(hotC) + ' ' + unitT
                : state === 'ready' ? 'Warm' : min !== null ? 'Ready in about ' + min + ' min' : 'Ready at ' + tempFromC(warmC) + ' ' + unitT,
            frac: c === null ? null : frac(c), warm: frac(warmC), hot: frac(hotC),
        };
    });
    // (the gearbox decides the sign only where its own computer or the car's signal tells it: the engine computer's reading of it is shown, not relied on)
    const oil = cards[0], counted = cards.filter((q) => q.key !== 'gearbox' || w.gearboxCounts), cold = counted.filter((q) => q.state === 'cold'), hot = counted.filter((q) => q.state === 'hot');
    // the whole car: the engine's oil has to be known; what the car does not send is not waited for
    // (a gearbox shown cold or hot that does not decide: the sign then speaks for the engine only)
    const what = !w.gearboxCounts && (cards[2].state === 'cold' || cards[2].state === 'hot') ? 'Engine' : 'Everything';
    let status;
    if (hot.length) status = { state: 'hot', word: 'Hot', label: 'Take it easy', value: hot.map((q) => q.name).join(', ') };
    else if (cold.length) {
        const all = cold.every((q) => q.min !== null);
        status = { state: 'cold', word: 'Warming up', label: what + ' ready in', value: all ? 'about ' + Math.max.apply(null, cold.map((q) => q.min)) + ' min' : 'working it out' };
    } else if (oil.state === 'ready') status = { state: 'ready', word: 'Ready', label: what + ' ready', value: 'Now' };
    else status = { state: 'none', word: 'No data', label: 'Everything ready in', value: '--' };

    const st = w.stats || { revved: 0, since: Date.now(), hits: [] };
    const armed = steady() < confirmUntil;

    return {
        unitT,
        cards,
        status,
        limit: limit === null ? '--' : commas(String(limit)) + ' rpm',
        revved: String(st.revved || 0),
        since: st.since ? 'since ' + day(st.since) : '',
        armed,
        rows: (st.hits || []).slice(0, LAST).map((r) => ({
            when: when(r.at, U.metric),
            rpm: isNum(r.rpm) ? commas(String(r.rpm)) + ' rpm' : '-- rpm',
            oil: tempFromC(r.oil) + ' ' + unitT,
        })),
    };
}

function layout(L) {
    if (L.id8) {
        const tall = L.h > 800;
        return { id8: true, x: 60, w: L.w - 120, top: tall ? 56 : 18, bottom: L.h - (tall ? 40 : 16), gap: 28, name: 34, label: 30, small: 25 };
    }
    const k = Math.min(1, L.h / 636), x = L.left + 26;
    return { id8: false, x, w: L.w - x - 26, top: 82 * k, bottom: L.h - 12 * k, gap: 18 * k, name: 24 * k, label: 22 * k, small: 18 * k };
}

const TONE = { ready: 'ok', cold: 'cold', hot: 'crit', none: 'dim' };

/** s, made smaller if it is wider than maxW */
function fit(p, s, x, y, size, c, o, maxW) {
    const w = p.width(s, size, o);
    return p.text(s, x, y, w > maxW ? size * maxW / w : size, c, o);
}

function panel(p, t, x, y, w, h) { p.round(x, y, w, h, 14, withAlpha(t.ink || '#ffffff', 0.05)); }

/** The bar under a temperature: cold, warm, hot, and where it is now */
function zones(p, t, x, y, w, h, c) {
    [[0, c.warm, 'cold'], [c.warm, c.hot, 'ok'], [c.hot, 1, 'crit']].forEach(([a, b, tone]) => p.rect(x + w * a, y, w * (b - a) - 3, h, withAlpha(toneColor(t, tone), 0.55)));
    if (c.frac === null) return;
    p.rect(x, y, w * c.frac, h, toneColor(t, TONE[c.state]));
    p.rect(x + w * c.frac - 3, y - h * 0.55, 6, h * 2.1, t.text);
}

function warmup(p, t, d, L, onReset) {
    const s = texts(d), G = layout(L);
    backdrop(p, t, L);

    const H = G.bottom - G.top, cardH = Math.round(H * 0.53), pad = G.name * 0.8;
    const leftW = Math.round(G.w * 0.27), rx = G.x + leftW + G.gap, rw = G.w - leftW - G.gap;

    // ---------------- Left: is it ready, and when ----------------
    const S = s.status, tone = toneColor(t, TONE[S.state]), inW = leftW - 2 * pad;
    panel(p, t, G.x, G.top, leftW, H);
    const badgeH = Math.round(cardH * 0.36);
    p.round(G.x + pad, G.top + pad, inW, badgeH, 14, withAlpha(tone, 0.22));
    fit(p, S.word, G.x + leftW / 2, G.top + pad + badgeH * 0.66, badgeH * 0.5, tone, { font: 'bold', align: 'center' }, inW - pad);
    const labelY = G.top + pad + badgeH + G.label * 2.2;
    p.text(S.label, G.x + pad, labelY, G.label, t.dim, SMALL);
    fit(p, S.value, G.x + pad, labelY + G.name * 2, G.name * 1.7, S.state === 'none' ? t.dim : t.text, BOLD, inW);
    const revY = G.top + H - pad - G.name * 2;
    p.rect(G.x + pad, revY - G.label * 1.9, inW, 1.5, t.edge);
    p.text('Safe rev limit', G.x + pad, revY, G.label, t.dim, SMALL);
    fit(p, s.limit, G.x + pad, revY + G.name * 1.75, G.name * 1.5, s.limit === '--' ? t.dim : t.text, BOLD, inW);

    // ---------------- Top right: the temperatures ----------------
    const cw = (rw - 2 * G.gap) / 3, num = cardH * 0.34;
    s.cards.forEach((c, i) => {
        const x = rx + i * (cw + G.gap), col = toneColor(t, TONE[c.state]);
        panel(p, t, x, G.top, cw, cardH);
        const nameY = G.top + pad + G.name * 0.8;
        const chipH = G.name * 1.35, chipW = p.width(c.chip, G.small, BOLD) + G.small * 1.6;
        fit(p, c.name, x + pad, nameY, G.name, t.text, BOLD, cw - chipW - 2.5 * pad);
        const numY = nameY + num * 1.05;
        const nw = p.text(c.temp, x + pad, numY, num, c.state === 'none' ? t.dim : t.text, NUM);
        p.text(s.unitT, x + pad + nw + G.small * 0.4, numY, G.name, t.dim, SMALL);
        p.round(x + cw - pad - chipW, nameY - chipH * 0.72, chipW, chipH, 7, withAlpha(col, 0.2));
        p.text(c.chip, x + cw - pad - chipW / 2, nameY - chipH * 0.72 + chipH * 0.5 + G.small * 0.35, G.small, col, { font: 'bold', align: 'center' });
        fit(p, c.line, x + pad, numY + G.label * 1.6, G.label, c.state === 'none' ? t.dim : col, SMALL, cw - 2 * pad);
        zones(p, t, x + pad, G.top + cardH - pad - G.small * 0.6, cw - 2 * pad, G.small * 0.6, c);
    });

    // ---------------- Bottom right: revved while the oil was cold ----------------
    const y0 = G.top + cardH + G.gap, h = G.bottom - y0;
    panel(p, t, rx, y0, rw, h);
    const headY = y0 + pad + G.name * 0.7;
    const hw = p.text('REVVED COLD', rx + pad, headY, G.name, t.text, { font: 'bold', spacing: 2 });
    if (s.since && !d.demo) p.text(s.since, rx + pad + hw + G.small * 1.5, headY, G.small, t.dim, SMALL);
    if (!d.demo && onReset) {
        const btnLabel = s.armed ? 'Tap again to reset' : 'Reset';
        const btnH = G.small * 1.7, btnW = p.width(btnLabel, G.small, BOLD) + G.small * 1.8;
        button(p, t, rx + rw - pad - btnW, headY - btnH * 0.74, btnW, btnH, btnLabel, G.small, 'warmup_reset', () => {
            const now = steady();
            if (now < confirmUntil) {
                confirmUntil = 0;
                onReset();
            } else {
                confirmUntil = now + 4500;
                onReset(true);
            }
        }, { tone: s.armed ? 'warn' : '' });
    }

    const rowTop = headY + G.name * 0.6, availH = G.bottom - rowTop - pad * 0.5, countW = rw * 0.3;
    const none = s.revved === '0', countSize = Math.min(availH * 0.55, G.name * 4);
    p.text(s.revved, rx + pad, rowTop + availH * 0.5, countSize, none ? t.ok || '#2fc971' : toneColor(t, 'warn'), NUM);
    fit(p, s.revved === '1' ? 'time past the safe rev limit' : 'times past the safe rev limit', rx + pad, rowTop + availH * 0.5 + G.label * 1.5, G.label, t.dim, SMALL, countW - 2 * pad);
    fit(p, 'before the oil was warm', rx + pad, rowTop + availH * 0.5 + G.label * 2.7, G.label, t.dim, SMALL, countW - 2 * pad);
    p.rect(rx + countW, rowTop, 1.5, availH, t.edge);

    const lx = rx + countW + pad, lw = rw - countW - 2 * pad;
    const rowH = G.small * 1.85, maxRows = Math.max(3, Math.min(LAST, Math.floor(availH / rowH))), rh = availH / maxRows;
    if (!s.rows.length) {
        p.text(none ? 'Not once since counting began' : 'The times are kept from now on', lx, rowTop + G.label * 1.6, G.label, t.dim, SMALL);
    } else {
        s.rows.slice(0, maxRows).forEach((r, i) => {
            const ry = rowTop + i * rh, base = ry + rh * 0.5 + G.small * 0.36;
            p.rect(lx, ry, lw, 1, t.edge);
            p.text(r.when, lx, base, G.small, t.text, SMALL);
            p.text(r.rpm, lx + lw * 0.55, base, G.small, toneColor(t, 'warn'), { font: 'bold', align: 'center' });
            p.text('Oil ' + r.oil, lx + lw, base, G.small, t.dim, { font: 'label', align: 'right' });
        });
    }

    if (d.demo) demoTag(p, t, rx + rw - pad, headY, G.name, 'right');
}

module.exports = {
    ColdStarts, Eta, Gearbox, Moving, coldRevLimit, demoColdStarts,
    warmup, texts, layout, COLD_C, OFF_MS, RUN_RPM, DIDS, EGS,
};
