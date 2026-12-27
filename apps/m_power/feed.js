'use strict';
/**
 * feed.js - the car's readings: asked for only as the open page needs them, converted to US units (units.js turns them into metric ones), and never older than
 * they may be. A reading that is missing or old is null, and the pages show "--".
 *
 *   feed.mode('overview' | 'power' | 'data' | 'check' | 'off')     what is asked for from now on
 *   feed.now()      { speed mph, oil F, fuel gal, range mi, odo mi, hp, torque lb-ft, boost psi, gear, manual, car, demo,
 *                     and on the Data page rpm, coolant, intake, outside F, air psi, load %, volts, gLong, gLat, avg mpg,
 *                     time, tires: front left, front right, rear left, rear right { p psi, t F } }
 *   feed.signals()  every signal as the check page lists it
 */
const { Gear, RAW, SOURCES } = require('./gear');
const { Boost } = require('./boost');
const { identify, named, nameOf, Dials } = require('./cars');
const { units, KIND } = require('./units');
const { DemoDrive } = require('./demo');
const { ReadOnlyDiag } = require('./kit/readonly-diag');
const { watchCondition } = require('./kit/condition');

const I = {
    V2: 'de.bmw.infotainment.vehicle.Vehicle2', CDS: 'de.bmw.infotainment.vehicle.CDS', FES: 'de.bmw.infotainment.drivingexcitement.FES',
    KOMBI: 'de.bmw.infotainment.KombiIF', INFO: 'de.bmw.infrastructure.VehicleInformation', PT: 'de.bmw.powertrain.Powertrain',
    CDS2: 'de.bmw.infotainment.vehicle.CDS2', ENV: 'de.bmw.infrastructure.EnvironmentalInformation', TPMS: 'de.bmw.infotainment.vehicle.TPMS', VEH: 'de.bmw.infotainment.vehicle.Vehicle',
    DDS: 'de.bmw.infotainment.displaydataserver.DisplayDataServer', DDS2: 'de.bmw.infotainment.displaydata.DisplayDataServer2',
};
const FAST = 100, SLOW = 1000, RARE = 10000;
const KM = 0.621371, GAL = 0.264172, LBFT = 0.737562;
const num = (x) => (typeof x === 'number' && isFinite(x) ? x : null);

const F = (c) => c * 1.8 + 32, PSI_BAR = 14.50377;
/**
 * The units the car itself is set to: it sends tire pressures, tire temperatures and the sport display's boost in them.
 * Until it has said: a tire pressure tells by itself, as bar, psi and kPa lie far apart.
 */
const carUnits = { press: null, temp: null };
const PRESS = { 1: 'BAR', 2: 'KPA', 3: 'PSI', BAR: 'BAR', KPA: 'KPA', PSI: 'PSI' }, TEMP = { 1: 'C', 2: 'F', C: 'C', F: 'F' };
const tireP = (r) => {
    if (r >= 65532 || r <= 0) return null;
    const v = r * 0.1, u = carUnits.press || (v <= 6 ? 'BAR' : v < 60 ? 'PSI' : 'KPA'), psi = u === 'PSI' ? v : u === 'KPA' ? v * PSI_BAR / 100 : v * PSI_BAR;
    return psi >= 5 && psi <= 90 ? psi : null;
};
const tireT = (r) => { if (r >= 65532 || r < 0 || !carUnits.temp) return null; const v = r - 40, f = carUnits.temp === 'F' ? v : F(v); return f >= -40 && f <= 300 ? f : null; };
const G0 = 9.80665, accel = (r) => (r >= 65535 || r < 0 ? null : (r * 0.002 - 65) / G0);
// the car's trip average comes in the unit it is set to -> mpg
const MPG = { VERBRAUCH_IN_L_S_100KM: (x) => 235.2146 / x, VERBRAUCH_IN_MPG_UK: (x) => x * 0.832674, VERBRAUCH_IN_MPG_US: (x) => x, VERBRAUCH_IN_KM_S_L: (x) => x * 2.352146 };
[0, 'VERBRAUCH_IN_L_S_100KM', 'VERBRAUCH_IN_MPG_UK', 'VERBRAUCH_IN_MPG_US', 'VERBRAUCH_IN_KM_S_L'].forEach((k, i) => { if (i) MPG[i] = MPG[k]; });
const average = (r, v) => { const f = MPG[v.statusUnitOfMeasurementConsumptionBC]; return !f || r >= 65535 || r <= 0 ? null : f(r * 0.1); };

/** key: interface, field, member read from it, conversion of its raw number, how often it is asked for, how old it may get */
const NUMBERS = {
    speed: { i: I.V2, f: 'statusCarSpeed2', m: 'speedVehicleCentreOfGravity', k: (r) => (r >= 65535 || r < 0 ? null : r / 64 * KM), ms: FAST, old: 1500, name: 'Speed', u: 'mph', d: 1 },
    rpm: { i: I.CDS, f: 'statusEngineSpeed2', m: 'actualValueRPMEngineCrankshaft', k: (r) => (r >= 65535 || r < 0 ? null : r * 0.25), ms: FAST, old: 1500, name: 'Engine speed', u: 'rpm', d: 0 },
    torque: { i: I.FES, f: 'statusActualValueTorque2', m: 'actualValueTorqueCrankshaft', k: (r) => (r >= 4095 || r < 0 ? null : Math.max(0, r * 0.5 - 1023.5) * LBFT), ms: FAST, old: 1500, name: 'Torque', u: 'lb-ft', d: 0 },
    oil: { i: I.CDS, f: 'statusEngineTemperature', m: 'temperatureEngineOilDrive', k: (r) => (r >= 255 || r < 0 ? null : (r - 48) * 1.8 + 32), ms: SLOW, old: 6000, name: 'Engine oil', u: '\u00b0F', d: 0 },
    fuel: { i: I.KOMBI, f: 'statusRangeTankStatus', m: 'fluidLevelFuelTank', k: (r) => (r >= 255 || r < 0 ? null : r * GAL), ms: RARE, old: 35000, name: 'Fuel', u: 'gal', d: 1 },
    range: { i: I.KOMBI, f: 'statusRangeTankStatus', m: 'range', k: (r) => (r >= 4095 || r < 0 ? null : r * KM), ms: RARE, old: 35000, name: 'Range', u: 'mi', d: 0 },
    odo: { i: I.KOMBI, f: 'statusRangeTankStatus', m: 'mileageKilometre', k: (r) => (r >= 16777215 || r < 0 ? null : r * KM), ms: RARE, old: 35000, name: 'Odometer', u: 'mi', d: 0 },
    // the sport display's boost: its scale is not confirmed; a step of 0.1 psi is what a car set to psi sent
    sport: { i: I.FES, f: 'statusSwitchDriveDynamicSport2', m: 'displayBoostPressure', late: true, k: (r) => (r >= 255 || r < 0 ? null : carUnits.press === 'BAR' ? r * 0.01 * PSI_BAR : carUnits.press === 'KPA' ? r * PSI_BAR / 100 : r * 0.1), ms: FAST, old: 1500, name: 'Sport display boost', u: 'psi', d: 1 },
    // the Data page
    coolant: { i: I.CDS, f: 'statusEngineTemperature', m: 'temperatureEngineDrive', k: (r) => (r >= 255 || r < 0 ? null : F(r - 48)), ms: SLOW, old: 6000, name: 'Coolant', u: '\u00b0F', d: 0 },
    outside: { i: I.ENV, f: 'ExteriorTemperature', m: 'temperatureExterior', k: (r) => (r >= 255 || r < 0 ? null : F(r * 0.5 - 40)), ms: RARE, old: 35000, name: 'Outside temperature', u: '\u00b0F', d: 0 },
    gLong: { i: I.CDS2, f: 'statusLongitudinalAccelerationMassCenter', m: 'longitudinalAccelerationCentreOfGravity', k: accel, ms: FAST, old: 1500, name: 'G forward', u: 'g', d: 2 },
    gLat: { i: I.CDS2, f: 'statusLateralAccelerationMassCenter', m: 'lateralAccelerationCentreOfGravity', k: accel, ms: FAST, old: 1500, name: 'G sideways', u: 'g', d: 2 },
    avg: { i: I.KOMBI, f: 'statusBordcomputerAverage', m: 'consumptionAverage1BC1', k: average, ms: RARE, old: 35000, name: 'Average fuel use', u: 'mpg', d: 1 },
    time: { i: I.KOMBI, f: 'statusBordcomputerTravelData', m: 'rideDurationMinutes', k: (r, v) => (num(v.rideDurationHours) === null || v.rideDurationHours >= 65535 || r >= 60 || r < 0 ? null : v.rideDurationHours * 60 + r), ms: RARE, old: 35000, name: 'Driving time', u: 'min', d: 0 },
};
const TIRES = [['FL', 'front left'], ['FR', 'front right'], ['RL', 'rear left'], ['RR', 'rear right']];
TIRES.forEach(([c, where]) => { NUMBERS['p' + c] = { i: I.TPMS, f: 'statusTyrePressure', m: 'actualValuePressureTyre' + c + 'H', late: true, k: tireP, ms: RARE, old: 35000, name: 'Tire, ' + where, u: 'psi tire', d: 0 }; });
TIRES.forEach(([c, where]) => { NUMBERS['t' + c] = { i: I.TPMS, f: 'statusTyreTemperature', m: 'actualValueTemperatureTyre' + c + 'H', late: true, k: tireT, ms: RARE, old: 35000, name: 'Tire temp., ' + where, u: '\u00b0F', d: 0 }; });
const TIRE_KEYS = [].concat(TIRES.map((t) => 'p' + t[0]), TIRES.map((t) => 't' + t[0]));
const OWN_UNITS = { i: I.VEH, f: 'statusNewCurrentUnitsStatusExt' };
const PAGE = {
    overview: ['speed', 'oil', 'fuel', 'range', 'odo'], power: ['rpm', 'torque'],
    data: ['speed', 'rpm', 'torque', 'oil', 'coolant', 'outside', 'gLong', 'gLat', 'fuel', 'range', 'odo', 'avg', 'time'].concat(TIRE_KEYS),
};
const GEARS = {
    box: { i: I.INFO, f: 'statusGearboxDrive' }, select: { i: I.INFO, f: 'DataPowerTrain2' }, data: { i: I.DDS, f: 'functionalLibraryData' },
    cluster: { i: I.PT, f: 'dataDisplayGearboxSecure' }, data2: { i: I.DDS2, f: 'functionalLibraryData' },
};
const NO_PEAKS = () => ({ hp: null, torque: null, boost: null }), NO_G = () => ({ up: 0, down: 0, left: 0, right: 0, all: 0 });
const GEAR_OLD = 1500, PAIR_MS = 250;

class Feed {
    /** ctx: the kit's (settings, signals, log, onPanic); getVin: () => Promise of the VIN, inside the car only */
    constructor(ctx, getVin) {
        this.ctx = ctx; this.log = ctx.log; this.settings = ctx.settings;
        this.val = {}; this.raw = {}; this.subs = {}; this.state = 'off';
        this.gear = new Gear();
        this.found = null; this.getVin = getVin; this.vinTries = 0; this.vinState = 'not asked yet';
        this.peak = NO_PEAKS();
        this.demo = new DemoDrive();
        this.demoPeak = NO_PEAKS();
        this.g = NO_G(); this.demoG = NO_G();        // the highest g each way: up = pulling away, down = braking
        this.stopped = false;
        // what the g sensors say standing still: taken off, as it is not zero on every car
        this.zero = { gLong: null, gLat: null }; this.still = 0;
        this._watch();
        this.link = new ReadOnlyDiag(ctx.signals, ctx.log, { gapMs: 1, busyMs: 60, silentAfter: 1e9 });
        this.linked = null;
        this.boost = new Boost(this.link, ctx.log, (psi) => { if (this.settings.get('boostsource') !== 'sport') this._peak('boost', psi); });
        if (ctx.onPanic) ctx.onPanic((on) => { this.stopped = !!on; this._apply(); });
        this._drives();
        this._who();
        this._car();
        ctx.settings.onChange((k) => { if (k === 'model' || k === 'gearbox') this._car(); if (k === 'boostsource') { this.peak.boost = null; this._apply(); } if (k === 'demo') { this.demo.restart(); this._apply(); } });
    }

    /* ---------------- which car ---------------- */
    _who() {
        if (!this.getVin || this.found || this.vinTries >= 12) return;
        this.vinTries++;
        let done = false;
        const again = (why) => { if (done) return; done = true; this.vinState = why; const t = setTimeout(() => this._who(), Math.min(60000, 5000 * this.vinTries)); if (t.unref) t.unref(); };
        const guard = setTimeout(() => again('no answer'), 8000);
        if (guard.unref) guard.unref();
        Promise.resolve().then(() => this.getVin()).then((vin) => {
            clearTimeout(guard);
            if (done) return;
            const s = typeof vin === 'string' ? vin : vin && typeof vin.vin === 'string' ? vin.vin : '';
            if (!s) { again('no answer'); return; }
            done = true;
            this.found = identify(s);
            this.vinState = this.found ? 'model found' : 'not in the table';
            this.log.info('car: ' + (this.found ? nameOf(this.found) : 'model not in the table'));      // (never the VIN itself)
            this._car();
        }).catch(() => { clearTimeout(guard); again('not available'); });
    }
    _car() {
        const pick = this.settings.get('model'), box = this.settings.get('gearbox');
        const forced = box === 'M' || box === 'A' ? box : '';
        this.car = pick && pick !== 'auto' ? named(pick, forced) : this.found;
        this.carFrom = pick && pick !== 'auto' ? 'picked in Settings' : this.found ? 'detected' : this.vinState;
        this.forced = forced;
        this.dialKey = null;
    }
    /** 'M', 'A' or '' */
    gearbox() { return this.forced || (this.car && this.car.gearbox) || this.gear.seen(); }
    gearboxFrom() { return this.forced ? 'picked in Settings' : this.car && this.car.gearbox ? 'from the model' : this.gear.seen() ? 'from the gear signals' : 'not known yet'; }
    dials() {
        const b = this.gearbox(), key = (this.car ? this.car.chassis + this.car.title + this.car.hp : '') + b;
        if (this.dialKey !== key) { this.dialKey = key; this.dial = new Dials(this.car, b); }
        return this.dial;
    }

    /* ---------------- the signals ---------------- */
    _watch() {
        const by = {}, add = (i, f) => { (by[i] = by[i] || {})[f] = null; };
        Object.keys(NUMBERS).forEach((k) => add(NUMBERS[k].i, NUMBERS[k].f));
        SOURCES.forEach((k) => add(GEARS[k].i, GEARS[k].f));
        add(OWN_UNITS.i, OWN_UNITS.f);
        Object.keys(by).forEach((i) => {
            Object.keys(by[i]).forEach((f) => { by[i][f] = (v) => this._came(i, f, v); });
            Promise.resolve().then(() => this.ctx.signals.watch(i, '1', by[i], this.log)).then((s) => { this.subs[i] = s; this._apply(); }, (e) => this.log.warn('signals ' + i + ': ' + e));
        });
    }
    _count(key, now) {
        const r = this.raw[key] || (this.raw[key] = { t: 0, v: null, at: [], n: 0 });
        r.t = now; r.n++;
        r.at.push(now); if (r.at.length > 120) r.at.shift();
        return r;
    }
    _came(i, f, v) {
        const now = Date.now();
        if (i === OWN_UNITS.i && v) { carUnits.press = PRESS[v.unitOfMeasurementAirPressure] || null; carUnits.temp = TEMP[v.unitOfMeasurementTemperature] || null; return; }
        Object.keys(NUMBERS).forEach((k) => {
            const s = NUMBERS[k];
            if (s.i !== i || s.f !== f) return;
            const x = v ? num(typeof v[s.m] === 'string' ? Number(v[s.m]) : v[s.m]) : null;
            this._count(k, now).v = v ? v[s.m] : null;
            this.val[k] = { v: x === null ? null : s.k(x, v), t: now, x };
            if (k === 'speed') this.still = this.val.speed.v !== null && this.val.speed.v < 0.3 ? this.still || now : 0;
            if (k === 'gLong' || k === 'gLat') { this._level(k, now); this._gPeak(this.g, this._g('gLong', now), this._g('gLat', now)); }
            if (k === 'torque' || k === 'rpm') this._power(now);
            if (k === 'torque') this._peak('torque', this.val.torque.v);
            if (k === 'sport' && this.settings.get('boostsource') === 'sport') this._peak('boost', this.val.sport.v);
        });
        SOURCES.forEach((k) => {
            if (GEARS[k].i !== i || GEARS[k].f !== f) return;
            const c = this._count(k, now);
            c.v = v ? RAW[k](v) : null; c.whole = v;
            if (v) this.gear.note(k, v);
        });
    }
    /** Standing for two seconds: what a g sensor says then is its zero (averaged). */
    _level(k, now) {
        const v = this.val[k].v, z = this.zero[k];
        if (v === null || !this.still || now - this.still < 2000 || now - this.val.speed.t > 1500 || Math.abs(v) > 1) return;
        if (!z) this.zero[k] = { v, n: 1 }; else { z.n = Math.min(50, z.n + 1); z.v += (v - z.v) / z.n; }
    }
    _gPeak(p, long, lat) {
        if (long === null || lat === null || Math.abs(long) > 3 || Math.abs(lat) > 3) return;
        p.up = Math.max(p.up, long); p.down = Math.max(p.down, -long); p.left = Math.max(p.left, lat); p.right = Math.max(p.right, -lat); p.all = Math.max(p.all, Math.sqrt(long * long + lat * lat));
    }
    /** Horsepower, from a torque and an engine speed read within 250 ms of each other. */
    _power(now) {
        const t = this.val.torque, r = this.val.rpm;
        if (!t || !r || t.v === null || r.v === null || Math.abs(t.t - r.t) > PAIR_MS) return;
        this.val.hp = { v: t.v * r.v / 5252, t: Math.min(t.t, r.t) };
        this._peak('hp', this.val.hp.v);
        void now;
    }
    _peak(k, v) { if (v !== null && v > 0 && (this.peak[k] === null || v > this.peak[k])) this.peak[k] = v; }

    /** A reading while it is current. One the car only sends when it changes stays as long as its sender is there. */
    _get(k, now) {
        const x = this.val[k], s = NUMBERS[k];
        if (!x || x.x === null || (x.v === null && !s.late)) return null;
        if (!(now - x.t <= s.old || this._sentOnly(s))) return null;
        return s.late ? s.k(x.x) : x.v;
    }
    /** g, from the sensor's zero; before the car has stood still once there is none. */
    _g(k, now) { const v = this._get(k, now), z = this.zero[k]; return v === null || !z ? null : v - z.v; }
    _sentOnly(s) { const w = this.subs[s.i]; return !!(w && w.available && w.can && !w.can(s.f)); }
    _gearValue(k, now) {
        const x = this.raw[k], s = GEARS[k];
        if (!x || !x.whole) return null;
        return now - x.t <= GEAR_OLD || this._sentOnly(s) ? x.whole : null;
    }

    /* ---------------- what is asked for ---------------- */
    mode(m) { if (m !== this.state) { this.state = m; this._apply(); } }
    _apply() {
        const demo = !!this.settings.get('demo'), m = this.stopped ? 'off' : this.state, check = m === 'check';
        const want = !this.stopped && (m === 'check' || (!demo && PAGE[m]));
        const keys = !want ? [] : check ? Object.keys(NUMBERS) : PAGE[m].slice();
        const sport = this.settings.get('boostsource') === 'sport';
        if (want && (m === 'power' || m === 'data') && sport) keys.push('sport');
        const box = this.gearbox();
        const gears = !want ? [] : check ? SOURCES : box === 'A' ? ['box', 'select'] : box === 'M' ? ['select', 'data', 'cluster'] : ['box', 'select', 'data', 'cluster'];
        const by = {};
        Object.keys(this.subs).forEach((i) => { by[i] = {}; });
        const add = (s, ms) => { if (by[s.i]) by[s.i][s.f] = Math.min(ms, by[s.i][s.f] || ms); };
        keys.forEach((k) => add(NUMBERS[k], NUMBERS[k].ms));
        gears.forEach((k) => add(GEARS[k], FAST));
        // (its units: only with what comes in them)
        if (want && (check || m === 'data' || sport)) add(OWN_UNITS, RARE);
        Object.keys(by).forEach((i) => { const s = this.subs[i]; if (s && s.poll) s.poll(by[i]); });
        this.asked = box;
        this.boost.more(want && (check || m === 'data'), want && (check || !sport));
        if (want && (check || m === 'data' || (m === 'power' && !sport))) {
            if (!this.linked) this.linked = this.link.init().catch((e) => this.log.warn('engine computer: ' + e));
            this.linked.then(() => { if (this._boostWanted()) this.boost.start(); });
        } else this.boost.stop();
    }
    _boostWanted() {
        const m = this.state;
        return !this.stopped && (m === 'check' || (!this.settings.get('demo') && (m === 'data' || (m === 'power' && this.settings.get('boostsource') !== 'sport'))));
    }

    /* ---------------- a new drive ---------------- */
    _drives() {
        let ended = false;
        watchCondition(this.ctx.signals, this.log, (n) => {
            if (n <= 5) ended = true;
            else if (n >= 8 && n <= 10 && ended) { ended = false; this.peak = NO_PEAKS(); this.g = NO_G(); }
        });
    }
    peaks() { return this.settings.get('demo') ? this.demoPeak : this.peak; }
    resetPeak(k) { if (k !== 'g') { this.peaks()[k] = null; return; } if (this.settings.get('demo')) this.demoG = NO_G(); else this.g = NO_G(); }

    /* ---------------- what the pages show ---------------- */
    now() {
        const t = Date.now(), demo = !!this.settings.get('demo'), box = this.gearbox();
        if (this.asked !== undefined && this.asked !== box) this._apply();
        const base = { demo, name: nameOf(this.car), box, dials: this.dials() };
        if (demo) {
            const d = this.demo.at(t, base.dials, box);
            ['hp', 'torque', 'boost'].forEach((k) => { if (d[k] !== null && d[k] > 0 && !(this.demoPeak[k] >= d[k])) this.demoPeak[k] = d[k]; });
            this._gPeak(this.demoG, d.gLong, d.gLat);
            return Object.assign(base, d, { gMost: this.demoG });
        }
        const hp = this.val.hp && t - this.val.hp.t <= NUMBERS.rpm.old ? this.val.hp.v : null;
        const g = this.gear.now((k) => this._gearValue(k, t), box);
        return Object.assign(base, {
            speed: this._get('speed', t), oil: this._get('oil', t), fuel: this._get('fuel', t), range: this._get('range', t), odo: this._get('odo', t),
            torque: this._get('torque', t), hp, boost: this.settings.get('boostsource') === 'sport' ? this._get('sport', t) : this.boost.value(t),
            gear: g.text, gearFrom: g.from,
        }, this.state === 'data' ? this._rest(t) : null);
    }

    /** What only the Data page shows. */
    _rest(t) {
        const o = { gMost: this.g, gLong: this._g('gLong', t), gLat: this._g('gLat', t), air: this.boost.outside(t), intake: this.boost.extra('intake', t), load: this.boost.extra('load', t), volts: this.boost.extra('volts', t) };
        ['rpm', 'coolant', 'outside', 'avg', 'time'].forEach((k) => { o[k] = this._get(k, t); });
        o.tires = TIRES.map((c) => ({ p: this._get('p' + c[0], t), t: this._get('t' + c[0], t) }));
        return o;
    }

    /** For the check page: [{ key, name, answers, raw, value, age ms or null, rate }] */
    signals() {
        const t = Date.now(), U = units(this.settings.get('units') === 'metric');
        const rate = (r) => { const a = r.at.filter((x) => t - x < 3000); return a.length / 3; };
        const has = (i) => { const s = this.subs[i]; return !s ? 'waiting' : s.error ? 'not there' : s.available ? 'yes' : 'no'; };
        return Object.keys(NUMBERS).map((k) => {
            const s = NUMBERS[k], r = this.raw[k], v = this._get(k, t);
            return { key: k, name: s.name, answers: r && r.n ? 'yes' : has(s.i) === 'yes' ? 'no value yet' : has(s.i), raw: r && r.v !== null && r.v !== undefined ? String(r.v) : '--', value: v === null ? '--' : (KIND[k] || k === 'sport' || /^[pt][FR][LR]$/.test(k) ? U.text(s.u, v, U.metric ? undefined : s.d) : v.toFixed(s.d)) + ' ' + U.name(s.u), age: r && r.n ? t - r.t : null, rate: r ? rate(r) : 0 };
        });
    }
    gears() {
        const t = Date.now(), { READ, NAMES } = require('./gear');
        const used = this.gear.now((k) => this._gearValue(k, t), this.gearbox());
        return {
            used,
            list: SOURCES.map((k) => {
                const r = this.raw[k], live = this._gearValue(k, t), s = this.subs[GEARS[k].i];
                return { key: k, name: NAMES[k], raw: live && r ? r.v : '--', means: live ? READ[k](live).text || '?' : '--', age: r && r.n ? t - r.t : null, used: used.from === k,
                    rate: r ? r.at.filter((x) => t - x < 3000).length / 3 : 0, answers: r && r.n ? 'yes' : !s ? 'waiting' : s.error ? 'not there' : s.available ? 'no value yet' : 'no' };
            }),
        };
    }
}

module.exports = { Feed, NUMBERS, GEARS };
