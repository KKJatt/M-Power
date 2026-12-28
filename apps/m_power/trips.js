'use strict';
/**
 * trips.js - the trip computer: distance, fuel, time and cost of each drive, and what they add up to.
 *
 * Adapted from the trip computer and fuel signal of idrive7-apps' Live Data (https://github.com/cauliflowermossgrape/idrive7-apps,
 * apps/live_data/trips.js and signals.js, MIT License, Copyright (c) 2026 cauliflowermossgrape; the license is in NOTICE), changed for M Power in 2026.
 *
 * A trip runs from the engine's start until it has been off and the car standing for END_MS (a stop for gas is the same trip).
 * Distance is the car's speed over time, fuel the fuel used over time. Kept in trips.json, which never grows: the trip going on, the last
 * KEEP, a total for each of the last DAYS days, and one of all. Miles and gallons.
 */
const fs = require('fs');
const path = require('path');

const END_MS = 10 * 60000, KEEP = 5, DAYS = 31;
const GAP_MS = 5000;                // a longer time between two samples is not counted
const SAVE_MS = 60000;

const two = (n) => (n < 10 ? '0' : '') + n;
const dayKey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()); };
/** The day n days before (a day can have 23 or 25 hours) */
const daysAgo = (t, n) => { const d = new Date(t); d.setHours(12); d.setDate(d.getDate() - n); return dayKey(d.getTime()); };
const isNum = (x) => typeof x === 'number' && isFinite(x);
const cut = (x, d) => Math.round(x * Math.pow(10, d)) / Math.pow(10, d);

/** What a trip and a total have in common. fmi: miles driven while the fuel used was known; open: gallons without a price */
const SUMS = ['n', 'mi', 'gal', 'fmi', 'cost', 'open'];
const blank = () => ({ n: 0, mi: 0, gal: 0, fmi: 0, cost: 0, open: 0 });
const PARTS = ['start', 'end', 'mi', 'gal', 'fmi', 'driveMs', 'idleMs', 'top'];
const whole = (o, keys) => !!o && typeof o === 'object' && keys.every((k) => isNum(o[k]) && o[k] >= 0);
/** a saved total, its numbers only */
const sum = (s) => { const o = blank(); SUMS.forEach((k) => { if (s && isNum(s[k]) && s[k] >= 0) o[k] = s[k]; }); return o; };
const trip = (s) => { const o = { price: isNum(s.price) && s.price > 0 ? s.price : null }; PARTS.forEach((k) => { o[k] = s[k]; }); return o; };
const add = (a, t) => { a.n++; a.mi += t.mi; a.gal += t.gal; a.fmi += t.fmi; if (t.price) a.cost += t.gal * t.price; else a.open += t.gal; };

class Trips {
    constructor(saved) {
        const s = saved && typeof saved === 'object' ? saved : {};
        this.cur = whole(s.cur, PARTS) ? trip(s.cur) : null;
        this.list = Array.isArray(s.trips) ? s.trips.filter((x) => whole(x, PARTS)).slice(-KEEP).map(trip) : [];
        this.days = {};
        if (s.days && typeof s.days === 'object') Object.keys(s.days).forEach((k) => { if (/^\d{4}-\d\d-\d\d$/.test(k)) this.days[k] = sum(s.days[k]); });
        this.all = sum(s.all);
        this.price = null;          // $ a gallon now, or null
        this.last = null;           // when the last sample came: nothing is counted over a restart
        this.ver = 0;               // changes with everything counted
    }

    /** About once a second. now: steady ms; x: { mph, gph gallons an hour, running }, null: not known */
    feed(now, x) {
        const on = x.running === true, v = isNum(x.mph) && x.mph > 0 ? x.mph : 0, moving = v > 1.2;
        // over: no sign of life for END_MS; or the clock now is before it, so nobody knows how long ago it was
        if (this.cur && (now - this.cur.end > END_MS || now < this.cur.end - 60000)) this.finish();
        if (!this.cur) {
            this.last = now;
            if (!on && !moving) return;
            this.cur = { start: now, end: now, mi: 0, gal: 0, fmi: 0, driveMs: 0, idleMs: 0, top: 0, price: null };
            this.ver++;
            return;
        }
        const c = this.cur, dt = this.last === null ? 0 : now - this.last;
        this.last = now;
        if (!on && !moving) return;
        c.end = now; this.ver++;
        if (dt <= 0 || dt > GAP_MS) return;
        const h = dt / 3600000;
        c.mi += v * h;
        if (v > c.top) c.top = v;
        if (moving) c.driveMs += dt; else c.idleMs += dt;
        if (isNum(x.gph) && x.gph >= 0) { c.gal += x.gph * h; c.fmi += v * h; }
    }

    /** The trip going on is over: kept, but for one that went nowhere. */
    finish() {
        const c = this.cur;
        this.cur = null; this.ver++;
        if (!c || (c.mi < 0.05 && c.gal < 0.01)) return;
        const t = trip(c);
        ['mi', 'fmi'].forEach((k) => { t[k] = cut(t[k], 3); }); t.gal = cut(t.gal, 4); t.top = cut(t.top, 1); t.price = this.price;
        this.list.push(t);
        while (this.list.length > KEEP) this.list.shift();
        const k = dayKey(t.start);
        add(this.days[k] || (this.days[k] = blank()), t);
        // (by their number, not by date: one drive with the clock years ahead would clear them all)
        Object.keys(this.days).sort().slice(0, -DAYS).forEach((d) => { delete this.days[d]; });
        add(this.all, t);
    }

    /** A trip as the page shows it: mpg null under a third of a mile, cost null without a price or any fuel known. */
    show(t) {
        if (!t) return null;
        const p = t.price || this.price, ms = t.driveMs + t.idleMs;
        return { start: t.start, mi: t.mi, gal: t.gal > 0 ? t.gal : null, mpg: mpg(t.fmi, t.gal), cost: p && t.gal > 0 ? t.gal * p : null, driveMs: t.driveMs, idleMs: t.idleMs, speed: ms > 30000 && t.driveMs ? t.mi / (t.driveMs / 3600000) : null, top: t.top, dark: t.mi - t.fmi };
    }
    /** What all of the last n days (0: everything) add up to, with the trip going on. */
    total(n, now) {
        const o = n ? blank() : sum(this.all), from = n ? daysAgo(now, n - 1) : '', to = dayKey(now), c = this.cur;
        if (n) Object.keys(this.days).forEach((d) => { if (d >= from && d <= to) SUMS.forEach((k) => { o[k] += this.days[d][k]; }); });
        if (c && (!n || dayKey(c.start) >= from)) add(o, Object.assign({}, c, { price: null }));
        const money = o.open > 1e-6 && !this.price ? null : o.cost + o.open * (this.price || 0);
        return { n: o.n, mi: o.mi, gal: o.gal > 0 ? o.gal : null, mpg: mpg(o.fmi, o.gal), cost: o.gal > 0 ? money : null, dark: o.mi - o.fmi };
    }
    /** Everything the page shows */
    view(now) { return { cur: this.show(this.cur), last: this.list.map((t) => this.show(t)).reverse(), totals: [1, 7, 30, 0].map((n) => this.total(n, now)), price: this.price }; }
    toJSON() { return { v: 1, cur: this.cur, trips: this.list, days: this.days, all: this.all }; }
}
const mpg = (mi, gal) => (mi >= 0.3 && gal > 0.002 ? Math.min(999, mi / gal) : null);

/**
 * How fast fuel is used, from the car's own signal of the fuel injected: a counter (16 bits, it starts over) whose step nobody has
 * published. The step is learned from the engine computer's own fuel use while both are known: the middle of the last ratios, once they agree.
 * From then on trips need nothing of the engine computer.
 */
class Flow {
    constructor(k) { this.k = isNum(k) && k > 0 ? k : null; this.last = null; this.n = 0; this.ms = 0; this.rate = null; this.rateT = 0; this.ratios = []; }
    feed(raw, t) {
        if (!isNum(raw) || raw < 0 || raw >= 65535) return;
        if (this.last && t > this.last.t) {
            const d = (raw - this.last.raw + 65536) % 65536, dt = t - this.last.t;
            if (dt > GAP_MS || d > 40000) { this.n = this.ms = 0; this.rate = null; } else {        // a gap, or it began anew
                this.n += d; this.ms += dt;
                if (this.ms >= 1000) { this.rate = this.n / this.ms * 1000; this.rateT = t; this.n = this.ms = 0; }
            }
        }
        this.last = { raw, t };
    }
    /** liters an hour while the signal is current, else null */
    lph(t) { return this.k && this.rate !== null && t - this.rateT <= 3500 ? this.rate * this.k : null; }
    /** The engine computer's liters an hour at the same time. True when the step is new or moved by more than 2 %. */
    learn(lph, t) {
        if (!(this.rate > 0) || !(lph > 0.5) || t - this.rateT > 1500) return false;
        this.ratios.push(lph / this.rate);
        if (this.ratios.length > 30) this.ratios.shift();
        if (this.ratios.length < 10) return false;
        const s = this.ratios.slice().sort((a, b) => a - b), at = (q) => s[Math.floor(s.length * q)];
        if (at(0.75) / at(0.25) > 1.3) return false;
        const was = this.k;
        this.k = at(0.5);
        return !was || Math.abs(this.k - was) / was > 0.02;
    }
}

/** The file: read once, written whole or not at all. One that cannot be read is put aside, not written over. */
class Store {
    constructor(dir, log) {
        this.file = dir ? path.join(dir, 'trips.json') : null; this.log = log; this.at = -SAVE_MS; this.ver = 0; this.bad = 0;
        let s = null;
        if (this.file) {
            let text = null;
            try { text = fs.readFileSync(this.file, 'utf8'); } catch (e) {
                // (there, but it cannot be read now: left as it is, and nothing is saved over it until the next start)
                if (e && e.code !== 'ENOENT') { log.warn('trips: the saved ones cannot be read now: ' + (e.message || e)); this.file = null; }
            }
            if (text !== null) try { s = JSON.parse(text); if (!s || typeof s !== 'object' || Array.isArray(s)) throw new Error('not trips'); } catch (e) { s = null; log.warn('trips: the saved ones cannot be read, put aside'); try { fs.renameSync(this.file, this.file + '.bad'); } catch (e2) { this.file = null; } }
        }
        this.trips = new Trips(s); this.flow = new Flow(s && s.step);
        // (the car's own count of its whole life, as last read: feed.js _life)
        this.life = s && s.life && s.life.mi > 0 && s.life.gal > 0 ? { mi: Number(s.life.mi), gal: Number(s.life.gal) } : null;
    }
    /** Once a minute while something changes; now: at once. */
    save(t, now) {
        const v = this.trips.ver;
        if (!this.file || v === this.ver || (!now && t - this.at < SAVE_MS)) return;
        this.at = t;
        try {
            const tmp = this.file + '.tmp';
            // (on the disk before it takes the old one's place: the power can go at any moment)
            const fd = fs.openSync(tmp, 'w');
            try { fs.writeFileSync(fd, JSON.stringify(Object.assign(this.trips.toJSON(), { step: this.flow.k, life: this.life }))); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
            fs.renameSync(tmp, this.file);
            this.ver = v;
        } catch (e) { if (this.bad++ % 60 === 0) this.log.warn('trips: not saved: ' + (e && e.message || e)); }
    }
}

module.exports = { Trips, Flow, Store, dayKey, END_MS, KEEP };
