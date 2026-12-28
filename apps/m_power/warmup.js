'use strict';
/**
 * warmup.js - the Warm Up page: gearbox oil temperature and engine cold starts.
 */
const fs = require('fs');
const path = require('path');
const { steady } = require('./kit/steady');
const { commas } = require('./units');
const { backdrop, demoTag } = require('./backdrop');
const { isNum, toneColor, day, when, button } = require('./common');

const RUN_RPM = 400, STOP_RPM = 300;
const OFF_MS = 30000, OIL_WAIT_MS = 30000, OIL_FRESH_MS = 30000;
const SEEN_MS = 60000, RESUME_MS = 10 * 60000;    // how often a running engine is noted, and how soon after it the app was only opened again
const COLD_C = 40, WARM_OIL_C = 80;
const COLD_LIMIT_RPM = 3500, REDLINE_RPM = 7200;
const LAST = 8;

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

/** Engine starts, how many came with cold oil (< 40 C), and how many cold runs exceeded the cold rev limit. */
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
        return { starts: 0, cold: 0, revved: 0, since: this.wall(), seen: 0, last: [] };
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
        return !r.revved && isNum(this.oilC) && this.oilC < this.warm() ? 'on' : '';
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
        }
        if (this.running && Math.abs(this.wall() - this.s.seen) >= SEEN_MS) { this.s.seen = this.wall(); this.save(); }
        if (away) return;
        const run = this.run, oil = this._oilNow(t);
        if (this.running && run && run.counted && !run.revved && oil !== null && oil < this.warm()) {
            const lim = this.limit(oil);
            if (isNum(lim) && r > lim) {
                run.revved = true;
                this.s.revved += 1;
                if (run.entry) run.entry.revved = true;
                this.ver++;
                this.save();
            }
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
    const gbF = isNum(w.gearboxF) ? w.gearboxF : null;
    const gbC = toC(gbF);
    const tempStr = (f) => (isNum(f) ? U.text('°F', f) : '--');
    const tempFromC = (c) => tempStr(toF(c));
    const unitT = U.name('°F');

    // a manual has no gearbox computer: there the left side is about the engine's oil
    const manual = d.box === 'M', oilF = isNum(w.oilF) ? w.oilF : null, oilC = toC(oilF), bigC = manual ? oilC : gbC, limit = coldRevLimit(oilC);
    const pct150 = isNum(bigC) ? Math.round(clamp(bigC / 150, 0, 1) * 1000) / 1000 : null;
    const src = w.source === 'EGS' ? 'Gearbox unit' : w.source === 'signal' ? 'Vehicle signal' : w.source === 'demo' ? 'Demo' : '--';
    const chan = w.detail || (w.source === 'demo' ? 'EGS 6000' : '--');

    const st = w.stats || { starts: 0, cold: 0, revved: 0, since: Date.now(), last: [] };
    const pct = (n) => (st.starts > 0 ? Math.round(n * 100 / st.starts) + '%' : '0%');
    const armed = steady() < confirmUntil;

    return {
        unitT,
        title: manual ? 'ENGINE' : 'GEARBOX',
        name: manual ? 'Engine oil' : 'Gearbox oil',
        temp: manual ? tempStr(oilF) : tempStr(gbF),
        pct150,
        info: manual ? [['Rev limit now', limit === null ? '--' : commas(String(limit)) + ' rpm'], ['Gearbox oil', gbF === null ? '--' : tempStr(gbF) + ' ' + unitT]] : [['Source', src], ['Channel', chan]],
        coldCut: tempFromC(COLD_C),
        starts: String(st.starts || 0),
        cold: String(st.cold || 0),
        coldPct: pct(st.cold || 0),
        revved: String(st.revved || 0),
        revvedPct: pct(st.revved || 0),
        since: st.since ? 'since ' + day(st.since) : '',
        armed,
        rows: (st.last || []).slice(0, LAST).map((r) => ({
            when: when(r.at, U.metric),
            oil: tempFromC(r.oil) + ' ' + unitT,
            tag: r.revved ? 'Revved cold' : r.cold ? 'Cold start' : 'Warm start',
            tone: r.revved ? 'warn' : r.cold ? 'cold' : 'dim',
        })),
    };
}

function layout(L) {
    if (L.id8) {
        const tall = L.h > 800, top = tall ? 156 : 86;
        const x0 = 60, gap = 80, leftW = 860, rightX = x0 + leftW + gap, rightW = L.w - rightX - 60;
        return {
            id8: true, tall, top, head: tall ? 124 : 62, h: L.h - top - (tall ? 40 : 16),
            gap, left: { x: x0, w: leftW }, right: { x: rightX, w: rightW },
            name: 28, label: 30, small: 24, big: tall ? 142 : 120, mid: tall ? 78 : 66, row: tall ? 56 : 46, unit: 28, bar: tall ? 22 : 18,
        };
    }
    const k = Math.min(1, L.h / 636), x0 = L.left + 26, w = L.w - x0 - 26, gap = 42;
    const leftW = Math.round(w * 0.34), rightX = x0 + leftW + gap, rightW = w - leftW - gap;
    return {
        id8: false, tall: false, top: 126 * k, head: 108 * k, h: L.h - 140 * k,
        gap, left: { x: x0, w: leftW }, right: { x: rightX, w: rightW },
        name: 23 * k, label: 22 * k, small: 18 * k, big: 84 * k, mid: 50 * k, row: 36 * k, unit: 20 * k, bar: 14 * k,
    };
}

function warmup(p, t, d, L, onReset) {
    const s = texts(d), G = layout(L), A = G.left, B = G.right;
    backdrop(p, t, L);

    p.rect(B.x - G.gap / 2, G.top, 1.5, G.h, t.edge);

    // ---------------- Left Column: GEARBOX ----------------
    p.text(s.title, A.x, G.head, G.name, t.text, { font: 'bold', spacing: 2 });
    p.rect(A.x, G.head + G.name * 0.56, A.w, 2, t.edge);

    const lblY = G.top + G.label * 1.15;
    p.text(s.name, A.x, lblY, G.label, t.dim, SMALL);
    const numY = lblY + G.big * 0.96;
    const nw = p.text(s.temp, A.x, numY, G.big, s.temp === '--' ? t.dim : t.text, NUM);
    p.text(s.unitT, A.x + nw + G.unit * 0.4, numY, G.unit * 1.15, t.dim, SMALL);

    const barY = numY + G.bar * 1.6;
    p.rect(A.x, barY, A.w, G.bar, t.ring);
    if (s.pct150 !== null && s.pct150 > 0.002) {
        p.rect(A.x, barY, A.w * s.pct150, G.bar, t.arc);
    }
    for (let i = 1; i < 4; i++) p.rect(A.x + A.w * i / 4 - 1, barY, 2, G.bar, t.bg1);

    const infoTop = barY + G.bar + G.label * 1.3;
    const infoStep = Math.min(G.label * 2.6, (G.top + G.h - infoTop) / 2);
    s.info.forEach((r, i) => {
        const ry = infoTop + i * infoStep, mid = ry + infoStep * 0.62;
        p.rect(A.x, ry, A.w, 1.5, t.edge);
        p.text(r[0], A.x, mid, G.label, t.dim, SMALL);
        p.text(r[1], A.x + A.w, mid, G.label, r[1] === '--' ? t.dim : t.text, { font: 'bold', align: 'right' });
    });

    // ---------------- Right Column: COLD STARTS ----------------
    p.text('COLD STARTS', B.x, G.head, G.name, t.text, { font: 'bold', spacing: 2 });
    if (s.since && !d.demo) p.text(s.since, B.x + B.w, G.head, G.small, t.dim, { font: 'label', align: 'right' });
    p.rect(B.x, G.head + G.name * 0.56, B.w, 2, t.edge);

    const cw = B.w / 3;
    const cards = [
        ['Engine starts', s.starts, 'counted runs', t.text],
        ['With cold oil', s.cold, 'under ' + s.coldCut + ' ' + s.unitT + '  ' + s.coldPct, t.cold || t.arc],
        ['Cold and revved', s.revved, 'past the cold rev limit  ' + s.revvedPct, s.revved === '0' ? t.dim : (t.warn || t.arc)],
    ];
    const cardLabelY = G.top + G.label * 1.15;
    const cardNumY = cardLabelY + G.mid * 1.02;
    const cardSubY = cardNumY + G.small * 1.25;
    cards.forEach((c, i) => {
        const cx = B.x + i * cw;
        if (i) p.rect(cx - 12, G.top + 4, 1.5, cardSubY - G.top + 4, t.edge);
        p.text(c[0], cx, cardLabelY, G.label, t.dim, SMALL);
        p.text(c[1], cx, cardNumY, G.mid, c[1] === '0' ? t.dim : c[3], NUM);
        const subW = p.width(c[2], G.small, SMALL), maxW = cw - 20;
        p.text(c[2], cx, cardSubY, subW > maxW ? G.small * maxW / subW : G.small, t.dim, SMALL);
    });

    const listHeadY = cardSubY + G.label * 1.75;
    p.rect(B.x, cardSubY + G.small * 0.55, B.w, 1.5, t.edge);
    p.text('LATEST STARTS', B.x, listHeadY, G.small, t.sel, BOLD);

    if (!d.demo && onReset) {
        const btnLabel = s.armed ? 'Tap again to reset' : 'Reset';
        const btnH = G.small * 1.7, btnW = p.width(btnLabel, G.small, BOLD) + G.small * 1.8;
        const btnX = B.x + B.w - btnW, btnY = listHeadY - btnH * 0.74;
        button(p, t, btnX, btnY, btnW, btnH, btnLabel, G.small, 'warmup_reset', () => {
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

    const rowStart = listHeadY + G.small * 0.75;
    const availH = G.top + G.h - rowStart;
    const maxRows = Math.max(2, Math.min(LAST, Math.floor(availH / G.row)));
    if (!s.rows.length) {
        p.text('Counted from the next engine start', B.x, rowStart + G.label * 1.3, G.label, t.dim, SMALL);
    } else {
        s.rows.slice(0, maxRows).forEach((r, i) => {
            const ry = rowStart + i * G.row, base = ry + G.row * 0.72;
            if (i) p.rect(B.x, ry, B.w, 1, t.edge);
            p.text(r.when, B.x, base, G.small, t.text, SMALL);
            p.text('Oil ' + r.oil, B.x + B.w * 0.48, base, G.small, r.tone === 'cold' || r.tone === 'warn' ? toneColor(t, r.tone) : t.text, BOLD);
            p.text(r.tag, B.x + B.w, base, G.small, toneColor(t, r.tone), { font: 'label', align: 'right' });
        });
    }

    if (d.demo) {
        if (L.id8) demoTag(p, t, B.x + B.w, G.head, 30, 'right');
        else demoTag(p, t, A.x, 54, 30);
    }
}

module.exports = {
    ColdStarts, Gearbox, Moving, coldRevLimit, demoColdStarts,
    warmup, texts, layout, COLD_C, OFF_MS, RUN_RPM, DIDS, EGS,
};
