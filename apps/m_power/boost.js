'use strict';
/**
 * boost.js - what the engine computer is asked: the pressure it measures, minus the outside air's (boost), and, where a page
 * needs them, a manual's gear, how fast fuel is used, and the values of engine.js. All of it goes through the one loop here, so there is never more than one request waiting.
 *
 * Standard OBD requests that only read (service 01), one at a time: the next goes out when the last one's answer is in.
 *   PID 70  boost pressure control: bit 1 = actual pressure A is there (bytes 3-4), bit 4 = actual B (7-8), 1/32 kPa
 *   PID 87  intake manifold pressure: bit 0 = A (1-2), bit 1 = B (3-4), 1/32 kPa
 *   PID 0B  intake manifold pressure, kPa; 255 is as far as it goes, so it counts as no reading
 *   PID 33  outside air pressure, kPa: at the start and then about every 30 s
 * (the first byte of 70 and 87 says what is there; all are absolute pressures; docs/SOURCES.md)
 * Without a reading of the outside air there is no boost. The pressure the computer aims for, in PID 70 as well (bit 0, bytes 1-2), is
 * only ever the boost target (aim()), and only if it goes up when the boost does.
 *
 * JOBS (docs/SOURCES.md): the gear is the engine computer's own (service 22, identifier 5881, "actual gear": 1 to 8 a gear, anything
 * else none); 564F, its internal gear, is only shown raw on the Check page; fuel is PID 5E (0.05 l/h), else identifier 5656 (ml/s).
 *
 * The list (needs(): list) is what Fuel & Air or Details shows, over and over, what moves more often than what hardly does (engine.js). A value
 * the car refuses is tried the next way it can be had, and after the last way once a minute, then less often. Each is asked for alone
 * first; once the length of its answer is known, several go in one request, as many as the car takes.
 *
 * Behind the other pages the rest of Details is filled in (needs(): fill): from a few seconds after the start, one request a second
 * until each value has been asked for once, then one every two seconds, all of them in turn, so Details has its numbers when it opens.
 *
 * Which PID works is found once, when the Power page opens. A car that answers slowly or not at all is asked less often
 * (up to every 5 s), and faster again as soon as it answers.
 */
const { steady } = require('./kit/steady');
const { VALUES, read } = require('./engine');

const PSI = 0.1450377;                  // one kPa
const ENGINE = 0x12;
const PIDS = [0x70, 0x87, 0x0B], AIR = 0x33;
const AIR_MS = 30000, TIMEOUT_MS = 1000, TIMEOUT_MAX = 5000, WAIT_MAX = 5000, FRESH_MS = 1500;

// more the Data page shows, one of them now and then between two readings of the pressure: the same standard requests (SAE J1979)
const MORE = {
    load: { pid: 0x04, name: 'Engine load', k: (d) => d[0] * 100 / 255, n: 1 },                 // %
    intake: { pid: 0x0F, name: 'Intake air', k: (d) => (d[0] - 40) * 1.8 + 32, n: 1 },          // F
    volts: { pid: 0x42, name: 'Battery voltage', k: (d) => (d[0] * 256 + d[1]) / 1000, n: 2 },
};
/**
 * What the car has driven and burnt in its whole life: { mi, gal }, or null when that cannot be. Every US car from 2021 on has to keep it (13 CCR
 * 1968.2 (g)(6)); BMW keeps it in places of its own as well. No layout is confirmed on this engine, so only an answer of exactly the right length counts.
 */
const u32 = (d, i) => ((d[i] << 24 | d[i + 1] << 16 | d[i + 2] << 8 | d[i + 3]) >>> 0), KEPT = (n) => n > 0 && n !== 0xFFFFFFFF && n !== 0x7FFFFFFF;
function life(km, l) { const mi = km * 0.621371, gal = l * 0.264172, mpg = mi / gal; return mi >= 1 && gal > 0 && mi < 1e6 && mpg >= 4 && mpg <= 80 ? { mi, gal } : null; }
// SAE J1979 service 09, 17: distance lately and in all (0.1 km), fuel lately and in all (0.01 l). Some put the count, 1, before it
function tracked(d) {
    const x = d.length === 17 && d[0] === 1 ? d.slice(1) : d;
    return x.length === 16 && KEPT(u32(x, 4)) && KEPT(u32(x, 12)) ? life(u32(x, 4) * 0.1, u32(x, 12) * 0.01) : null;
}
// what else can be asked for (needs()): name: [{ sid, data, n: bytes the answer needs, k }] (the next one when a car refuses the first), how often, how long it holds
const JOBS = {
    gear: { ways: [{ sid: 0x22, data: [0x58, 0x81], n: 1, k: (d) => d[0] }], ms: 150, old: 1200 },
    inner: { ways: [{ sid: 0x22, data: [0x56, 0x4F], n: 1, k: (d) => d[0] }], ms: 500, old: 2000 },
    fuel: { ways: [{ sid: 0x01, data: [0x5E], n: 2, k: (d) => (d[0] * 256 + d[1]) * 0.05 }, { sid: 0x22, data: [0x56, 0x56], n: 2, k: (d) => (d[0] * 256 + d[1]) * 0.00119209 * 3.6 }], ms: 400, old: 3500 },
    life: { ways: [{ sid: 0x09, data: [0x17], n: 1, k: tracked }, { sid: 0x22, data: [0xF8, 0x17], n: 1, k: tracked },
        { sid: 0x22, data: [0x41, 0x02], n: 1, k: (d) => (d.length === 22 && KEPT(u32(d, 0)) && KEPT(u32(d, 7)) ? life(u32(d, 0), u32(d, 7)) : null) },
        { sid: 0x22, data: [0x40, 0x95], n: 1, k: (d) => (d.length === 30 && KEPT(u32(d, 2)) ? life(u32(d, 2) * 0.001, u32(d, 2) * 0.001 * (d[0] * 256 + d[1]) * 0.00001) : null) }],
    ms: 60000, old: 1e9, once: true },          // (once: an answer that does not fit is a no, and one no is enough)
};
const JOB_KEYS = Object.keys(JOBS), REFUSED_MS = 60000;
const MORE_KEYS = Object.keys(MORE), MORE_MS = 600, MORE_OLD = 8000;

const LIST_MS = 30, LIST_OLD = 12000, LIST_SLOW = 60000;       // between two of the list at least; how long one holds, and one that hardly changes
const FILL_FIRST = 5000, FILL_MS = 1000, FILL_AGAIN = 2000, FILL_EVERY = 20000;       // Details filled in behind: when it begins, between two requests until each was asked for once, and after that; how often each value is wanted
const NEVER = -1e12;         // asked: not yet
const MANY = 6, MANY_BYTES = 60;             // identifiers in one request, and bytes in its answer, at most
const PROBE_MS = 150;           // between two identifiers the Check page wants to see, at least
const BUSY = [0x21, 0x22, 0x24, 0x78];        // refused for now only: asked the same way again

const ok = (kpa) => (kpa > 10 && kpa < 600 ? kpa : null);
/** The measured pressure (kPa, absolute) in an answer 41 <pid> ..., or null. */
function pressureOf(pid, uds) {
    if (!uds || uds[0] !== 0x41 || uds[1] !== pid) return null;
    const d = uds.slice(2), word = (i) => (d.length > i + 1 ? ok((d[i] * 256 + d[i + 1]) / 32) : null);
    if (pid === 0x70) {
        const a = d[0] & 0x02 ? word(3) : null;
        return a !== null ? a : d[0] & 0x10 ? word(7) : null;
    }
    if (pid === 0x87) {
        const a = d[0] & 0x01 ? word(1) : null;
        return a !== null ? a : d[0] & 0x02 ? word(3) : null;
    }
    if (pid === 0x0B) return d.length && d[0] !== 255 ? ok(d[0]) : null;
    if (pid === AIR) return d.length && d[0] >= 50 && d[0] <= 115 ? d[0] : null;
    return null;
}

class Boost {
    /** link: readonly-diag.js ReadOnlyDiag; onReading(psi, t): each real reading. */
    constructor(link, log, onReading) {
        this.link = link; this.log = log; this.onReading = onReading || (() => {});
        this.on = false; this.running = false;
        this.pid = null;                // the one that works on this car
        this.air = null; this.airT = 0; this.airTry = 0;
        this.psi = null; this.was = -99; this.t = 0; this.raw = null; this.kpa = null;
        this.patience = TIMEOUT_MAX;    // how long an answer is waited for (_ask)
        this.wait = 0;                  // pause before the next request (0: at once)
        this.reset();
        this.said = {};
        this.need = {}; this.jobs = {};
        JOB_KEYS.forEach((k) => { this.jobs[k] = { way: 0, due: 0, no: 0, v: null, t: 0, raw: null }; });
        this.probed = {}; this.probeTurn = 0; this.probeDue = 0;   // identifier -> { uds: its last answer or null, t, lost }
        this.got = {}; this.no = {}; this.turn = 0; this.wantMore = false; this.moreT = 0; this.findT = 0; this.heardT = -1e9;
        this.askT = -1e9; this.vals = {}; this.listDue = 0; this.listLost = 0; this.listT = -1e9; this.fillDue = 0; this.forgotT = NEVER;
        this.lens = {}; this.many = MANY; this.manyNo = 0; this.manyOut = 0; this.manyT = 0; this.manyLost = -1e9;           // identifier -> bytes of its answer
        this.aimed = { v: null, t: -1e9, no: 0, sure: false, out: false };
    }
    /** The test's figures from here on. */
    reset() { this.sent = 0; this.missed = 0; this.errors = 0; this.slow = 0; this.took = []; this.at = []; this.last = null; }

    start() {
        if (this.on) return;
        this.on = true; this.wait = 0; this.findT = 0;
        JOB_KEYS.forEach((k) => { this.jobs[k].due = 0; });
        this.listDue = 0; this.listLost = 0;
        this.link.wake && this.link.wake();
        if (!this.running) this._run();
    }
    stop() { this.on = false; if (this.link.cancel) this.link.cancel(); if (this.wakeUp) this.wakeUp(); }

    /** What to ask for from now on: { pressure: true or every so many ms, gear, inner, fuel: true or every so many ms, list: keys of engine.js VALUES or null, rest: ms at least between two requests of the list (0: LIST_MS), fill: more such keys to ask for slowly beside the list, or null, probe: identifiers to keep the answers of, as they came, or null } */
    needs(o) {
        const was = this.need;
        this.need = o; this.findT = 0;
        if (o.list && (String(o.list) !== String(was.list) || o.rest !== was.rest)) this.listDue = 0;
        if (o.fill && !was.fill) this.fillDue = Math.max(this.fillDue, steady() + FILL_FIRST);
        if (o.fuel && !was.fuel) this.jobs.fuel.due = Math.min(this.jobs.fuel.due, steady());
        if (this.wakeUp && (o.rest !== was.rest || Object.keys(o).some((k) => o[k] && (!was[k] || (k === 'list' ? String(o.list) !== String(was.list) : k === 'pressure' && o[k] !== was[k]))))) { this.wait = 0; this.wakeUp(); }
    }
    _rest() { return this.need.rest || LIST_MS; }
    /** The readings so far are of another drive: none is shown until it comes again. (What was learned about the car stays.) */
    forget() { Object.keys(this.vals).forEach((k) => { this.vals[k].v = null; }); this.psi = null; this.was = -99; this.aimed.v = null; this.forgotT = steady(); }
    /** One of engine.js VALUES while it is current, else null */
    val(k, t) { const x = this.vals[k]; return x && x.v !== null && t - this.listT <= LIST_OLD && t - x.t <= (VALUES[k].every > 5000 ? LIST_SLOW : LIST_OLD) ? x.v : null; }
    /** A job's value while it is current, else null; job(k): { v, t, raw, no } as it came. */
    job(k) { return this.jobs[k]; }
    now(k, t) { const j = this.jobs[k]; return j.raw && t - j.t <= JOBS[k].old ? j.v : null; }

    /** on: also ask for MORE, one of them about every 0.6 s; every other request is for the pressure */
    more(on) { this.wantMore = !!on; }
    /** One of MORE while it is current, else null */
    extra(k, now) { const x = this.got[k]; return x && now - x.t <= MORE_OLD ? x.v : null; }
    /** The outside air's pressure in psi while it is current, else null */
    outside(now) { return this.air !== null && now - this.airT <= 3 * AIR_MS ? this.air * PSI : null; }
    /** psi while it is current, else null */
    /** What the pressure is meant to be (kPa, absolute), told along with it; null: this car does not say it there */
    aim(now) { const a = this.aimed; return a.v !== null && !a.out && now - a.t <= FRESH_MS ? a.v : null; }
    /** Is that the target? One that stays at the outside air's pressure while there is boost, and more of it, is none (o: { no, sure }) */
    _aims(o, kpa) {
        const up = this.psi !== null && steady() - this.t < 1000 && this.psi >= 4 && this.psi >= this.was;
        if (o.sure || !up || this.air === null) return true;
        if (kpa - this.air > 7) { o.sure = true; return true; }
        return ++o.no < 4;
    }
    value(now) { return this.psi !== null && (now || steady()) - this.t <= FRESH_MS ? this.psi : null; }
    /** Readings a second over the last three seconds. */
    rate(now) { now = now || steady(); this.at = this.at.filter((x) => now - x < 3000); return this.at.length / 3; }
    average() { return this.took.length ? this.took.reduce((a, b) => a + b, 0) / this.took.length : null; }
    status() { return !this.on || !this.need.pressure ? 'off' : this.pid === null ? 'looking' : this.value() === null ? (this.outside(steady()) === null ? 'no outside air reading' : 'no answer') : 'reading'; }

    _say(key, s) { if (!this.said[key]) { this.said[key] = true; this.log.info('boost: ' + s); } }
    _sleep(ms) {
        return new Promise((res) => {
            const t = setTimeout(done, ms), self = this;
            function done() { clearTimeout(t); self.wakeUp = null; res(); }
            this.wakeUp = done;
        });
    }

    /**
     * One request. -> the answer's bytes, or null (none came). Never called while another waits.
     * An engine computer that has answered quickly and then does not has lost the request: the next goes after a second.
     * One not heard yet, or slow, is given up to five, so a second request never goes out while it works on the first.
     */
    async _ask(pid) { return this._send(0x01, [pid]); }
    /** echo: how many bytes of the request its answer begins with (all, but for several identifiers) */
    async _send(sid, data, echo) {
        const t0 = steady();
        this.sent++;
        let uds = null;
        try { uds = await this.link.physical(ENGINE, sid, data, this.patience, (u) => (u[0] === sid + 0x40 && data.slice(0, echo).every((b, i) => u[i + 1] === b)) || (u[0] === 0x7F && u[1] === sid)); } catch (e) { this._say('link', 'request failed: ' + (e && e.message || e)); }
        const ms = steady() - t0;
        if (uds === undefined) { this.sent--; return undefined; }           // dropped before it was sent (the page closed)
        if (!uds) this.missed++;
        else {
            this.heardT = steady();
            this.patience = Math.max(TIMEOUT_MS, Math.min(TIMEOUT_MAX, ms * 5));
            this.took.push(ms); if (this.took.length > 50) this.took.shift();
            this.slow = Math.max(this.slow, ms); this.last = ms;
            if (uds[0] === 0x7F) this.errors++;
        }
        return uds;
    }
    /** After a request: its answer good (faster again) or not (slower). */
    _pace(good) {
        if (good) this.wait = this.wait > 60 ? Math.floor(this.wait / 3) : 0;
        else this.wait = Math.min(WAIT_MAX, Math.max(60, this.wait * 2));
    }

    async _find() {
        for (const pid of PIDS) {
            // (a second try for one that did not answer at all: the car may just have been busy)
            for (let tries = 0; tries < 2 && this.on; tries++) {
                const uds = await this._ask(pid);
                if (!this.on || uds === undefined) return;
                if (!uds) continue;
                if (pressureOf(pid, uds) !== null) { this.pid = pid; this.wait = 0; this._say('pid', 'measured pressure from PID ' + pid.toString(16).toUpperCase()); this._take(pid, uds); return; }
                break;                  // refused, or it does not measure this
            }
            if (!this.on) return;
        }
    }
    _take(pid, uds) {
        const kpa = pressureOf(pid, uds);
        if (kpa === null) return false;
        this.kpa = kpa; this.raw = uds.slice(2);
        const now = steady();
        if (this.outside(now) === null) return true;               // (none, or one from too long ago)
        this.was = this.psi === null ? -99 : this.psi; this.psi = (kpa - this.air) * PSI; this.t = now;
        if (pid === 0x70 && uds.length > 4 && uds[2] & 0x01) {
            const a = this.aimed; a.v = ok((uds[3] * 256 + uds[4]) / 32); a.t = now;
            if (a.v !== null && !a.out && !this._aims(a, a.v)) { a.out = true; this._say('aim', 'PID 70 gives no boost target'); }
        }
        this.at.push(now); if (this.at.length > 200) this.at.shift();
        this.onReading(this.psi, now);
        return true;
    }
    async _airNow() {
        this.airTry = steady();
        const uds = await this._ask(AIR);
        const kpa = pressureOf(AIR, uds);
        if (kpa !== null) { this.air = kpa; this.airT = steady(); }
        return !!uds || uds === undefined;
    }

    /** The next of MORE this car has (one refused three times is left out). -> did the engine computer answer (null: nothing to ask) */
    async _askMore() {
        const list = MORE_KEYS.filter((k) => !(this.no[k] >= 3));
        this.moreT = steady();
        if (!list.length) return null;
        const k = list[this.turn++ % list.length], m = MORE[k], uds = await this._ask(m.pid);
        if (uds === undefined) return true;
        if (uds && uds[0] === 0x41 && uds.length >= 2 + m.n) { this.got[k] = { v: m.k(uds.slice(2)), t: steady(), raw: uds.slice(2) }; this.no[k] = 0; } else if (uds) this.no[k] = (this.no[k] || 0) + 1;
        return !!uds;
    }

    /** The next of what Details is filled in with. When the page's own list is next due stays as it was. */
    async _askFill(list) {
        const due = this.listDue, t = steady(), old = (k) => { const x = this.vals[k]; return !x || (t - x.asked > FILL_EVERY && !(x.until > t)); };
        // (what a reading just in is measured against comes right after it, or the two are never current together)
        const pair = list.find((k) => VALUES[k].minus && list.indexOf(VALUES[k].minus) >= 0 && this.vals[k] && t - this.vals[k].t < 5000 && old(VALUES[k].minus));
        await this._askList(pair ? [VALUES[pair].minus] : list, FILL_EVERY);
        this.listDue = Math.min(this.listDue, due);
        const first = list.some((k) => { const x = this.vals[k]; return !x || x.asked === NEVER || (x.asked < this.forgotT && !(x.until > t)); });
        // (a car that does not answer is asked less often)
        this.fillDue = steady() + (first ? FILL_MS : FILL_AGAIN) * (1 + this.listLost);
    }
    /** The next of the list. One answer can hold more than one of them. every: ms, all of them wanted equally often (none: each as engine.js says) */
    async _askList(list, every) {
        const t0 = steady();
        // one never asked for goes first, so everything has had its turn before anything comes again; then the one longest overdue for how often it is wanted (engine.js: every)
        let k = null, most = 0;
        const late = (q) => { const x = this.vals[q]; return x.until > t0 ? 0 : (t0 - x.asked) / (every || VALUES[q].every); };
        if (this.aim(t0) !== null) list = list.filter((q) => q !== 'target');
        list.forEach((q) => { if (!this.vals[q]) this.vals[q] = { way: 0, no: 0, v: null, t: -1e9, until: 0, asked: NEVER, out: 0, good: -1 }; const l = this.vals[q].asked === NEVER ? 1e9 : late(q); if (l > most && l > (VALUES[q].every < 5000 ? 0.2 : 0.5)) { most = l; k = q; } });
        // (all of it fresh: a moment's rest)
        if (k === null) { this.listDue = t0 + Math.max(this._rest(), list.some((q) => !(this.vals[q].until > t0)) ? 2 * LIST_MS : 1000); return; }
        const x = this.vals[k], w = VALUES[k].ways[x.way], also = this._along(list, w, late);
        if (also.length > 1) { await this._askMany(list, also, t0); return; }
        const uds = await this._send(w.sid, w.data);
        if (uds === undefined) return;
        x.asked = t0;
        // (each once without the pause, so the lines behind another page start at once)
        this.listDue = Math.max(steady(), t0 + (list.some((q) => this.vals[q].asked === NEVER && !this.vals[q].way) ? LIST_MS : this._rest()));
        const next = (q) => { q.no = 0; q.way++; q.asked = NEVER; };
        // (every way tried: this car does not have it; asked for less and less often: after a minute, two, ... ten)
        const out = () => { if (x.way >= VALUES[k].ways.length) { x.way = 0; x.out = Math.min(10, x.out + 1); x.until = t0 + REFUSED_MS * x.out; x.asked = x.until - 2 * VALUES[k].every; } };
        // no answer to this one, twice, while others are answered: a no as well
        if (!uds && t0 - this.heardT < 5000 && (x.lost = (x.lost || 0) + 1) >= 2) { x.lost = 0; next(x); out(); }
        if (uds) x.lost = 0;
        if (!uds) { this.listLost = Math.min(6, this.listLost + 1); this.listDue = steady() + Math.max(this._rest(), Math.min(WAIT_MAX, 100 * Math.pow(2, this.listLost))); return; }
        this.listLost = 0; this.listT = steady();
        if (uds[0] === 0x7F) {
            // (it does not have this one, or has no time for it: the last byte says which)
            // (a way that has worked is not given up for one refusal: it may have been meant for another app)
            if ((BUSY.indexOf(uds[2]) < 0 && x.good !== x.way) || ++x.no >= 3) next(x);
            out(); return;
        }
        const d = uds.slice(1 + w.data.length);
        if (w.sid === 0x22) this.lens[w.data] = d.length;
        this._give(list, w, d, t0);
    }
    /** An answer's bytes to every value of the list that stands in it. */
    _give(list, w, d, t0) {
        list.forEach((q) => {
            const y = this.vals[q], z = y && VALUES[q].ways[y.way];
            if (!z || z.sid !== w.sid || String(z.data) !== String(w.data)) return;
            y.v = read(q, z, d); y.t = steady(); y.asked = t0; y.out = 0;
            const nowhere = () => { y.no = 0; y.good = -1; y.way = (y.way + 1) % VALUES[q].ways.length; y.v = null; };
            // no reading in it, three times, and never one before: perhaps the next way has one
            if (y.v !== null) { if (q === 'target' && !this._aims(y.aims || (y.aims = { no: 0, sure: false }), y.v / PSI)) { y.aims = null; nowhere(); return; } y.no = 0; y.good = y.way; } else if (y.good !== y.way && ++y.no >= 3) nowhere();
        });
    }
    /** The ways to ask for together with w: the most overdue of the list whose answers' lengths are known. */
    _along(list, w, late) {
        const out = [w], size = (z) => this.lens[z.data];
        // (a while after it was cut down: once more as many as before, it may have been a bad moment)
        if (this.many < MANY && steady() >= this.manyT) this.many = MANY;
        if (this.many < 2 || w.sid !== 0x22 || !size(w)) return out;
        let bytes = 3 + size(w) + 2;
        list.map((q) => ({ z: VALUES[q].ways[this.vals[q].way], l: late(q), quick: VALUES[q].every < 5000 })).filter((o) => o.l > (o.quick ? 0 : 0.7) && o.z.sid === 0x22 && size(o.z)).sort((a, b) => b.l - a.l).forEach(({ z }) => {
            if (out.length >= this.many || out.some((o) => String(o.data) === String(z.data)) || bytes + size(z) + 2 > MANY_BYTES) return;
            out.push(z); bytes += size(z) + 2;
        });
        return out;
    }
    /** Several identifiers in one request. A car that refuses so many is asked for half as many from then on, one that does not answer for one at a time. */
    async _askMany(list, ways, t0) {
        const uds = await this._send(0x22, [].concat.apply([], ways.map((z) => z.data)), 2);
        if (uds === undefined) return;
        this.listDue = Math.max(steady(), t0 + this._rest());
        if (uds && uds[0] === 0x7F && BUSY.indexOf(uds[2]) >= 0) return;
        // (its parts in turn, each its identifier and as many bytes as when it was asked for alone, and nothing left over)
        const parts = [];
        let i = 1;
        const fits = !!uds && uds[0] === 0x62 && ways.every((z) => { const n = this.lens[z.data], there = uds[i] === z.data[0] && uds[i + 1] === z.data[1] && uds.length >= i + 2 + n; if (there) { parts.push([z, uds.slice(i + 2, i + 2 + n)]); i += 2 + n; } return there; }) && i === uds.length;
        if (!fits) {
            // (no answer: perhaps one of them has fallen silent. Each has to answer alone again before it is asked together with others)
            // (counted only if anything was answered since the last time: a car silent for a moment is not one that can't)
            if (!uds) { ways.forEach((z) => { delete this.lens[z.data]; }); if (this.heardT > this.manyLost) this.manyNo++; this.manyLost = t0; }
            if (uds || this.manyNo >= 2) { this.many = uds ? Math.floor(ways.length / 2) : 1; this.manyNo = 0; this.manyT = t0 + REFUSED_MS * Math.pow(2, this.manyOut = Math.min(8, this.manyOut + 1)); if (this.many < 2) this._say('many', 'the engine computer takes one identifier at a time'); }
            return;
        }
        if (ways.length === MANY) this.manyOut = 0;
        this.manyNo = 0; this.listLost = 0; this.listT = steady();
        parts.forEach((p) => this._give(list, p[0], p[1], t0));
    }

    /** The next identifier the Check page wants to see: asked alone, and what comes back is kept as it came. */
    async _probe(ids) {
        const id = ids[this.probeTurn++ % ids.length], uds = await this._send(0x22, [parseInt(id.slice(0, 2), 16), parseInt(id.slice(2), 16)]);
        if (uds === undefined) return;
        this.probeDue = steady() + PROBE_MS;
        const x = this.probed[id] || (this.probed[id] = { uds: null, t: 0 });
        x.lost = !uds;
        if (uds) { x.uds = uds; x.t = steady(); }
    }

    /** The job most overdue, or null. */
    _due(t) { let k = null; JOB_KEYS.forEach((j) => { if (this.need[j] && this.jobs[j].due <= t && (k === null || this.jobs[j].due < this.jobs[k].due)) k = j; }); return k; }
    _every(k) { const n = this.need[k]; return typeof n === 'number' ? n : JOBS[k].ms; }
    /** One request for a job. No answer: asked less and less often (to every 5 s), and the next way if this one never gave one. Refused three times: the next way, or once a minute. */
    async _job(k) {
        const j = this.jobs[k], w = JOBS[k].ways[j.way], t0 = steady(), uds = await this._send(w.sid, w.data);
        if (uds === undefined) return;
        const at = 1 + w.data.length;
        const v = uds && uds[0] === w.sid + 0x40 && uds.length >= at + w.n ? w.k(uds.slice(at)) : null;
        if (JOBS[k].once && uds && v === null) { this.pass(k); return; }
        if (uds && uds[0] === w.sid + 0x40 && uds.length >= at + w.n) { j.raw = uds.slice(at); j.v = v; j.t = steady(); j.no = 0; j.lost = 0; j.refused = false; j.good = j.way; j.due = t0 + this._every(k); return; }
        if (uds) {
            j.due = t0 + this._every(k);
            if (++j.no >= 3) { j.no = 0; j.way = (j.way + 1) % JOBS[k].ways.length; if (!j.way) { j.due = t0 + REFUSED_MS; j.refused = true; this._say(k, 'the engine computer does not give: ' + k); } }
        } else { j.lost = Math.min(1000, (j.lost || 0) + 1); j.due = steady() + Math.min(WAIT_MAX, JOBS[k].ms * Math.pow(2, j.lost - 1)); if (j.good !== j.way && j.lost % 3 === 0) j.way = (j.way + 1) % JOBS[k].ways.length; }
    }

    /** A job of the kind asked once: on to the next way at once; after the last it rests for ten minutes. */
    pass(k) {
        const j = this.jobs[k];
        j.raw = null; j.v = null; j.lost = 0; j.way = (j.way + 1) % JOBS[k].ways.length; j.due = steady() + (j.way ? 50 : 10 * REFUSED_MS);
        if (!j.way) { j.refused = true; this._say(k, 'the engine computer does not give: ' + k); }
        if (this.wakeUp) this.wakeUp();
    }

    /** When the next of the jobs or of the list is due. */
    _next() { return Math.min.apply(null, JOB_KEYS.map((x) => (this.need[x] ? this.jobs[x].due : Infinity)).concat(this.need.list ? this.listDue : Infinity, this.need.fill ? this.fillDue : Infinity)); }

    async _run() {
        this.running = true;
        let bad = 0, more = 0;              // more: when one of MORE last had an answer
        try {
            while (this.on) {
                if (this.wait) { await this._sleep(this.wait); if (!this.on) break; }
                const k = this._due(steady());
                if (k) { await this._job(k); if (!this.on) break; }
                const list = this.need.list;
                if (list && steady() >= this.listDue) { await this._askList(list); if (!this.on) break; }
                if (this.need.fill && steady() >= this.fillDue) { await this._askFill(this.need.fill); if (!this.on) break; }
                if (this.need.probe && steady() >= this.probeDue) { await this._probe(this.need.probe); if (!this.on) break; }
                if (!this.need.pressure) {
                    // only the jobs: until the next is due
                    this.wait = Math.max(5, Math.min(1000, this._next() - steady()));
                    continue;
                }
                // outside air: before the first reading, then every 30 s; one that never came is asked for again sooner
                if (steady() - (this.air === null ? this.airTry + 2000 : this.airTry + AIR_MS) >= 0) {
                    const got = await this._airNow();
                    if (!got) this._pace(false);
                    if (!this.on) break;
                    if (!got) continue;
                }
                if (this.wantMore && steady() - this.moreT >= MORE_MS) {
                    const got = await this._askMore();
                    if (!this.on) break;
                    // (no pressure to be had: these alone set the pace, and the search goes on now and then)
                    if (this.pid === null && got) more = steady();
                }
                if (this.pid === null) {
                    const others = (this.need.list && steady() - this.listT < 3000) || JOB_KEYS.some((x) => this.need[x] && this.jobs[x].raw && steady() - this.jobs[x].t < 3000), busy = others || steady() - more < 3000;
                    if (busy && steady() < this.findT) { this.wait = Math.max(5, Math.min(this.wantMore ? MORE_MS - (steady() - this.moreT) : 1000, this._next() - steady())); continue; }
                    await this._find();
                    this.finds = this.pid === null ? Math.min(4, (this.finds || 0) + 1) : 0;
                    this.findT = steady() + Math.min(REFUSED_MS, WAIT_MAX * Math.pow(2, others ? this.finds - 1 : 0));
                    if (this.on && this.pid === null) { this._say('none', 'the engine computer gives no measured pressure (tried PIDs 70, 87, 0B)'); this.wait = busy ? 60 : Math.min(WAIT_MAX, Math.max(1000, this.wait * 2)); }
                    continue;
                }
                // (on Details the pressure is one of many)
                if (typeof this.need.pressure === 'number' && steady() - this.askT < this.need.pressure) { this.wait = Math.max(5, Math.min(this.askT + this.need.pressure, this._next()) - steady()); continue; }
                this.askT = steady();
                const uds = await this._ask(this.pid);
                if (!this.on) break;
                const good = uds ? this._take(this.pid, uds) : false;
                this._pace(good);
                bad = good ? 0 : bad + 1;
                // it stopped giving readings for good: look again
                if (bad >= 12) { bad = 0; this.pid = null; this.said = {}; }
            }
        } catch (e) { this.log.error('boost', e); }
        this.running = false;
        if (this.on) setTimeout(() => { if (this.on && !this.running) this._run(); }, 1000);
    }
}

module.exports = { Boost, pressureOf, PSI, FRESH_MS, MORE, JOBS };
