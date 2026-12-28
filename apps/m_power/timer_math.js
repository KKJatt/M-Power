'use strict';
/**
 * timer_math.js - standing, rolling and braking timers, road slope, wheelspin, upshifts and run storage.
 * Speeds are km/h internally, distances metres, accelerations m/s^2 (or g where noted), timestamps steady() ms.
 */
const fs = require('fs');
const path = require('path');

const MPH = 1.609344;
const FT = 3.280839895;
const G0 = 9.80665;
const LAUNCH_KMH = 0.5;
const ROLLOUT_M = 0.3048;
const CREEP_KMH = 5;
const DIP_KMH = 10;
const MAX_RUN_MS = 40000;
const ROLL_MAX_MS = 60000;
const KEEP_RUNS = 50;
const SLOPE_LIMIT_PCT = 2.0;
const GAP_LOST_MS = 1500;           // no speed for this long: a run ends with what it had until then
const JUMP_KMH = 25, JUMP_MS = 700; // from standing to this fast within this: the signal came back, the car did not launch

const isNum = (x) => typeof x === 'number' && isFinite(x);
const round1 = (x) => Math.round(x * 10) / 10;
const round2 = (x) => Math.round(x * 100) / 100;

const STAND_SPLITS = [
    { key: '0-30mph', usLabel: '0-30 mph', from: 0, to: 30 * MPH, us: true },
    { key: '0-60mph', usLabel: '0-60 mph', from: 0, to: 60 * MPH, us: true },
    { key: '0-100mph', usLabel: '0-100 mph', from: 0, to: 100 * MPH, us: true },
    { key: '60-130mph', usLabel: '60-130 mph', from: 60 * MPH, to: 130 * MPH, us: true, fromSpeed: true },
    { key: '0-50', mLabel: '0-50 km/h', from: 0, to: 50, metric: true },
    { key: '0-100', mLabel: '0-100 km/h', from: 0, to: 100, metric: true },
    { key: '100-200', mLabel: '100-200 km/h', from: 100, to: 200, metric: true, fromSpeed: true },
    { key: '0-200', mLabel: '0-200 km/h', from: 0, to: 200, metric: true },
    { key: 'em', usLabel: '1/8 mile', mLabel: '1/8 mile', dist: 201.168, us: true, metric: true },
    { key: 'qm', usLabel: '1/4 mile', mLabel: '1/4 mile', dist: 402.336, us: true, metric: true },
];

const ROLL_WINDOWS = [
    { key: '60-130mph', label: '60-130 mph', from: 60 * MPH, to: 130 * MPH, us: true },
    { key: '100-200', label: '100-200 km/h', from: 100, to: 200, metric: true },
];

const STOP_TARGETS = [
    { key: '100-0', label: '100-0 km/h', v: 100, metric: true },
    { key: '60-0mph', label: '60-0 mph', v: 60 * MPH, us: true },
];

function visibleSplits(metric) {
    return [
        metric ? { key: '0-50', label: '0-50 km/h' } : { key: '0-30mph', label: '0-30 mph' },
        metric ? { key: '0-100', label: '0-100 km/h' } : { key: '0-60mph', label: '0-60 mph' },
        metric ? { key: '0-200', label: '0-200 km/h' } : { key: '0-100mph', label: '0-100 mph' },
        metric ? { key: '100-200', label: '100-200 km/h', roll: true } : { key: '60-130mph', label: '60-130 mph', roll: true },
        { key: 'em', label: '1/8 mile', dist: true },
        { key: 'qm', label: '1/4 mile', dist: true },
        metric ? { key: '100-0', label: '100-0 km/h', brake: true } : { key: '60-0mph', label: '60-0 mph', brake: true },
    ];
}

class RunTimer {
    constructor(splits, opts) {
        this.splits = splits;
        this.rollout = !!(opts && opts.rollout);
        this.onDone = (opts && opts.onDone) || (() => {});
        this.onLaunch = (opts && opts.onLaunch) || (() => {});
        this.state = 'wait';
        this.stopSince = null;
        this.prev = null;
        this.clear();
    }
    clear() {
        this.t0 = null; this.tLaunch = null; this.dist = 0; this.distOffset = 0;
        this.vmax = 0; this.trace = []; this.endAt = undefined;
        this.cross = {}; this.result = {}; this.trapSpeed = {};
    }
    reset() { this.clear(); this.state = 'wait'; this.stopSince = null; this.prev = null; }
    elapsed(now) {
        if (this.state === 'run' && this.t0 !== null) return Math.max(0, (now - this.t0) / 1000);
        if (this.state === 'run' && this.tLaunch !== null) return 0;
        return this.endAt !== undefined ? this.endAt : 0;
    }
    feed(t, v) {
        if (!isNum(v)) return;
        const p = this.prev;
        if (p && t <= p.t) return;
        this.prev = { t, v };
        if (this.state === 'wait' || this.state === 'ready') {
            if (v < LAUNCH_KMH) {
                if (this.stopSince === null) this.stopSince = t;
                if (t - this.stopSince >= 1000) this.state = 'ready';
            } else {
                this.stopSince = null;
                if (this.state === 'ready' && p) {
                    if (v > JUMP_KMH && t - p.t < JUMP_MS) this.state = 'wait';
                    else this._launch(p, { t, v });
                }
            }
            return;
        }
        if (this.state !== 'run' || !p) return;
        if (v < LAUNCH_KMH && this.vmax < CREEP_KMH && !Object.keys(this.result).length) {
            this.clear(); this.state = 'ready'; this.stopSince = t;
            return;
        }
        this._step(p, { t, v });
    }
    idle(now) {
        const p = this.prev;
        if (this.state === 'run') {
            const ref = this.t0 !== null ? this.t0 : this.tLaunch;
            if (ref !== null && now - ref > MAX_RUN_MS) this._finish(now);
            return;
        }
        if (!p || !isNum(p.v) || p.v >= LAUNCH_KMH || now <= p.t) return;
        if (this.stopSince === null) this.stopSince = p.t;
        if (now - this.stopSince >= 1000) this.state = 'ready';
        this.prev = { t: now, v: p.v };
    }
    /** The speed was lost: the splits already driven count, nothing after them. */
    cut() { if (this.state === 'run') { this._finish(this.prev ? this.prev.t : this.tLaunch); this.prev = null; } }
    _launch(p, c) {
        this.clear();
        this.state = 'run';
        const f = c.v > p.v ? (LAUNCH_KMH - p.v) / (c.v - p.v) : 0;
        this.tLaunch = p.t + Math.max(0, Math.min(1, f)) * (c.t - p.t);
        if (!this.rollout) {
            this.t0 = this.tLaunch;
            this.trace.push([0, round1(LAUNCH_KMH)]);
        }
        this.onLaunch(this.tLaunch);
        this._step({ t: this.tLaunch, v: LAUNCH_KMH }, c);
    }
    _step(p, c) {
        const dt = (c.t - p.t) / 1000;
        if (dt <= 0) return;
        const d0 = this.dist;
        this.dist += ((p.v + c.v) / 2 / 3.6) * dt;
        if (this.t0 === null) {
            if (this.dist < ROLLOUT_M) {
                this.vmax = Math.max(this.vmax, c.v);
                return;
            }
            const f = (ROLLOUT_M - d0) / (this.dist - d0);
            this.t0 = p.t + f * (c.t - p.t);
            this.distOffset = ROLLOUT_M;
            this.trace.push([0, round1(p.v + f * (c.v - p.v))]);
        }
        const off = this.distOffset || 0;
        const rt = (x) => (x - this.t0) / 1000;
        this.vmax = Math.max(this.vmax, c.v);
        const last = this.trace[this.trace.length - 1];
        if (!last || rt(c.t) - last[0] >= 0.08) this.trace.push([round2(rt(c.t)), round1(c.v)]);
        if (this.trace.length > 600) this.trace = this.trace.filter((_, i) => i % 2 === 0);

        for (let i = 0; i < this.splits.length; i++) {
            const s = this.splits[i];
            if (s.dist) {
                const k = 'd' + s.dist, a = d0 - off, b = this.dist - off;
                if (this.cross[k] === undefined && b >= s.dist && b > a) {
                    const f = (s.dist - a) / (b - a);
                    this.cross[k] = rt(p.t + f * (c.t - p.t));
                    this.trapSpeed[s.key] = p.v + f * (c.v - p.v);
                }
            } else {
                const targets = [s.from, s.to];
                for (let j = 0; j < 2; j++) {
                    const target = targets[j];
                    if (!target || this.cross[target] !== undefined) continue;
                    if (c.v >= target && p.v < target) this.cross[target] = rt(p.t + ((target - p.v) / (c.v - p.v)) * (c.t - p.t));
                    else if (c.v >= target && p.v >= target) this.cross[target] = rt(p.t);
                }
            }
            if (this.result[s.key] === undefined) {
                if (s.dist && this.cross['d' + s.dist] !== undefined) this.result[s.key] = this.cross['d' + s.dist];
                if (!s.dist && this.cross[s.to] !== undefined && (!s.from || this.cross[s.from] !== undefined)) {
                    this.result[s.key] = this.cross[s.to] - (s.from ? this.cross[s.from] : 0);
                }
            }
        }
        const allDone = this.splits.every((s) => this.result[s.key] !== undefined);
        if (c.v < this.vmax - DIP_KMH || allDone || c.t - this.t0 > MAX_RUN_MS) this._finish(c.t);
    }
    _finish(t) {
        const t0 = this.t0, tLaunch = this.tLaunch;
        this.state = 'wait';
        this.stopSince = null;
        this.endAt = t0 === null ? undefined : Math.min(MAX_RUN_MS, t - t0) / 1000;
        if (Object.keys(this.result).length) {
            this.onDone({
                t0, tLaunch, tEnd: t,
                result: Object.assign({}, this.result),
                cross: Object.assign({}, this.cross),
                trap: Object.assign({}, this.trapSpeed),
                vmax: this.vmax,
                rollout: this.rollout,
                trace: this.trace.slice(),
            });
        }
    }
}

class RollTimer {
    constructor(windows, opts) {
        this.windows = windows;
        this.onDone = (opts && opts.onDone) || (() => {});
        this.onStart = (opts && opts.onStart) || (() => {});
        this.reset();
    }
    reset() {
        this.state = 'idle';
        this.prev = null;
        this.result = {}; this.start = {}; this.end = {};
        this._pullClear();
    }
    _pullClear() {
        this.t0 = null; this.trace = []; this.vmax = 0; this.endAt = undefined;
        this.live = {}; this.pull = {};
    }
    elapsed(now) {
        if (this.state === 'run' && this.t0 !== null) return Math.max(0, (now - this.t0) / 1000);
        return this.endAt !== undefined ? this.endAt : 0;
    }
    feed(t, v) {
        if (!isNum(v)) return;
        const p = this.prev;
        if (p && t <= p.t) return;
        this.prev = { t, v };
        if (!p) return;
        const at = (x) => p.t + (x - p.v) / (v - p.v) * (t - p.t);
        const done = (w, ts, te) => {
            this.result[w.key] = (te - ts) / 1000;
            this.start[w.key] = ts;
            this.end[w.key] = te;
            this.pull[w.key] = true;
        };
        for (let i = 0; i < this.windows.length; i++) {
            const w = this.windows[i], lw = this.live[w.key];
            if (lw) {
                lw.top = Math.max(lw.top, v);
                if (v >= w.to) {
                    done(w, lw.start, p.v < w.to ? at(w.to) : p.t);
                    delete this.live[w.key];
                } else if (v < w.from - 2 || v < lw.top - DIP_KMH || t - lw.start > ROLL_MAX_MS) {
                    delete this.live[w.key];
                }
            } else if (p.v < w.from && v >= w.from) {
                const ts = at(w.from);
                if (this.state !== 'run') {
                    this._pullClear();
                    this.state = 'run';
                    this.t0 = ts;
                    this.trace.push([0, round1(w.from)]);
                    this.onStart(ts);
                }
                if (v >= w.to) done(w, ts, at(w.to));
                else this.live[w.key] = { start: ts, top: v };
            }
        }
        if (this.state !== 'run') return;
        this.vmax = Math.max(this.vmax, v);
        const rt = (t - this.t0) / 1000, last = this.trace[this.trace.length - 1];
        if (!last || rt - last[0] >= 0.08) this.trace.push([round2(rt), round1(v)]);
        if (this.trace.length > 600) this.trace = this.trace.filter((_, i) => i % 2 === 0);
        if (!Object.keys(this.live).length) this._finish(t);
    }
    idle(now) {
        if (this.state !== 'run') return;
        Object.keys(this.live).forEach((k) => { if (now - this.live[k].start > ROLL_MAX_MS) delete this.live[k]; });
        if (!Object.keys(this.live).length) this._finish(now);
    }
    cut() { if (this.state === 'run') this._finish(this.prev ? this.prev.t : this.t0); this.prev = null; this.live = {}; }
    _finish(t) {
        this.state = 'idle';
        this.live = {};
        this.endAt = this.t0 === null ? 0 : (t - this.t0) / 1000;
        const keys = Object.keys(this.pull);
        if (!keys.length) return;
        const pick = (o) => { const r = {}; keys.forEach((k) => { r[k] = o[k]; }); return r; };
        this.onDone({
            t0: this.t0, tEnd: t,
            result: pick(this.result),
            start: pick(this.start),
            end: pick(this.end),
            vmax: this.vmax,
            trace: this.trace.slice(),
        });
    }
}

const BRAKE_TRIGGER = 0.4, BRAKE_HELD = 0.1, RELEASED_MS = 1200, KMH_PER_G = G0 * 3.6;

class Brakes {
    constructor(tests, onStop) {
        this.tests = tests.slice().sort((a, b) => b.v - a.v);
        this.onStop = onStop || (() => {});
        this.last = null;
        this.releasedAt = null;
        this.reset();
    }
    reset() {
        this.state = 'arm'; this.run = null; this.prev = null;
        this.curve = []; this.from = null; this.guess = 0;
    }
    /** The speed was lost while braking: no distance can be told. */
    cut() { if (this.state === 'braking') this.reset(); }
    cross(need, lost, t) {
        const c = this.curve, t1 = c.length ? c[0][0] : this.prev.t, end = c.length ? c[c.length - 1][1] : 0;
        if (!(end > 0)) return t1 + need / lost * (t - t1);
        const k = lost / end;
        for (let i = 1; i < c.length; i++) {
            if (k * c[i][1] >= need && c[i][1] > c[i - 1][1]) {
                return c[i - 1][0] + (need - k * c[i - 1][1]) / (k * (c[i][1] - c[i - 1][1])) * (c[i][0] - c[i - 1][0]);
            }
        }
        return t;
    }
    elapsed(now) {
        if (this.state === 'braking' && this.run) return Math.max(0, (now - this.run.t0) / 1000);
        return 0;
    }
    distance(key) {
        const c = this.run && this.run.cross[key];
        return c ? this.run.dist - c.d : null;
    }
    feed(t, v, g) {
        if (!isNum(v)) return;
        const p = this.prev;
        const fresh = !p || (t > p.t && v !== p.v);
        const gReal = isNum(g);
        if (!gReal) g = p && fresh && t > p.t ? (v - p.v) / ((t - p.t) / 1000) / KMH_PER_G : this.guess || 0;
        this.guess = g;
        const braking = -g >= BRAKE_HELD, c = this.curve[this.curve.length - 1];
        if (c && t > c[0]) this.curve.push([t, c[1] + (braking ? -g * KMH_PER_G * (t - c[0]) / 1000 : 0)]);
        if (!braking && this.state === 'arm') this.from = v;
        if (this.state === 'braking') {
            this._brake(t, v, g, gReal, fresh);
        } else if (p && fresh && v < p.v && -g >= BRAKE_TRIGGER) {
            const hit = this.tests.filter((x) => p.v >= x.v && v < x.v);
            if (hit.length) {
                const at = hit.map((x) => this.cross(p.v - x.v, p.v - v, t)), cross = {};
                const way = (v0, t0, v1, t1) => (v0 + v1) / 7.2 * (t1 - t0) / 1000;
                hit.forEach((x, i) => { cross[x.key] = { t: at[i], d: way(hit[0].v, at[0], x.v, at[i]) }; });
                const d0 = way(hit[0].v, at[0], v, t);
                this.run = {
                    t0: at[0], dist: d0, cross,
                    g: gReal ? -g : null,
                    from: Math.max(this.from || 0, p.v),
                    off: 0,
                    trace: [[0, round1(hit[0].v)], [round2((t - at[0]) / 1000), round1(v)]],
                };
                this.state = 'braking'; this.last = null; this.releasedAt = null;
            }
        }
        // cross() reads the curve only for a stop from at least a test speed: below the slowest one, don't let it grow
        // (standing on a slope reads as braking for as long as the car stands there)
        if (fresh || !braking || p.v < this.tests[this.tests.length - 1].v) this.curve = [[t, 0]];
        if (fresh && this.state !== 'over') this.prev = { t, v };
        if (this.state === 'over') { this.state = 'arm'; this.prev = { t, v }; }
    }
    _brake(t, v, g, gReal, fresh) {
        const r = this.run, p = this.prev;
        if (gReal) r.g = r.g === null ? -g : Math.max(r.g, -g);
        if (fresh && p && t > p.t) {
            const step = (p.v + v) / 7.2 * (t - p.t) / 1000, at = r.dist;
            r.dist += step;
            this.tests.forEach((x) => {
                if (!r.cross[x.key] && p.v >= x.v && v < x.v) {
                    const f = (p.v - x.v) / (p.v - v);
                    r.cross[x.key] = { t: p.t + f * (t - p.t), d: at + (p.v + x.v) / 7.2 * f * (t - p.t) / 1000 };
                }
            });
            const rt = (t - r.t0) / 1000, last = r.trace[r.trace.length - 1];
            if (!last || rt - last[0] >= 0.05) r.trace.push([round2(rt), round1(v)]);
        }
        if (v < LAUNCH_KMH) {
            const result = {};
            Object.keys(r.cross).forEach((k) => { result[k] = { m: r.dist - r.cross[k].d, s: (t - r.cross[k].t) / 1000 }; });
            this.last = { t0: r.t0, tEnd: t, result, g: r.g, from: r.from, trace: r.trace.slice() };
            this.run = null; this.state = 'over';
            this.onStop(this.last);
        } else if (-g < BRAKE_HELD) {
            r.off = r.off || t;
            if (t - r.off > RELEASED_MS) { this.run = null; this.state = 'over'; this.releasedAt = t; }
        } else {
            r.off = 0;
        }
    }
}

const STAND_KMH = 0.1, STAND_MS = 1500, SETTLE_MS = 700, LEAD_MS = 500, MIN_M = 30, KEEP_MS = 120000, KEPT_MS = 3000;

class Slope {
    constructor() { this.reset(); }
    reset() {
        this.pts = []; this.v = null; this.vt = null; this.dist = 0; this.work = 0; this.lastA = null;
        this.stand = null; this.kept = null; this.stopT = null; this.hist = [];
    }
    speed(t, kmh) {
        if (!isNum(kmh)) return;
        const v = kmh / 3.6;
        if (this.v !== null && t > this.vt) this.dist += (this.v + v) / 2 * (t - this.vt) / 1000;
        if (kmh >= STAND_KMH) {
            if (this.stand) {
                let h = null;
                for (let i = 0; i < this.hist.length; i++) if (this.hist[i][0] <= t - LEAD_MS) h = this.hist[i];
                this.kept = h ? { t, pct: h[1] } : null;
            }
            this.stand = null; this.stopT = null; this.hist = [];
        } else if (this.stopT === null) {
            this.stopT = t;
        }
        this.v = v; this.vt = t;
    }
    accel(t, a) {
        if (!isNum(a) || this.v === null) return;
        const v = this.v * 3.6 < STAND_KMH ? 0 : this.v;
        if (this.lastA && t > this.lastA.t) {
            const dt = (t - this.lastA.t) / 1000;
            this.work += (this.lastA.a * this.lastA.v + a * v) / 2 * dt;
        }
        this.lastA = { t, a, v };
        if (v === 0 && this.stopT !== null && t - this.stopT >= SETTLE_MS) {
            const pct = Math.max(-30, Math.min(30, a / G0 * 100)), k = Math.min(1, 50 / STAND_MS);
            this.stand = this.stand ? { pct: this.stand.pct + (pct - this.stand.pct) * Math.max(k, 1 / (this.stand.n + 1)), n: this.stand.n + 1 } : { pct, n: 1 };
            this.hist.push([t, this.stand.pct]);
            if (this.hist.length > 10 && t - this.hist[0][0] > 3000) this.hist = this.hist.filter((x) => t - x[0] <= 3000);
        }
        const d = this.dist + (this.vt !== null && t > this.vt ? this.v * (t - this.vt) / 1000 : 0);
        this.pts.push([t, this.work, d, v]);
        if (t - this.pts[0][0] > KEEP_MS + 10000) this.pts.splice(0, this._index(t - KEEP_MS));
    }
    standing() { return this.stand && this.stand.n >= 5 ? round1(this.stand.pct) : null; }
    at(t) { return this.kept && Math.abs(t - this.kept.t) <= KEPT_MS ? round1(this.kept.pct) : null; }
    _index(x, col) {
        const p = this.pts, c = col || 0;
        let lo = 0, hi = p.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (p[m][c] < x) lo = m + 1; else hi = m; }
        return lo;
    }
    _interp(t) {
        const p = this.pts;
        if (!p.length || t < p[0][0] || t > p[p.length - 1][0] + 500) return null;
        const i = this._index(t);
        if (i >= p.length) return p[p.length - 1];
        if (i === 0 || p[i][0] === t) return p[i];
        const a = p[i - 1], b = p[i], f = (t - a[0]) / (b[0] - a[0]);
        return a.map((x, j) => x + (b[j] - x) * f);
    }
    _grade(a, b) {
        const h = ((b[1] - a[1]) - (b[3] * b[3] - a[3] * a[3]) / 2) / G0;
        return round1(Math.max(-30, Math.min(30, h / (b[2] - a[2]) * 100)));
    }
    over(t1, t2) {
        const a = this._interp(t1), b = this._interp(t2);
        if (!a || !b || t2 <= t1) return this.at(t1);
        if (b[2] - a[2] >= MIN_M) return this._grade(a, b);
        const st = this.at(t1);
        if (st !== null) return st;
        const j = this._index(a[2] + MIN_M, 2);
        return j < this.pts.length ? this._grade(a, this.pts[j]) : null;
    }
}

const SPIN_WIN_MS = 3000, SPIN_MIN_KMH = 8, SPIN_PCT = 10, BIAS_MS = 2000;

class Wheelspin {
    constructor() { this.reset(); this.bias = 0; this.biasN = 0; this.standing = false; }
    reset() { this.t0 = null; this.vb = 0; this.lastA = null; this.peak = 0; this.over = 0; this.lastS = null; this.seen = false; }
    launch(t) { this.reset(); this.t0 = t; }
    accel(t, a) {
        if (!isNum(a)) return;
        if (this.t0 === null) {
            if (this.standing) {
                const k = Math.min(1, 50 / BIAS_MS);
                this.bias = this.biasN ? this.bias + (a - this.bias) * k : a;
                this.biasN++;
            }
            return;
        }
        if (t - this.t0 > SPIN_WIN_MS) return;
        if (this.lastA && t > this.lastA.t) this.vb += ((this.lastA.a + a) / 2 - this.bias) * (t - this.lastA.t) / 1000 * 3.6;
        this.lastA = { t, a };
        this.seen = true;
    }
    speed(t, kmh) {
        if (!isNum(kmh)) return;
        this.standing = kmh < LAUNCH_KMH;
        if (this.t0 === null || t - this.t0 > SPIN_WIN_MS || !this.seen) return;
        const dt = this.lastS === null ? 0 : Math.max(0, t - this.lastS) / 1000;
        this.lastS = t;
        if (kmh < SPIN_MIN_KMH || this.vb <= 0) return;
        const pct = (kmh - this.vb) / this.vb * 100;
        if (pct > this.peak) this.peak = pct;
        if (pct > SPIN_PCT) this.over += dt;
    }
    result() { return this.seen ? { peak: Math.round(Math.max(0, this.peak)), secs: round1(this.over) } : null; }
}

const DROP_RPM = 350, DROP_SHARE = 0.1, DROP_MS = 700, GAP_MS = 600, AFTER_MS = 1000;

class ShiftLog {
    constructor() { this.reset(); }
    reset() { this.g = []; this.r = []; this.v = []; this.lastGear = null; this.gearSeen = false; }
    _keep(a, t) {
        if (a.length > 50 && t - a[0][0] > KEEP_MS + 10000) {
            const idx = a.findIndex((x) => t - x[0] <= KEEP_MS);
            if (idx > 0) a.splice(0, idx);
        }
    }
    gear(t, n) {
        if (!isNum(n) || n < 1 || n > 9) return;
        this.gearSeen = true;
        if (n === this.lastGear) return;
        this.g.push([t, this.lastGear, n]);
        this.lastGear = n;
        this._keep(this.g, t);
    }
    rpm(t, r) { if (isNum(r)) { this.r.push([t, r]); this._keep(this.r, t); } }
    speed(t, kmh) { if (isNum(kmh)) { this.v.push([t, kmh]); this._keep(this.v, t); } }
    static at(a, t) {
        if (!a.length || t < a[0][0]) return null;
        let lo = 0, hi = a.length;
        while (lo < hi) { const m = (lo + hi) >> 1; if (a[m][0] < t) lo = m + 1; else hi = m; }
        if (lo >= a.length) return a[a.length - 1][1];
        if (a[lo][0] === t || lo === 0) return a[lo][1];
        const p = a[lo - 1], q = a[lo];
        return p[1] + (q[1] - p[1]) * (t - p[0]) / (q[0] - p[0]);
    }
    _rpmMax(t1, t2) {
        let m = null;
        for (let i = 0; i < this.r.length; i++) {
            const x = this.r[i];
            if (x[0] >= t1 && x[0] <= t2 && (m === null || x[1] > m)) m = x[1];
        }
        return m === null ? null : Math.round(m / 10) * 10;
    }
    between(t1, t2, fromGear) {
        if (!(t2 > t1)) return [];
        const kmh = (t) => { const v = ShiftLog.at(this.v, t); return v === null ? null : Math.round(v); };
        const rising = (t) => {
            const a = ShiftLog.at(this.v, t), b = ShiftLog.at(this.v, t + AFTER_MS);
            return a !== null && b !== null && b > a + 0.5;
        };
        if (this.gearSeen) {
            return this.g.filter((x) => x[0] > t1 && x[0] <= t2 && x[1] >= 1 && x[2] > x[1] && rising(x[0]))
                .map((x) => ({ t: x[0], from: x[1], to: x[2], rpm: this._rpmMax(x[0] - 800, x[0]), kmh: kmh(x[0]) }));
        }
        const out = [];
        let peak = null, gear = isNum(fromGear) ? fromGear : null;
        for (let i = 0; i < this.r.length; i++) {
            const s = this.r[i];
            if (s[0] < t1 || s[0] > t2) continue;
            if (!peak || s[1] >= peak[1]) { peak = s; continue; }
            if (s[0] - peak[0] > DROP_MS) { peak = s; continue; }
            if (peak[1] - s[1] < Math.max(DROP_RPM, peak[1] * DROP_SHARE)) continue;
            const v0 = ShiftLog.at(this.v, peak[0]), v1 = ShiftLog.at(this.v, s[0] + AFTER_MS);
            const last = out[out.length - 1];
            if (s[0] + AFTER_MS <= t2 && v0 !== null && v1 !== null && v1 > v0 + 0.5 && (!last || peak[0] - last.t >= GAP_MS)) {
                out.push({ t: peak[0], from: gear, to: gear === null ? null : gear + 1, rpm: Math.round(peak[1] / 10) * 10, kmh: kmh(peak[0]) });
                if (gear !== null) gear++;
            }
            peak = s;
        }
        return out;
    }
}

/** A run read from the file, or null when it is not one: a damaged entry must not stop the page. */
function cleanRun(r) {
    if (!r || typeof r !== 'object' || !isNum(r.at) || !isNum(r.id) || ['stand', 'roll', 'brake'].indexOf(r.kind) < 0 || !r.result || typeof r.result !== 'object') return null;
    const result = {}, brake = r.kind === 'brake', obj = (x) => (x && typeof x === 'object' ? x : {});
    Object.keys(r.result).forEach((k) => { const v = r.result[k]; if (brake ? v && isNum(v.m) && isNum(v.s) : isNum(v)) result[k] = v; });
    if (!Object.keys(result).length) return null;
    return Object.assign({}, r, {
        result, trap: obj(r.trap), slope: obj(r.slope), spin: r.spin && isNum(r.spin.peak) && isNum(r.spin.secs) ? r.spin : null,
        shifts: (Array.isArray(r.shifts) ? r.shifts : []).filter((x) => x && typeof x === 'object'),
        trace: (Array.isArray(r.trace) ? r.trace : []).filter((x) => Array.isArray(x) && isNum(x[0]) && isNum(x[1])),
    });
}

class TimerSession {
    constructor(opts) {
        const o = opts || {};
        this.file = o.dataDir ? path.join(o.dataDir, 'timer.json') : null;
        this.log = o.log;
        this.rollout = !!(o.rollout && o.rollout());
        this.getRollout = o.rollout || (() => false);
        this.getDemo = o.demo || (() => false);
        this.getOutsideF = o.outsideF || (() => null);

        this.saved = this._load();
        this.demoStore = { best: {}, bestBrake: {}, runs: [], seq: 1 };
        this.dirty = false;
        this.active = false;
        this.ver = 0;

        this.speedKmh = null;
        this.speedT = -1e9;
        this.gLong = null;
        this.settle = null;
        this.rollInLaunch = false;

        this.slope = new Slope();
        this.spin = new Wheelspin();
        this.shifts = new ShiftLog();
        this._buildTimers();
    }

    _emptyStore() { return { best: {}, bestBrake: {}, runs: [], seq: 1 }; }

    _load() {
        const base = this._emptyStore();
        if (!this.file || !fs.existsSync(this.file)) return base;
        try {
            const j = JSON.parse(fs.readFileSync(this.file, 'utf8'));
            if (!j || typeof j !== 'object') throw new Error('not an object');
            base.runs = (Array.isArray(j.runs) ? j.runs : []).map(cleanRun).filter(Boolean).slice(0, KEEP_RUNS);
            base.seq = base.runs.reduce((m, r) => Math.max(m, r.id + 1), isNum(j.seq) ? j.seq : 1);
            this._recomputeBests(base);
            return base;
        } catch (e) {
            try { fs.renameSync(this.file, this.file + '.bad'); } catch (err) {}
            if (this.log && this.log.warn) this.log.warn('timer.json damaged, put aside: ' + (e && e.message || e));
            return this._emptyStore();
        }
    }

    isBusy() {
        return this.stand.state === 'run' || this.roll.state === 'run' || this.brakes.state === 'braking';
    }

    flushSave(force) {
        if (!this.dirty || !this.file) return;
        if (!force && this.isBusy()) return;
        this.dirty = false;
        try {
            const tmp = this.file + '.' + process.pid + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify({ v: 1, seq: this.saved.seq, runs: this.saved.runs }));
            fs.renameSync(tmp, this.file);
        } catch (e) {
            if (this.log && this.log.warn) this.log.warn('timer save: ' + (e && e.message || e));
        }
    }

    store() { return this.getDemo() ? this.demoStore : this.saved; }

    _buildTimers() {
        this.rollout = !!this.getRollout();
        this.stand = new RunTimer(STAND_SPLITS, {
            rollout: this.rollout,
            onLaunch: (tl) => { this.spin.launch(tl); this.ver++; },
            onDone: (r) => this._onStandDone(r),
        });
        this.roll = new RollTimer(ROLL_WINDOWS, {
            onStart: () => { this.rollInLaunch = this.stand.state === 'run'; this.ver++; },
            onDone: (r) => this._onRollDone(r),
        });
        this.brakes = new Brakes(STOP_TARGETS, (r) => this._onBrakeDone(r));
    }

    setActive(on) {
        const want = !!on;
        if (want === this.active) return;
        this.active = want;
        if (!want) {
            this.flushSave(true);
            this._reset();
        } else {
            this._buildTimers();
        }
        this.ver++;
    }

    setRollout(on) {
        const want = !!on;
        if (want === this.rollout) return;
        this.rollout = want;
        if (!this.isBusy()) this.stand.rollout = want;
        this.ver++;
    }

    onDemoChanged() {
        this._reset();
        this.ver++;
    }

    _reset() {
        [this.stand, this.roll, this.brakes, this.slope, this.spin, this.shifts].forEach((x) => x.reset());
        this.settle = null; this.speedKmh = null; this.gLong = null;
    }

    onSpeedMph(t, mph) {
        if (!this.active || !isNum(mph) || mph < 0) return;
        if (t <= this.speedT) return;
        if (t - this.speedT > GAP_LOST_MS) this._cut();
        const kmh = mph * MPH;
        this.speedKmh = kmh;
        this.speedT = t;
        if (this.stand.state !== 'run' && this.stand.rollout !== !!this.getRollout()) {
            this.stand.rollout = !!this.getRollout();
            this.rollout = this.stand.rollout;
        }
        if (this.settle && kmh >= LAUNCH_KMH) this.settle = null;
        this.slope.speed(t, kmh);
        this.spin.speed(t, kmh);
        this.shifts.speed(t, kmh);
        this.stand.feed(t, kmh);
        this.roll.feed(t, kmh);
        this.brakes.feed(t, kmh, this.gLong);
        this.flushSave(false);
    }

    onAccelG(t, gLong) {
        if (!this.active || !isNum(gLong) || Math.abs(gLong) > 3) return;
        this.gLong = gLong;
        const a = gLong * G0;
        this.slope.accel(t, a);
        this.spin.accel(t, a);
        if (this.speedKmh !== null && t - this.speedT <= 1500) {
            this.brakes.feed(t, this.speedKmh, gLong);
        }
        if (this.settle) {
            if (this.speedKmh !== null && this.speedKmh >= LAUNCH_KMH) {
                this.settle = null;
            } else if (t >= this.settle.from) {
                this.settle.sum += gLong;
                this.settle.n++;
                if (t - this.settle.from >= 1000 && this.settle.n >= 5) {
                    const pct = round1(Math.max(-30, Math.min(30, this.settle.sum / this.settle.n * 100)));
                    const run = this.settle.run;
                    this.settle = null;
                    run.slopeAll = pct;
                    this._recomputeBests(run.demo ? this.demoStore : this.saved);
                    if (!run.demo) { this.dirty = true; this.flushSave(false); }
                    this.ver++;
                }
            }
        }
    }

    onRpm(t, rpm) {
        if (!this.active || !isNum(rpm)) return;
        this.shifts.rpm(t, rpm);
    }

    onGear(t, gearText) {
        if (!this.active || !gearText) return;
        const n = /^[1-9]$/.test(String(gearText)) ? Number(gearText) : null;
        if (n !== null) this.shifts.gear(t, n);
    }

    _cut() { this.stand.cut(); this.roll.cut(); this.brakes.cut(); }

    idle(now) {
        if (!this.active) return;
        if (this.isBusy() && now - this.speedT > GAP_LOST_MS) { this._cut(); this.ver++; }
        this.stand.idle(now);
        this.roll.idle(now);
        this.flushSave(false);
    }

    _bestKey(k, rollout) {
        const sp = STAND_SPLITS.find((s) => s.key === k);
        const fromSpeed = !!(sp && sp.fromSpeed) || ROLL_WINDOWS.some((w) => w.key === k);
        return k + (!fromSpeed && rollout ? '@ro' : '');
    }

    _downhill(pct) {
        return isNum(pct) && pct < -SLOPE_LIMIT_PCT;
    }

    _recomputeBests(st) {
        st.best = {};
        st.bestBrake = {};
        for (let i = st.runs.length - 1; i >= 0; i--) {
            const r = st.runs[i];
            if (r.kind === 'brake') {
                Object.keys(r.result).forEach((k) => {
                    const cur = r.result[k];
                    if (!cur || !isNum(cur.m)) return;
                    if (!st.bestBrake[k] || cur.m < st.bestBrake[k].m) {
                        st.bestBrake[k] = { m: cur.m, s: cur.s, at: r.at, slope: r.slopeAll, id: r.id };
                    }
                });
            } else {
                Object.keys(r.result).forEach((k) => {
                    const sl = r.slope && r.slope[k] !== undefined ? r.slope[k] : r.slopeAll;
                    if (this._downhill(sl)) return;
                    const bk = this._bestKey(k, r.rollout);
                    const val = r.result[k];
                    if (!isNum(val)) return;
                    if (!st.best[bk] || val < st.best[bk].s) {
                        st.best[bk] = { s: val, trap: r.trap && r.trap[k], at: r.at, slope: sl, id: r.id };
                    }
                });
            }
        }
    }

    /** The oldest runs go, but never one that holds a best time. */
    _prune(st) {
        const holds = {};
        [st.best, st.bestBrake].forEach((b) => Object.keys(b).forEach((k) => { holds[b[k].id] = true; }));
        for (let i = st.runs.length - 1; i > 0 && st.runs.length > KEEP_RUNS; i--) if (!holds[st.runs[i].id]) st.runs.splice(i, 1);
    }

    _recordRun(run) {
        const demo = !!this.getDemo();
        const st = demo ? this.demoStore : this.saved;
        run.id = st.seq++;
        run.demo = demo;
        run.outsideF = this.getOutsideF();
        st.runs.unshift(run);
        this._recomputeBests(st);
        this._prune(st);
        if (!demo) {
            this.dirty = true;
            this.flushSave(false);
        }
        this.ver++;
    }

    _onStandDone(r) {
        const tl = r.tLaunch !== null ? r.tLaunch : r.t0;
        const sl = {};
        let tLast = r.t0;
        STAND_SPLITS.forEach((s) => {
            if (r.result[s.key] === undefined) return;
            const endMs = r.t0 + (s.dist ? r.cross['d' + s.dist] : r.cross[s.to]) * 1000;
            const startMs = s.from ? r.t0 + r.cross[s.from] * 1000 : tl;
            sl[s.key] = this.slope.over(startMs, endMs);
            if (endMs > tLast) tLast = endMs;
        });
        const allSlope = this.slope.over(tl, tLast);
        const shiftList = this.shifts.between(tl, r.tEnd, 1).map((x) => ({
            t: round2((x.t - r.t0) / 1000), from: x.from, to: x.to, rpm: x.rpm, kmh: x.kmh,
        }));
        this._recordRun({
            kind: 'stand',
            at: Date.now(),
            rollout: !!r.rollout,
            result: r.result,
            trap: r.trap,
            vmax: round1(r.vmax),
            slope: sl,
            slopeAll: allSlope,
            downhill: this._downhill(allSlope),
            spin: this.spin.result(),
            shifts: shiftList,
            trace: r.trace,
        });
    }

    _onRollDone(r) {
        if (this.rollInLaunch) return;
        const keys = Object.keys(r.result), sl = {};
        keys.forEach((k) => { sl[k] = this.slope.over(r.start[k], r.end[k]); });
        const t1 = Math.min.apply(null, keys.map((k) => r.start[k]));
        const t2 = Math.max.apply(null, keys.map((k) => r.end[k]));
        const allSlope = this.slope.over(t1, t2);
        const shiftList = this.shifts.between(r.t0, r.tEnd, null).map((x) => ({
            t: round2((x.t - r.t0) / 1000), from: x.from, to: x.to, rpm: x.rpm, kmh: x.kmh,
        }));
        this._recordRun({
            kind: 'roll',
            at: Date.now(),
            rollout: false,
            result: r.result,
            trap: {},
            vmax: round1(r.vmax),
            slope: sl,
            slopeAll: allSlope,
            downhill: this._downhill(allSlope),
            spin: null,
            shifts: shiftList,
            trace: r.trace,
        });
    }

    _onBrakeDone(r) {
        const run = {
            kind: 'brake',
            at: Date.now(),
            rollout: false,
            result: r.result,
            peakG: isNum(r.g) ? round2(r.g) : null,
            vmax: round1(r.from),
            slope: {},
            slopeAll: null,
            downhill: false,
            spin: null,
            shifts: [],
            trace: r.trace,
        };
        this._recordRun(run);
        this.settle = { run, from: r.tEnd + SETTLE_MS, sum: 0, n: 0 };
    }

    deleteRun(id) {
        const st = this.store();
        st.runs = st.runs.filter((r) => r.id !== id);
        this._recomputeBests(st);
        if (!this.getDemo()) { this.dirty = true; this.flushSave(true); }
        this.ver++;
    }

    clearAll() {
        const st = this.store();
        st.runs = []; st.best = {}; st.bestBrake = {};
        if (!this.getDemo()) { this.dirty = true; this.flushSave(true); }
        this.ver++;
    }
}

module.exports = {
    MPH, FT, G0, LAUNCH_KMH, SLOPE_LIMIT_PCT, KEEP_RUNS,
    STAND_SPLITS, ROLL_WINDOWS, STOP_TARGETS, visibleSplits,
    RunTimer, RollTimer, Brakes, Slope, Wheelspin, ShiftLog, TimerSession,
};
