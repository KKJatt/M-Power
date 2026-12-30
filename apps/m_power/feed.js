'use strict';
/**
 * feed.js - the car's readings: asked for only as the open page needs them, converted to US units (units.js turns them into metric ones), and never older than
 * they may be. A reading that is missing or old is null, and the pages show "--".
 *
 *   feed.mode('overview' | 'power' | 'data' | 'fuelair' | 'trips' | 'timer' | 'details' | 'warmup' | 'health' | 'check' | 'off')     what is asked for from now on
 *   feed.now()      { speed mph (as the cluster shows it), oil F, fuel gal, range mi, odo mi, hp, torque lb-ft, boost psi, avg mpg (all time, as on Trips), instant mpg,
 *                     gear, slip (the driven wheels spin: how much faster than the front ones, else 0; null: not known), manual, car, demo,
 *                     and on the Data page rpm, coolant, intake, outside F, air psi, load %, volts, gLong, gLat,
 *                     time, tires: front left, front right, rear left, rear right { p psi, t F },
 *                     on Fuel & Air and Details vals { key: reading } (engine.js), on Fuel & Air also trend, on Trips trips (trips.js view) }
 *
 * Fuel & Air's lines go on whatever is shown, and after M Power is left, while the engine runs.
 *
 * Trips are recorded while the car drives, whatever is on screen (Settings: Record trips): its speed, engine speed and fuel signal
 * once a second. Nothing is asked any more once the car is switched off, so it can sleep.
 *
 *   feed.signals()  every signal as the check page lists it
 */
const { Gear, RAW, SOURCES } = require('./gear');
const { selectionOf } = require('./kit/car');
const { Boost } = require('./boost');
const { identify, named, nameOf, Dials } = require('./cars');
const { units, KIND } = require('./units');
const { DemoDrive } = require('./demo');
const { EVERYTHING, TILES, VALUES, RAW_LIST, wanted } = require('./engine');
const { Store } = require('./trips');
const { perGallon } = require('./numpad');
const { ReadOnlyDiag } = require('./kit/readonly-diag');
const { watchCondition } = require('./kit/condition');
const { steady } = require('./kit/steady');
const { ColdStarts, Eta, Gearbox, demoColdStarts } = require('./warmup');
const { TimerSession } = require('./timer_math');
const { HealthSession } = require('./health_data');

const I = {
    V2: 'de.bmw.infotainment.vehicle.Vehicle2', CDS: 'de.bmw.infotainment.vehicle.CDS', FES: 'de.bmw.infotainment.drivingexcitement.FES',
    KOMBI: 'de.bmw.infotainment.KombiIF', INFO: 'de.bmw.infrastructure.VehicleInformation', PT: 'de.bmw.powertrain.Powertrain',
    CDS2: 'de.bmw.infotainment.vehicle.CDS2', ENV: 'de.bmw.infrastructure.EnvironmentalInformation', TPMS: 'de.bmw.infotainment.vehicle.TPMS', VEH: 'de.bmw.infotainment.vehicle.Vehicle',
    STAB: 'de.bmw.chassis.VehicleStabilizationManagement', RESET: 'de.bmw.infotainment.resetlogic.ResetLogic',
    DDS: 'de.bmw.infotainment.displaydataserver.DisplayDataServer', DDS2: 'de.bmw.infotainment.displaydata.DisplayDataServer2',
};
const TIMER_SPEED = 20, QUICK = 50, FAST = 100, SLOW = 1000, RARE = 10000;
const KM = 0.621371, GAL = 0.264172, LBFT = 0.737562;
const num = (x) => (typeof x === 'number' && isFinite(x) ? x : null);

const F = (c) => c * 1.8 + 32, PSI_BAR = 14.50377;
/**
 * The units the car itself is set to: it sends tire pressures and tire temperatures in them. Until it has said which,
 * there are none: what a number stands for is never worked out from its size.
 */
const carUnits = { press: null, temp: null };
const PRESS = { 1: 'BAR', 2: 'KPA', 3: 'PSI', BAR: 'BAR', KPA: 'KPA', PSI: 'PSI' }, TEMP = { 1: 'C', 2: 'F', C: 'C', F: 'F' };
const tireP = (r) => {
    if (r >= 65532 || r <= 0 || !carUnits.press) return null;
    const v = r * 0.1, u = carUnits.press, psi = u === 'PSI' ? v : u === 'KPA' ? v * PSI_BAR / 100 : v * PSI_BAR;
    return psi >= 5 && psi <= 90 ? psi : null;
};
const tireT = (r) => { if (r >= 65532 || r < 0 || !carUnits.temp) return null; const v = r - 40, f = carUnits.temp === 'F' ? v : F(v); return f >= -40 && f <= 300 ? f : null; };
const G0 = 9.80665, accel = (r) => { const g = r >= 65535 || r < 0 ? null : (r * 0.002 - 65) / G0; return g === null || Math.abs(g) > 3 ? null : g; };      // (no car does 3 g)
// the car's trip average comes in the unit it is set to -> mpg
const MPG = { VERBRAUCH_IN_L_S_100KM: (x) => 235.2146 / x, VERBRAUCH_IN_MPG_UK: (x) => x * 0.832674, VERBRAUCH_IN_MPG_US: (x) => x, VERBRAUCH_IN_KM_S_L: (x) => x * 2.352146 };
[0, 'VERBRAUCH_IN_L_S_100KM', 'VERBRAUCH_IN_MPG_UK', 'VERBRAUCH_IN_MPG_US', 'VERBRAUCH_IN_KM_S_L'].forEach((k, i) => { if (i) MPG[i] = MPG[k]; });
const average = (r, v) => { const f = MPG[v.statusUnitOfMeasurementConsumptionBC]; return !f || r >= 65535 || r <= 0 ? null : f(r * 0.1); };

/**
 * The speed in the display data of the cluster and the head-up display, km/h -> mph. A cluster shows a little more than the real
 * speed, so this is the one that agrees with it.
 */
const clusterSpeed = (r, v) => { const s = v.speed, k = num(s && typeof s === 'object' ? s.kmH : null); return k === null || k < 0 || k > 450 ? null : k * KM; };

/** The oil level as the car's own signal has it, in quarters from minimum to full, so a percentage is an estimate (idrive7-apps, MIT, reads it so): by name or by number, 15 is none. */
const DIPSTICK = { MOTOROELSTAND_UNTER_MINIMUM: 0, MOTOROELSTAND_AM_MINIMUM: 1, MOTOROELSTAND_1_4: 2, MOTOROELSTAND_2_4: 3, MOTOROELSTAND_3_4: 4, MOTOROELSTAND_4_4: 5, MOTOROELSTAND_5_4: 6, MOTOROELSTAND_UEBERFUELLT: 7, MOTOROELSTAND_OK: 13, SERVICEFUNKTION_AKTIV: 14 };
const OIL_LEVEL = { 0: 'Low', 1: 'Minimum', 2: '25% est.', 3: '50% est.', 4: '75% est.', 5: '100% est.', 6: 'Over', 7: 'Over', 13: 'OK', 14: 'Wait' };
const dipstick = (r, v) => { const x = v.fluidLevelEngineOilRelative, n = typeof x === 'string' && x in DIPSTICK ? DIPSTICK[x] : x === null || x === '' ? NaN : Number(x); return OIL_LEVEL[n] ? n : null; };

/** key: interface, field, member read from it, conversion of its raw number, how often it is asked for, how old it may get */
const NUMBERS = {
    speed: { i: I.V2, f: 'statusCarSpeed2', m: 'speedVehicleCentreOfGravity', k: (r) => (r >= 65535 || r < 0 ? null : r / 64 * KM), ms: FAST, old: 1500, name: 'Speed', u: 'mph', d: 1 },
    shown: { i: I.DDS, f: 'functionalLibraryData', m: 'speed', whole: true, k: clusterSpeed, ms: FAST, old: 1500, name: 'Speed, as the cluster shows it', u: 'mph', d: 1 },
    rpm: { i: I.CDS, f: 'statusEngineSpeed2', m: 'actualValueRPMEngineCrankshaft', k: (r) => (r >= 65535 || r < 0 ? null : r * 0.25), ms: FAST, old: 1500, name: 'Engine speed', u: 'rpm', d: 0 },
    torque: { i: I.FES, f: 'statusActualValueTorque2', m: 'actualValueTorqueCrankshaft', k: (r) => (r >= 4095 || r < 0 ? null : Math.max(0, r * 0.5 - 1023.5) * LBFT), ms: FAST, old: 1500, name: 'Torque', u: 'lb-ft', d: 0 },
    oil: { i: I.CDS, f: 'statusEngineTemperature', m: 'temperatureEngineOilDrive', k: (r) => (r >= 255 || r < 0 ? null : (r - 48) * 1.8 + 32), ms: SLOW, old: 6000, name: 'Engine oil', u: '\u00b0F', d: 0 },
    fuel: { i: I.KOMBI, f: 'statusRangeTankStatus', m: 'fluidLevelFuelTank', k: (r) => (r >= 255 || r < 0 ? null : r * GAL), ms: RARE, old: 35000, name: 'Fuel', u: 'gal', d: 1 },
    range: { i: I.KOMBI, f: 'statusRangeTankStatus', m: 'range', k: (r) => (r >= 4095 || r < 0 ? null : r * KM), ms: RARE, old: 35000, name: 'Range', u: 'mi', d: 0 },
    odo: { i: I.KOMBI, f: 'statusRangeTankStatus', m: 'mileageKilometre', k: (r) => (r >= 16777215 || r < 0 ? null : r * KM), ms: RARE, old: 35000, name: 'Odometer', u: 'mi', d: 0 },
    // the sport display's boost: no source confirms its scale, so it has no value, only its raw number on the check page
    sport: { i: I.FES, f: 'statusSwitchDriveDynamicSport2', m: 'displayBoostPressure', k: () => null, ms: FAST, old: 1500, name: 'Sport display boost', u: '', d: 0, raw: true },
    // what the car counts of the fuel it injects: its step is learned (trips.js Flow)
    inject: { i: I.CDS2, f: 'statusInjectionVolume', m: 'injectionVolumeFuelEngine', k: () => null, ms: SLOW, old: 3500, name: 'Fuel counter', u: '', d: 0, raw: true },
    // what the car itself says of the 12 V battery (Details, where the engine computer does not give it)
    battery: { i: I.CDS, f: 'statusBattery2', m: 'conditionBatteryChargingCondition', k: (r) => (r > 100 || r <= 0 ? null : r), ms: RARE, old: 35000, name: 'Battery charge', u: '%', d: 0 },
    // the oil level, in quarters (Details, where the engine computer has no amount)
    dipstick: { i: I.V2, f: 'statusOilDipstick2', m: 'fluidLevelEngineOilRelative', whole: true, k: dipstick, words: OIL_LEVEL, ms: RARE, old: 35000, name: 'Oil level', u: '', d: 0 },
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
// raw on the Check page only, but for the wheels: how much faster a driven wheel turns than the front one beside it needs no scale
const WHEELS = ['actualValueRPMWheelFLH', 'actualValueRPMwheelFRH', 'actualValueRPMWheelRLH', 'actualValueRPMWheelRRH'];
const RAWS = {
    wheels: { i: I.PT, f: 'ActualValueRPMWheel', name: 'Wheel speeds', text: (v) => WHEELS.map((m) => String(v[m])).join(' ') },
    stab: { i: I.STAB, f: 'StabilizationManagement', name: 'ABS / traction / DSC', text: (v) => ['qualifierFunctionABS', 'qualifierFunctionASC', 'qualifierFunctionFDR'].map((m) => String(v[m])).join(' / ') },
    using: { i: I.RESET, f: 'currentConsumption', name: 'Fuel use now, car\'s own', text: (v) => (v && typeof v === 'object' ? JSON.stringify(v).replace(/["{}]/g, '') : String(v)).slice(0, 60) },
};
const RAW_KEYS = Object.keys(RAWS);
// spinning: from this much on and so many mph, until under that; seen so often in a row and for so long; at least this long on screen; only under power (lb-ft) and
// rolling (mph). A tire that pulls hard and still grips slips up to a tenth, and shows nothing in the cluster either
const SLIP = { on: 0.15, off: 0.06, mph: 4, hold: 700, hits: 3, ms: 120, torque: 60, speed: 2, old: 500, with: 0.03, rest: 5000, flash: 300 };
// what traction control and DSC say while they do nothing, as photographed on a G80 M3. CHANGES: how many of their changes the Check page keeps
const CALM = '32 / 32', CHANGES = 12;
const OWN_UNITS = { i: I.VEH, f: 'statusNewCurrentUnitsStatusExt' };
const PAGE = {
    overview: ['speed', 'shown', 'rpm', 'oil', 'range', 'odo', 'avg'], power: ['rpm', 'torque', 'speed'],
    data: ['speed', 'shown', 'rpm', 'torque', 'oil', 'coolant', 'outside', 'gLong', 'gLat', 'fuel', 'range', 'odo', 'avg', 'time'].concat(TIRE_KEYS),
    fuelair: ['rpm'], trips: ['speed', 'rpm', 'odo', 'avg'], timer: ['speed', 'rpm', 'gLong', 'outside'], details: ['rpm', 'torque', 'oil', 'coolant', 'outside', 'fuel', 'battery', 'dipstick'], warmup: ['rpm', 'oil', 'coolant'], health: ['odo'],
};
const GEARED = ['overview', 'power', 'data', 'timer'];       // the pages that show or log the gear
const TRIP = ['speed', 'rpm', 'inject'];            // what a trip is recorded from
// asked for more or less often than usual on a page
const PACE = { check: { speed: TIMER_SPEED }, overview: { speed: QUICK, shown: QUICK, rpm: SLOW }, power: { speed: FAST }, fuelair: { rpm: SLOW }, trips: { speed: SLOW, rpm: SLOW }, timer: { speed: TIMER_SPEED, rpm: QUICK, gLong: QUICK }, details: { rpm: SLOW, torque: SLOW }, warmup: { rpm: SLOW, oil: SLOW, coolant: SLOW } };
const GEARS = {
    box: { i: I.INFO, f: 'statusGearboxDrive' }, select: { i: I.INFO, f: 'DataPowerTrain2' }, data: { i: I.DDS, f: 'functionalLibraryData' },
    cluster: { i: I.PT, f: 'dataDisplayGearboxSecure' }, data2: { i: I.DDS2, f: 'functionalLibraryData' },
};
const NO_PEAKS = () => ({ hp: null, torque: null, boost: null }), NO_G = () => ({ up: 0, down: 0, left: 0, right: 0, all: 0 });
// what Details shows that the car sends by itself (engine.js: feed): nothing has to be asked for it
const SENT = { rpm: 'rpm', torque: 'torque', oil: 'oil', coolant: 'coolant', outside: 'outside', tank: 'fuel', soc: 'battery' };
const SNAP_MS = 10 * 60000, SNAP_DIM = 60000;       // Details keeps a reading until the next one, so long at most; older than a minute it is dimmed
const ECO_MS = 3000, ECO_NEW = 1000;               // the mileage now: over the last three seconds, a new number each second
// a gear the car told stays until another is told: for GEAR_KEEP at most without a word of one, and no longer than GEAR_OFF after the engine was last seen running
const GEAR_KEEP = 30000, GEAR_OFF = 5000;
const GEAR_OLD = 1500, PAIR_MS = 250, NO_GEAR_MS = 1000, RUN_MS = 3000, RUN_RPM = 400;
const STILL_MS = 15 * 60000;                // the engine off this long: nothing more is asked for trips, whatever the car's state says
const TREND_MS = 500, TREND_N = 240;        // the lines on Fuel & Air: two minutes
const LINES = TILES.map((x) => x[0]);
// the pages those lines go on behind, while the engine runs: what they need is asked for a second apart. Not on Timer and Health, where nothing is asked of the engine computer
const BEHIND = ['overview', 'power', 'data', 'trips', 'details', 'warmup'], BEHIND_MS = 1000;

const EIGHT = ['F90', 'G90', 'G99', 'F91', 'F92', 'F93', 'F95', 'F96', 'G09'];

class Feed {
    /** ctx: the kit's (settings, signals, log, onPanic); getVin: () => Promise of the VIN, inside the car only */
    constructor(ctx, getVin) {
        this.ctx = ctx; this.log = ctx.log; this.settings = ctx.settings;
        this.val = {}; this.raw = {}; this.subs = {}; this.state = 'off';
        this.gear = new Gear();
        this.answered = {}; this.partial = {};       // readings a getter has answered with; how often one answered without them
        this.heard = {};                             // a gear source -> when its struct last came without the gear
        this.display = { asked: '--', sent: '--' };  // the display data as they came, for the Gear test
        this.snap = {}; this.eco = []; this.ecoV = null; this.ecoT = -1e9; this.even = 0;
        this.gearSeen = null;
        this.gearT = steady(); this.runT = -RUN_MS; this.slip = { v: null, t: 0, hits: 0, on: false, since: 0, last: 0 };
        this.dsc = { key: null, rest: null, before: null, t: 0, on: false, since: -1e9, last: '', changes: [] };
        this.found = null; this.getVin = getVin; this.vinTries = 0; this.vinState = 'not asked yet';
        this.peak = NO_PEAKS();
        this.demo = new DemoDrive();
        this.demoPeak = NO_PEAKS();
        this.g = NO_G(); this.demoG = NO_G();        // the highest g each way: up = pulling away, down = braking
        this.stopped = false;
        this.opened = false; this.hiddenAsked = '';     // a page has been shown; what is asked for Fuel & Air while none is
        this.hidden = false;         // M Power is not on the screen (away())
        this.trend = {}; this.demoTrend = {}; this.trendT = 0; this.trendN = 0;
        this.store = new Store(ctx.dataDir, ctx.log); this.rec = false; this.learnT = 0;
        this.cond = null; this.condN = undefined; this.condT = -1e9;
        carUnits.press = carUnits.temp = null;
        this._watch();
        this.link = new ReadOnlyDiag(ctx.signals, ctx.log, { gapMs: 1, busyMs: 60, silentAfter: 1e9 });
        this.linked = null;
        this.boost = new Boost(this.link, ctx.log, (psi) => this._peak('boost', psi));
        this.coldStarts = new ColdStarts({ dataDir: ctx.dataDir, log: ctx.log });
        this.gearboxOil = new Gearbox(this.link, ctx.log);
        this.eta = { oil: new Eta(), coolant: new Eta(), gearbox: new Eta(), pan: new Eta() };       // Warm Up: how fast each temperature rises
        this.diagPaused = false;
        this.onUiChange = () => {};
        this.timerSession = new TimerSession({
            dataDir: ctx.dataDir,
            log: ctx.log,
            rollout: () => !!this.settings.get('rollout'),
            demo: () => !!this.settings.get('demo'),
            outsideF: () => this._get('outside', steady()),
        });
        this.timerIdle = null;          // runs only while the Timer page is open
        this.healthSession = new HealthSession({
            signals: ctx.signals,
            dataDir: ctx.dataDir,
            log: ctx.log,
            demo: () => !!this.settings.get('demo'),
            odoMi: () => this._get('odo', steady()),
            carOff: () => this.stopped || (this.condN !== undefined && this.condN <= 3),
            pauseEngine: (on) => {
                this.diagPaused = !!on;
                if (on) {
                    this._engine(steady());
                    // (the answer still on its way first: never two requests at once)
                    return this.link.queue(() => Promise.resolve());
                }
                this._engine(steady());
                return Promise.resolve();
            },
            onChange: () => this.onUiChange(),
        });
        if (ctx.onPanic) ctx.onPanic((on) => { this.stopped = !!on; this._apply(); });
        this._drives();
        this._who();
        this._car();
        // (trips go on without a page: a timer of their own. A throw here would end the app)
        let threw = 0;
        this.timer = setInterval(() => { try { this._trips(); } catch (e) { if (threw++ % 600 === 0) this.log.error('trips', e); } }, 1000);
        if (this.timer.unref) this.timer.unref();
        this.ending = () => { this.store.save(steady(), true); if (!this.settings.get('demo')) this.coldStarts.save(); this.timerSession.flushSave(true); };
        process.on('exit', this.ending);
        ctx.settings.onChange((k) => { if (k === 'model' || k === 'gearbox') this._car(); if (k === 'demo') { this.demo.restart(); this.demoTrend = {}; this.timerSession.onDemoChanged(); this.healthSession.onDemoChanged(); this._apply(); } if (k === 'rollout') this.timerSession.setRollout(!!this.settings.get('rollout')); if (k === 'trips') this._trips(); });
    }

    /* ---------------- which car ---------------- */
    _who() {
        if (!this.getVin || this.found || this.vinTries >= 12) return;
        this.vinTries++;
        let done = false;
        const again = (why) => { if (done || this.found) return; done = true; this.vinState = why; const t = setTimeout(() => this._who(), Math.min(60000, 5000 * this.vinTries)); if (t.unref) t.unref(); };
        const guard = setTimeout(() => again('no answer'), 8000);
        if (guard.unref) guard.unref();
        Promise.resolve().then(() => this.getVin()).then((vin) => {
            clearTimeout(guard);
            if (this.found) return;             // (one that came late still counts)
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
    /** 'M', 'A' or ''. (A G80 M3 picked in Settings is a manual until the car itself says it is an automatic.) */
    gearbox() { return this._box()[0]; }
    gearboxFrom() { return this._box()[1]; }
    _box() {
        const own = (this.car && this.car.gearbox) || (this.found && this.found.gearbox), seen = this.gear.seen();
        return this.forced ? [this.forced, 'picked in Settings'] : own ? [own, 'from the model'] : seen ? [seen, 'from the gear signals'] : this.car && this.car.chassis === 'G80' ? ['M', 'until the car tells'] : ['', 'not known yet'];
    }
    dials() {
        const b = this.gearbox(), key = (this.car ? this.car.chassis + this.car.title + this.car.hp : '') + b, own = { hpmax: this.settings.get('hpmax'), tqmax: this.settings.get('tqmax') }, k2 = key + '|' + own.hpmax + '|' + own.tqmax;
        if (this.dialKey !== k2) { this.dialKey = k2; this.dial = new Dials(this.car, b, own); }
        return this.dial;
    }

    /* ---------------- the signals ---------------- */
    _watch() {
        const by = {}, add = (i, f) => { (by[i] = by[i] || {})[f] = null; };
        Object.keys(NUMBERS).forEach((k) => add(NUMBERS[k].i, NUMBERS[k].f));
        SOURCES.forEach((k) => add(GEARS[k].i, GEARS[k].f));
        add(OWN_UNITS.i, OWN_UNITS.f);
        RAW_KEYS.forEach((k) => add(RAWS[k].i, RAWS[k].f));
        Object.keys(by).forEach((i) => {
            Object.keys(by[i]).forEach((f) => { by[i][f] = (v, asked) => this._came(i, f, v, asked); });
            Promise.resolve().then(() => this.ctx.signals.watch(i, '1', by[i], this.log)).then((s) => { this.subs[i] = s; this._apply(); }, (e) => this.log.warn('signals ' + i + ': ' + e));
        });
    }
    _count(key, now) {
        const r = this.raw[key] || (this.raw[key] = { t: 0, v: null, at: [], n: 0 });
        r.t = now; r.n++;
        r.at.push(now); if (r.at.length > 120) r.at.shift();
        return r;
    }
    _came(i, f, v, asked) {
        const now = steady();
        RAW_KEYS.forEach((k) => {
            const s = RAWS[k];
            if (s.i !== i || s.f !== f || !v) return;
            if (this.state === 'check') this._count(k, now).v = s.text(v);
            // (what DSC says is only sent when it changes: followed while M Power is left too, or the sign is wrong after coming back)
            if (k === 'stab') this._stab(v, now);
            if (k === 'wheels' && !this.hidden) this._wheels(v, now);
        });
        if (i === OWN_UNITS.i && v) {
            const p = PRESS[v.unitOfMeasurementAirPressure] || null, c = TEMP[v.unitOfMeasurementTemperature] || null;
            // changed in the car's own menu: what came in the old unit is not read in the new one, "--" until the car sends it again
            const drop = (pre) => TIRES.forEach((w) => { delete this.val[pre + w[0]]; });
            if (carUnits.press && p !== carUnits.press) drop('p');
            if (carUnits.temp && c !== carUnits.temp) drop('t');
            carUnits.press = p; carUnits.temp = c;
            return;
        }
        Object.keys(NUMBERS).forEach((k) => {
            const s = NUMBERS[k];
            if (s.i !== i || s.f !== f) return;
            // (this struct comes in parts: one without the member says nothing about it)
            if (k === 'shown' && v && this.state === 'check') this.display[asked ? 'asked' : 'sent'] = JSON.stringify(v).replace(/["{}]/g, '').slice(0, 400);
            if (s.whole && (!v || v[s.m] === undefined)) { this._part(k, asked && v); return; }
            if (asked) this.answered[k] = true;
            const x = s.whole ? s.k(null, v) : v ? num(typeof v[s.m] === 'string' && v[s.m].trim() ? Number(v[s.m]) : v[s.m]) : null;
            const prevVal = this.val[k];
            const samePolled = asked && prevVal && prevVal.x === x && now - prevVal.t < 450 && !(k === 'speed' && x === 0);
            this._count(k, now).v = !v ? null : s.whole ? JSON.stringify(v[s.m]).replace(/["{}]/g, '').slice(0, 60) : v[s.m];
            this.val[k] = { v: x === null ? null : s.whole ? x : s.k(x, v), t: now, x };
            if (this.state === 'timer' && !this.settings.get('demo') && this.val[k].v !== null && !samePolled) {
                if (k === 'speed') this.timerSession.onSpeedMph(now, this.val.speed.v);
                else if (k === 'gLong') this.timerSession.onAccelG(now, this.val.gLong.v);
                else if (k === 'rpm') this.timerSession.onRpm(now, this.val.rpm.v);
            }
            if (k === 'rpm' && this.val.rpm.v >= RUN_RPM) this.runT = now;
            if ((k === 'oil' || k === 'coolant') && !this.hidden && !this.settings.get('demo')) this.eta[k].add(this.val[k].v, now);
            if (!this.settings.get('demo')) {
                if (!this.hidden && k === 'oil' && this.val.oil.v !== null) this.coldStarts.oilF(this.val.oil.v, now);
                if (k === 'rpm' && this.val.rpm.v !== null) this.coldStarts.rpm(this.val.rpm.v, now, this.hidden);
            }
            if (k === 'inject') this.store.flow.feed(x, now);
            if (!this.hidden && (k === 'gLong' || k === 'gLat')) this._gPeak(this.g, this._get('gLong', now), this._get('gLat', now));
            if (k === 'torque' || k === 'rpm') this._power();
            if (k === 'torque') this._peak('torque', this.val.torque.v);
        });
        SOURCES.forEach((k) => {
            if (GEARS[k].i !== i || GEARS[k].f !== f) return;
            // (the display data comes in parts: one without a gear leaves the last one as it was)
            if (v && ((k === 'data' && v.currentGear === undefined) || (k === 'data2' && v.gear === undefined))) { this._part(k, asked);
                // (only an unbroken chain holds a gear: after a silence the old one stays gone)
                const last = this.raw[k];
                if (last && now - Math.max(last.t, this.heard[k] || 0) <= GEAR_OLD) this.heard[k] = now;
                return;
            }
            if (asked) this.answered[k] = true;
            const c = this._count(k, now);
            c.v = v ? RAW[k](v) : null; c.whole = v;
            if (v) this.gear.note(k, v, now);
            if (v && this.state === 'timer' && !this.settings.get('demo')) {
                const gNow = this._gear(now, this.gearbox());
                if (gNow.text) this.timerSession.onGear(now, gNow.text);
            }
        });
    }
    /** An answer without the reading: it only comes by itself. */
    _part(k, asked) { if (asked) this.partial[k] = (this.partial[k] || 0) + 1; }
    /**
     * The driven rear wheels against the front one on the same side (in a bend the rear one runs a little slower, never faster).
     * On a car that says nothing of DSC they also decide the sign: three readings in a row, under power and rolling (a locked front wheel while braking is no wheelspin).
     */
    _wheels(v, now) {
        const w = WHEELS.map((m) => num(v[m])), s = this.slip, tq = this._get('torque', now), mph = this._get('speed', now);
        if (now - s.t > SLIP.old && now - s.last >= SLIP.hold) { s.on = false; s.hits = 0; }
        s.t = now;
        if (w.some((x) => x === null || x < 0 || x >= 65534) || w[0] <= 0 || w[1] <= 0) { s.v = null; return; }
        // (tires of another size or more worn at one end turn a little faster all the time: learned while the car rolls along evenly)
        const raw = Math.max(w[2] / w[0], w[3] / w[1]) - 1;
        if (tq !== null && tq < SLIP.torque && mph !== null && mph >= 25 && Math.abs(raw) < 0.05) this.even += (raw - this.even) * 0.02;
        const x = raw - this.even, may = tq !== null && tq >= SLIP.torque && mph !== null && mph >= SLIP.speed;
        s.v = x;
        const c = this.dsc.changes[0];
        if (c && c.ms === null) c.wheels = Math.max(c.wheels === null ? x : c.wheels, x);
        if (!(may && x >= SLIP.on && x * mph >= SLIP.mph)) s.hits = 0; else if (!s.hits++) s.from = now;
        if (s.hits >= SLIP.hits && now - s.from >= SLIP.ms) { if (!s.on) s.since = now; s.on = true; s.last = now; s.most = x; }
        else if (s.on && (!may || x < SLIP.off) && now - s.since >= SLIP.hold) s.on = false;
    }
    /**
     * What DSC says of itself (traction control and DSC, without ABS): the car's own word for the cluster's light. Which number means what BMW does not
     * publish: it rests at CALM, or at a number that has stayed for five seconds (switched off or to M Dynamic Mode); any other one is DSC stepping in.
     * The last changes are kept for the Check page, to hold against what the cluster showed.
     */
    _stab(v, now) {
        const D = this.dsc, key = [v.qualifierFunctionASC, v.qualifierFunctionFDR].join(' / ');
        if (v.qualifierFunctionASC === undefined && v.qualifierFunctionFDR === undefined) return;
        this._steps(now);
        if (key !== D.key) {
            const open = D.changes[0];
            if (open && open.ms === null) open.ms = now - open.t;
            D.key = key; D.t = now;
            // (back to CALM, or to what it rested at before the last five-second stay, is at rest at once)
            if (key === CALM || key === D.before || D.rest === null) D.rest = key;
            else if (key !== D.rest) {
                D.last = key;
                D.changes.unshift({ key, t: now, at: new Date(), ms: null, wheels: this.slip.v !== null && now - this.slip.t <= SLIP.old ? this.slip.v : null, mph: this._get('speed', now) });
                D.changes.length = Math.min(D.changes.length, CHANGES);
            }
        }
        const on = this._steps(now);
        if (on && !D.on) D.since = now;
        D.on = on;
    }
    _steps(now) {
        const D = this.dsc;
        if (D.key !== D.rest && now - D.t >= SLIP.rest) { D.before = D.rest; D.rest = D.key; }
        return D.key !== D.rest;
    }
    /**
     * The wheelspin sign: 0 while it is dark, else how much faster the driven wheels turn (never under SLIP.off), null: the car does not say.
     * A car that says what DSC does: the sign is that and nothing else, however the wheels turn (with DSC off they spin and the cluster stays dark).
     */
    slipping(t) {
        const s = this.slip, D = this.dsc, fresh = s.t && t - s.t <= SLIP.old && s.v !== null;
        if (D.key !== null) {
            // (a flash too short to see is held; DSC's button pressed standing changes the number too: not before the car rolls or the wheels turn)
            const mph = this._get('speed', t), lit = (this._steps(t) || t - D.since < SLIP.flash) && ((mph !== null && mph >= SLIP.speed) || (fresh && s.v >= SLIP.with));
            return lit ? Math.max(fresh ? s.v : 0, SLIP.off) : 0;
        }
        if (!fresh) return s.on && t - s.last < SLIP.hold ? s.most : null;
        return s.on ? Math.max(s.v, SLIP.off) : 0;
    }
    /** For the Check page: DSC's last changes, newest first. */
    _changes(t) {
        const two = (n) => (n < 10 ? '0' : '') + n;
        return this.dsc.changes.map((c, i) => ({ key: 'dsc' + i, name: 'DSC change at ' + (c.at.getHours() % 12 || 12) + ':' + two(c.at.getMinutes()) + ':' + two(c.at.getSeconds()), answers: 'yes', raw: c.key,
            value: 'for ' + ((c.ms === null ? t - c.t : c.ms) / 1000).toFixed(1) + ' s' + (c.mph === null ? '' : ', ' + Math.round(c.mph) + ' mph') + (c.wheels === null ? '' : ', rear ' + (c.wheels >= 0 ? '+' : '') + Math.round(c.wheels * 100) + ' %'),
            age: t - c.t, rate: 0 }));
    }
    _gPeak(p, long, lat) {
        if (long === null || lat === null || Math.abs(long) > 3 || Math.abs(lat) > 3) return;
        p.seen = true; p.up = Math.max(p.up, long); p.down = Math.max(p.down, -long); p.left = Math.max(p.left, lat); p.right = Math.max(p.right, -lat); p.all = Math.max(p.all, Math.sqrt(long * long + lat * lat));
    }
    /** Horsepower, from a torque and an engine speed read within 250 ms of each other. */
    _power() {
        const t = this.val.torque, r = this.val.rpm;
        if (!t || !r || t.v === null || r.v === null || Math.abs(t.t - r.t) > PAIR_MS) return;
        this.val.hp = { v: t.v * r.v / 5252, t: Math.min(t.t, r.t) };
        this._peak('hp', this.val.hp.v);
    }
    _peak(k, v) { if (!this.hidden && v !== null && v > 0 && (this.peak[k] === null || v > this.peak[k])) this.peak[k] = v; }

    /** The car's horsepower while it is current, else null */
    power(t) { return this.val.hp && t - this.val.hp.t <= NUMBERS.rpm.old ? this.val.hp.v : null; }

    /** A reading while it is current. One the car only sends when it changes stays as long as its sender is there. */
    _get(k, now) {
        const x = this.val[k], s = NUMBERS[k];
        if (!x || x.x === null || (x.v === null && !s.late)) return null;
        if (!(now - x.t <= s.old || this._sentOnly(k, s))) return null;
        return s.late ? s.k(x.x) : x.v;
    }
    /** Only sent, when it changes: a field without a getter, or with one that never once gave this reading though it was asked again and again. */
    _sentOnly(k, s) {
        const w = this.subs[s.i];
        return !!(w && w.available && w.can && (!w.can(s.f) || (!this.answered[k] && ((w.fails && w.fails[s.f] >= 3) || this.partial[k] >= 3))));
    }
    _reverse(now) {
        const v = this._gearValue('select', now), x = v ? selectionOf(v.statusGearSelectionDrive) : undefined;
        return !!x && x.gear === -1;
    }
    _gearValue(k, now) {
        if (k === 'engine') { const b = this.boost, g = b.now('gear', now), i = b.now('inner', now); return g === null && i === null ? null : { gear: g, inner: i }; }
        const x = this.raw[k], s = GEARS[k];
        if (!x || !x.whole) return null;
        // (a part without the gear says the sender is there and has no other gear to tell: the last one holds)
        // (not while reverse is in: an older forward gear must not hide it)
        const held = k !== 'select' && this._reverse(now) ? 0 : this.heard[k] || 0;
        return now - Math.max(x.t, held) <= GEAR_OLD || this._sentOnly(k, s) ? x.whole : null;
    }

    /* ---------------- what is asked for ---------------- */
    mode(m) { if (m !== 'off') this.opened = true; if (m !== this.state) { this.state = m; this._apply(); } }
    /**
     * M Power left, or back on the screen. While it is left, only trips and Fuel & Air's lines go on: no peaks, g-forces, wheelspin or cold starts are
     * taken from what the car sends by itself. (The process stays: the car closes an app that ends by itself and may wipe its data.)
     */
    away(on) {
        if (!!on === this.hidden) return;
        this.hidden = !!on; this.gearSeen = null;
        if (this.hidden) { this.slip = { v: null, t: 0, hits: 0, on: false, since: 0, last: 0 }; this.store.save(steady(), true); this.healthSession.forget(); }
        this._apply();
    }
    /**
     * Fuel & Air after M Power is left (or behind its Settings): '' nothing, 'running' the engine runs and the lines go on, 'waiting' only the
     * engine speed, to see it start again. Only once a page has been shown; while the car says it can drive, or, where it does not say, not once
     * the engine has been off for 15 minutes: the car can sleep.
     */
    _behindHidden(t) {
        if (this.state !== 'off' || !this.opened || this.stopped || this.settings.get('demo')) return '';
        const on = this.condN === undefined ? t - this.runT < STILL_MS : this.condN >= 8 && this.condN <= 10 && t - Math.max(this.runT, this.condT) < STILL_MS;
        return !on ? '' : t - this.runT < RUN_MS ? 'running' : 'waiting';
    }
    _apply() {
        const demo = !!this.settings.get('demo'), m = this.stopped ? 'off' : this.state, check = m === 'check';
        const want = !this.stopped && (m === 'check' || (!demo && PAGE[m]));
        const keys = !want ? [] : check ? Object.keys(NUMBERS) : PAGE[m].slice();
        const box = this.gearbox();
        const gears = !want || (!check && GEARED.indexOf(m) < 0) ? [] : check ? SOURCES : box === 'A' ? ['box', 'select'] : box === 'M' ? ['select', 'data2', 'data', 'cluster'] : ['box', 'select', 'data2', 'data', 'cluster'];
        const by = {};
        Object.keys(this.subs).forEach((i) => { by[i] = {}; });
        const add = (s, ms) => { if (by[s.i]) by[s.i][s.f] = Math.min(ms, by[s.i][s.f] || ms); };
        keys.forEach((k) => add(NUMBERS[k], (PACE[m] && PACE[m][k]) || NUMBERS[k].ms));
        gears.forEach((k) => add(GEARS[k], FAST));
        if (this.rec) TRIP.forEach((k) => add(NUMBERS[k], SLOW));
        // (a cold engine's oil, for Warm Up's count of cold starts: until it is warm)
        this.oilAsked = this.rec ? this._wantsOil(steady()) : '';
        if (this.oilAsked) add(NUMBERS.oil, this.oilAsked === 'now' ? SLOW : RARE);
        // (Fuel & Air while no page is shown: whether the engine runs)
        const hidden = this.hiddenAsked = this._behindHidden(steady());
        if (hidden) add(NUMBERS.rpm, hidden === 'running' || this.condN !== undefined ? SLOW : RARE);
        // (its units: only with what comes in them)
        if (want && (check || m === 'data')) add(OWN_UNITS, RARE);
        if (want && check) RAW_KEYS.forEach((k) => add(RAWS[k], SLOW));
        Object.keys(by).forEach((i) => { const s = this.subs[i]; if (s && s.poll) s.poll(by[i]); });
        // (a car that does not tell its state by itself: asked now and then, only while a page is shown or a trip recorded)
        if (this.cond && this.cond.poll) this.cond.poll(want || this.rec || hidden ? { VehicleCondition: RARE, vehicleConditionNoCrc: RARE } : {});
        this.asked = box;
        this._timing(m === 'timer');
        this.healthSession.setActive(m === 'health');
        this.boost.more(want && !this.diagPaused && (check || m === 'data'));
        this._engine(steady());
    }
    /**
     * What is asked of the engine computer now: boost on Power and Data; how fast fuel is used on Overview; a manual's gear on any page,
     * once the car's signals have told none for a second. The last two only while the engine runs, so nothing is asked of a parked car
     * but once, for Overview's or Data's all-time average, when nothing is known of it yet.
     * Fuel & Air and Details have a list of their own (engine.js). Fuel & Air's lines go on behind the other pages, more slowly. For trips the fuel use is asked for once a second, until the car's own
     * fuel signal can be read without it, and never on Power: there everything is for the boost.
     * Behind those pages and Fuel & Air the rest of Details is filled in, slowly (boost.js: fill), so it has its numbers when it opens. Not after M Power is left.
     */
    _engine(t) {
        if (this.diagPaused) {
            this.asksEngine = ''; this.filling = false;
            this.boost.stop();
            this.gearboxOil.setActive(false);
            return;
        }
        const m = this.stopped ? 'off' : this.state, demo = !!this.settings.get('demo'), check = m === 'check', runs = t - this.runT < RUN_MS;
        const quietBus = m === 'timer' || m === 'health';
        const page = check || (!demo && !!PAGE[m]), asks = page && !quietBus && GEARED.indexOf(m) >= 0 && runs && !demo && this.gearbox() !== 'A' && t - this.gearT > NO_GEAR_MS;
        const behind = runs && ((page && BEHIND.indexOf(m) >= 0) || this._behindHidden(t) === 'running');
        // (Warm Up on a manual: the oil pan, while the engine runs)
        const pan = page && m === 'warmup' && runs && this.gearbox() === 'M';
        const list = page && m === 'details' ? this.shown(EVERYTHING).filter((k) => !SENT[k] || this._get(SENT[k], t) === null) : (page && m === 'fuelair') || behind ? (pan ? LINES.concat('pan') : LINES) : pan ? ['pan'] : null;
        // (on Details they are some of many: asked for less often, so the others get their turn)
        const fuel = check || (page && runs && m === 'overview') ? 500 : runs && !quietBus && m === 'details' && page ? 2500 : runs && !quietBus && this.rec && m !== 'power' && !this.store.flow.k ? 1000 : false;
        // (All time: Trips; Overview and Data show its average, and while the engine is off ask only until something has come of it)
        const j = this.boost.job('life'), life = page && (m === 'trips' || ((m === 'overview' || m === 'data') && (runs || !(j.raw || j.refused || j.lost))));
        // (Details filled in: its list is only put together when this changes)
        const fill = runs && page && m !== 'details' && (m === 'fuelair' || BEHIND.indexOf(m) >= 0) ? this.gearbox() + (this.car ? this.car.chassis : '') : '';
        const o = { pressure: (page && (check || m === 'power' || m === 'data' || m === 'fuelair')) || (behind ? BEHIND_MS : page && m === 'details' && 3000), gear: check || asks, inner: check, fuel, life, list: list && wanted(list), rest: behind && m !== 'details' ? BEHIND_MS : 0, fill, probe: check && this.probeOn ? Array.from(new Set(RAW_LIST.map((x) => x.id))) : null }, key = JSON.stringify(o);
        // (a manual has no gearbox computer to ask)
        const gb = () => (this.state === 'warmup' || this.state === 'details') && this.gearbox() !== 'M', wantGb = page && gb();
        if (!wantGb) this.gearboxOil.setActive(false);
        if (key !== this.asksEngine) {
            this.asksEngine = key;
            if (o.fill) o.fill = wanted(this.shown(EVERYTHING).filter((k) => !SENT[k])).filter((k) => o.list.indexOf(k) < 0);
            this.filling = !!o.fill;
            this.boost.needs(o);
            if (!o.pressure && !o.gear && !o.fuel && !o.list && !o.life && !o.probe) {
                this.boost.stop();
            } else {
                if (!this.linked) this.linked = this.link.init().catch((e) => this.log.warn('engine computer: ' + e));
                this.linked.then(() => { const n = this.boost.need; if (n.pressure || n.gear || n.fuel || n.list || n.life || n.probe) this.boost.start(); });
            }
        }
        if (wantGb && !this.gearboxOil.active) {
            if (!this.linked) this.linked = this.link.init().catch((e) => this.log.warn('engine computer: ' + e));
            this.linked.then(() => { if (!this.stopped && !this.diagPaused && !this.settings.get('demo') && gb()) this.gearboxOil.setActive(true); });
        }
    }
    /** The gear the pages show: { text, from }. */
    _gear(t, box) {
        const g = this.gear.now((k) => this._gearValue(k, t), box), engine = g.from === 'engine';
        // (the engine seen running a moment ago, or no engine speed read and the car moving)
        const runs = t - this.runT <= GEAR_OFF || (this._get('rpm', t) === null && this._get('speed', t) > 3);
        if (this.gearSeen && (t - this.gearSeen.t > GEAR_KEEP || !runs || this.condN <= 3)) this.gearSeen = null;
        const s = this.gearSeen;
        // While the car's signals pause the engine computer may tell a new gear (not one it told before their last word), but it says nothing of neutral:
        // a gear only it told is not kept, and neither is reverse from the gear selection, which does not say when it ends.
        if (g.text === null || (engine && s && this.boost.job('gear').t <= this.gearT)) return s ? s.g : g;
        if (!engine) this.gearT = t;
        if (engine ? s : g.from !== 'select') this.gearSeen = { g, t }; else this.gearSeen = null;
        return g;
    }
    /** The speed the cluster shows, where the car sends it and it goes with the measured one; else null. (One from a while ago, only sent when it changes, has to be close.) */
    _cluster(t) {
        const a = this._get('speed', t), b = this._get('shown', t);
        return b !== null && (a === null || Math.abs(b - a) <= (t - this.val.shown.t > NUMBERS.shown.old ? 2 : 3 + a * 0.08)) ? b : null;
    }
    /**
     * Miles a gallon now, as cars show it: the distance of the last three seconds over the fuel it took, a new number each second.
     * 0 standing still, 99.9 at most (rolling with the fuel cut).
     */
    _instant(t) {
        const gph = this._flow(t), mph = this._get('speed', t), E = this.eco;
        if (gph === null || mph === null) { E.length = 0; this.ecoV = null; this.ecoT = -1e9; return null; }
        if (mph < 2) { E.length = 0; this.ecoT = -1e9; return (this.ecoV = 0); }
        if (E.length && t - E[E.length - 1].t > 1000) E.length = 0;
        if (!E.length || t - E[E.length - 1].t >= 100) E.push({ t, mph, gph });
        while (t - E[0].t > ECO_MS) E.shift();
        if (t - this.ecoT >= ECO_NEW) {
            const sum = (k) => E.reduce((a, x) => a + x[k], 0), g = sum('gph'), m = sum('mph');
            this.ecoT = t; this.ecoV = g < m / 99.9 ? 99.9 : m / g;
        }
        return this.ecoV;
    }

    /* ---------------- trips ---------------- */
    _wantsOil(t) { return this.hidden ? '' : this.coldStarts.wantsOil(t); }
    /** Is a trip recorded now: while the car says it drives; one that never says so, while its engine has run lately. */
    _records(t) {
        if (!this.settings.get('trips') || this.settings.get('demo') || this.stopped) return false;
        if (this.condN === undefined) return t - this.runT < 10000;
        return this.condN >= 8 && this.condN <= 10 && t - Math.max(this.runT, this.condT) < STILL_MS;
    }
    /** A reading asked for once a second */
    _held(k, t) { const x = this.val[k]; return x && x.v !== null && (t - x.t <= 3500 || this._sentOnly(k, NUMBERS[k])) ? x.v : null; }
    /** How fast fuel is used, gallons an hour: the engine computer's figure where it is asked for, else the car's own signal */
    _flow(t) { const j = this.boost.now('fuel', t), f = j === null ? this.store.flow.lph(t) : j; return f === null ? null : f * GAL; }
    /** Once a second, with or without a page */
    _trips() {
        const t = steady(), S = this.store, rec = this._records(t);
        if (rec !== this.rec) { this.rec = rec; this._apply(); if (!rec) S.save(t, true); } else if (rec && this._wantsOil(t) !== this.oilAsked) this._apply();
        this._engine(t);
        const hidden = this._behindHidden(t);
        if (hidden !== this.hiddenAsked) this._apply();
        // (no page draws them then: the lines are kept here, a point a second)
        if (hidden === 'running') this._track(t, (k) => this.engine(k, t), this.trend);
        if (this.filling) this._keep(t, this.shown(EVERYTHING), (k) => this.engine(k, t));
        const price = perGallon(this.settings.get('price'));
        if (S.trips.price !== price) S.trips.price = price;
        const j = this.boost.job('fuel');
        if (j.raw && j.t !== this.learnT) { this.learnT = j.t; if (t - j.t < 1500 && S.flow.learn(j.v, t)) this.log.info('trips: the fuel signal\'s step is known'); }
        // (switched off in Settings: the trip going on ends there)
        if (!this.settings.get('trips')) { if (S.trips.cur) { S.trips.finish(); S.save(t, true); } return; }
        if (this.settings.get('demo')) return;
        const rpm = this._held('rpm', t);
        S.trips.feed(t, { mph: rec ? this._held('speed', t) : null, gph: rec ? this._flow(t) : null, running: rec && rpm !== null && rpm >= RUN_RPM });
        S.save(t);
    }

    /* ---------------- a new drive ---------------- */
    _drives() {
        let ended = false;
        watchCondition(this.ctx.signals, this.log, (n) => {
            const was = this.condN;
            // (the drive over, or the car shut off: fault codes that were read are put away)
            if ((n <= 5 && !(was <= 5)) || (n <= 3 && !(was <= 3))) this.healthSession.forget();
            this.condN = n; this.condT = steady(); this.coldStarts.driving(n >= 8 && n <= 10, this.condT); this._trips();
            if (n <= 5) { ended = true; this._driveEnded(); }
            else if (n >= 8 && n <= 10 && ended) { ended = false; this._driveEnded(); this.snap = {}; this.peak = NO_PEAKS(); this.g = NO_G(); }
        }).then((s) => { this.cond = s; this._apply(); });
    }
    /** A drive is over (not an engine stopped at a light): Fuel & Air starts fresh. Again when the next begins, for what came in between. */
    _driveEnded() { this.trend = {}; this.demoTrend = {}; this.trendT = 0; this.trendN++; this.boost.forget(); }
    peaks() { return this.settings.get('demo') ? this.demoPeak : this.peak; }
    resetPeak(k) { if (k !== 'g') { this.peaks()[k] = null; return; } if (this.settings.get('demo')) this.demoG = NO_G(); else this.g = NO_G(); }
    resetColdStarts() { this.coldStarts.reset(); }
    /** The Timer page open or not: between the car's readings its runs go on, and in the demo they are fed from it */
    _timing(on) {
        this.timerSession.setActive(on);
        if (on === !!this.timerIdle) return;
        clearInterval(this.timerIdle); this.timerIdle = null;
        if (!on) return;
        this.timerIdle = setInterval(() => {
            const now = steady(), s = this.timerSession;
            if (this.settings.get('demo')) {
                const d = this.demo.at(now, this.dials(), this.gearbox());
                s.onAccelG(now, d.gLong); s.onRpm(now, d.rpm); s.onGear(now, d.gear); s.onSpeedMph(now, d.speed);
            }
            s.idle(now);
        }, 50);
        if (this.timerIdle.unref) this.timerIdle.unref();
    }

    /* ---------------- what the pages show ---------------- */
    now() {
        const t = steady(), demo = !!this.settings.get('demo'), box = this.gearbox();
        if (this.asked !== undefined && this.asked !== box) this._apply();
        const base = { demo, name: nameOf(this.car), box, dials: this.dials() };
        const page = this.state;
        if (demo) {
            const d = this.demo.at(t, base.dials, box);
            ['hp', 'torque', 'boost'].forEach((k) => { if (d[k] !== null && d[k] > 0 && !(this.demoPeak[k] >= d[k])) this.demoPeak[k] = d[k]; });
            this._gPeak(this.demoG, d.gLong, d.gLat);
            this._track(t, (k) => this.demo.value(k, d, t), this.demoTrend);
            return Object.assign(base, d, { gMost: this.demoG }, this._more(t, page, (k) => this.demo.value(k, d, t), () => this.demo.trips(t, perGallon(this.settings.get('price')))));
        }
        const g = this._gear(t, box), shown = this._cluster(t);
        this._engine(t);
        this._track(t, (k) => this.engine(k, t), this.trend);
        // (Overview's and Data's average is Trips' All time)
        const life = page === 'overview' || page === 'data' || page === 'trips' ? this._life(t) : null;
        return Object.assign(base, {
            speed: shown === null ? this._get('speed', t) : shown, measured: shown === null, instant: page === 'overview' ? this._instant(t) : null, slip: this.state === 'power' ? this.slipping(t) : null, oil: this._get('oil', t), fuel: this._get('fuel', t), range: this._get('range', t), odo: this._get('odo', t), // (a car whose odometer reads nothing has no All time: its own average then)
            avg: life ? life.mpg : this.val.odo && this.val.odo.v === null ? this._get('avg', t) : null,
            torque: this._get('torque', t), hp: this.power(t), boost: this.boost.value(t),
            gear: g.text, gearFrom: g.from,
        }, page === 'data' ? this._rest(t) : this._more(t, page, (k) => this.engine(k, t), () => Object.assign(this.store.trips.view(Date.now()), { car: life })));
    }

    /** Fuel & Air's lines: a point each half second while a page is shown, whichever it is (start: the first reading, where the line begins) */
    _track(t, get, T) {
        if (t - this.trendT < TREND_MS) return;
        this.trendT = t; this.trendN++;
        LINES.forEach((k) => { const v = get(k), a = T[k] || (T[k] = []); while (a.length && t - a[0][0] > TREND_N * TREND_MS) a.shift(); if (v !== null && !a.some((q) => q[1] !== null)) a.start = t; a.push([t, v]); });
    }

    /** Details keeps each reading until the next one. */
    _keep(t, list, get) { list.forEach((k) => { const v = get(k); if (v !== null) this.snap[k] = { v, t }; }); }

    /** What only Fuel & Air, Trips and Details show. get(k): a value of engine.js */
    _more(t, page, get, trips) {
        if (page === 'warmup') {
            if (this.settings.get('demo')) {
                const d = this.demo.at(t, this.dials(), this.gearbox());
                return { warmup: { oilF: d.oil, coolantF: d.coolant, gearboxF: this.demo.value('gearbox', d, t), panF: this.demo.value('pan', d, t), stats: demoColdStarts(Date.now()) } };
            }
            const oilF = this._get('oil', t), coolantF = this._get('coolant', t), gearboxF = get('gearbox'), panF = this.gearbox() === 'M' ? get('pan') : null;
            this.eta.gearbox.add(gearboxF, t); this.eta.pan.add(panF, t);
            const to = (k, c) => this.eta[k].minutes(c * 1.8 + 32, t);
            return { warmup: { oilF, coolantF, gearboxF, panF, eta: { oil: to('oil', 80), coolant: to('coolant', 80), gearbox: to('gearbox', 60), pan: to('pan', 60) }, stats: this.coldStarts.stats() } };
        }
        if (page === 'trips') return { trips: trips(), records: !!this.settings.get('trips') };
        const list = page === 'fuelair' ? TILES.map((x) => x[0]) : page === 'details' ? this.shown(EVERYTHING) : null;
        if (!list) return null;
        const vals = {};
        list.forEach((k) => { vals[k] = get(k); });
        if (page === 'details') {
            if (this.settings.get('demo')) return { vals };
            // each keeps its last reading until the next: this many take a while to come round
            const old = {};
            this._keep(t, list, (k) => vals[k]);
            list.forEach((k) => {
                if (vals[k] !== null) return;
                const s = this.snap[k];
                if (s && t - s.t < SNAP_MS) { vals[k] = s.v; old[k] = t - s.t > SNAP_DIM; }
            });
            return { vals, old };
        }
        const T = this.settings.get('demo') ? this.demoTrend : this.trend;
        return { vals, trend: T, trendT: this.trendT, trendN: this.trendN, trendMs: TREND_N * TREND_MS };
    }
    /**
     * The car's whole life: { mi, gal, mpg, worked } or null. The miles are its odometer; the fuel is what the engine computer has counted, if its
     * miles go with the odometer. Else it is worked out from the odometer and the car's own average (worked: true).
     */
    _life(t) {
        const odo = this._get('odo', t), j = this.boost.job('life'), kept = this.store.life, fits = (x) => odo === null || Math.abs(x.mi - odo) <= Math.max(30, odo * 0.05);
        if (j.raw && j.v) {
            if (!fits(j.v)) this.boost.pass('life');
            else if (!kept || kept.mi !== j.v.mi || kept.gal !== j.v.gal) { this.store.life = { mi: j.v.mi, gal: j.v.gal }; this.store.trips.ver++; if (!kept) this.log.info('trips: the engine computer gives the lifetime fuel, way ' + (j.way + 1)); }
        }
        const x = this.store.life;
        if (x && fits(x)) return { mi: odo === null ? x.mi : odo, gal: x.gal, mpg: x.mi / x.gal, worked: false };
        if (odo === null) return null;
        // (not before the engine computer has said no, or nothing: the number would change under your eyes)
        // (once estimated, it stays on screen while the engine computer is tried again)
        if (j.refused || j.lost) this.estimates = true;
        const avg = this.estimates ? this._get('avg', t) : null;
        return { mi: odo, gal: avg ? odo / avg : null, mpg: avg, worked: !!avg };
    }
    /** A value of engine.js in US units while it is current, else null */
    engine(k, t) {
        const b = this.boost;
        if (k === 'boost') return b.value(t);
        if (k === 'flow') { const f = b.now('fuel', t); return f === null ? null : f * GAL; }
        if (k === 'gearbox') return this.gearbox() === 'M' ? null : this.gearboxOil.tempF(t);
        const r = !SENT[k] ? null : k === 'rpm' ? this._held(k, t) : this._get(SENT[k], t);
        if (r !== null) return r;
        // (against the same outside air as Boost, and below it as well: off the gas there is less than none)
        if (k === 'target') { const a = b.aim(t), air = b.outside(t), v = b.aimed.v !== null && !b.aimed.out ? (a === null ? null : a * 0.1450377) : b.val(k, t); return v === null || air === null ? null : v - air; }
        // (only once the engine computer has answered that it has no amount: not before, nor while a reading of its own is just old)
        if (k === 'oilL' && b.vals.oilL && b.vals.oilL.v === null && b.vals.oilL.asked > 0) { const n = this._get('dipstick', t); return n === null ? null : OIL_LEVEL[n]; }
        const v = b.val(k, t), off = VALUES[k].minus;
        if (!off || v === null) return v;
        const o = b.val(off, t);
        return o === null ? null : Math.max(0, v - o);
    }
    /** The values of a list this car can have: an engine with two engine computers has four of its cylinders in this one, and a manual tells no gearbox temperature. */
    shown(list) {
        const eight = this.car && EIGHT.indexOf(this.car.chassis) >= 0, manual = this.gearbox() === 'M';
        return list.filter((k) => !(eight && VALUES[k] && VALUES[k].six) && !(manual && k === 'gearbox'));
    }

    /** What only the Data page shows. */
    _rest(t) {
        const o = { gMost: this.g, gLong: this._get('gLong', t), gLat: this._get('gLat', t), air: this.boost.outside(t), intake: this.boost.extra('intake', t), load: this.boost.extra('load', t), volts: this.boost.extra('volts', t) };
        ['rpm', 'coolant', 'outside', 'time'].forEach((k) => { o[k] = this._get(k, t); });
        o.tires = TIRES.map((c) => ({ p: this._get('p' + c[0], t), t: this._get('t' + c[0], t) }));
        return o;
    }

    /** For the check page: [{ key, name, answers, raw, value, age ms or null, rate }] */
    signals() {
        const t = steady(), U = units(this.settings.get('units') === 'metric');
        const rate = (r) => { const a = r.at.filter((x) => t - x < 3000); return a.length / 3; };
        const has = (i) => { const s = this.subs[i]; return !s ? 'waiting' : s.error ? 'not there' : s.available ? 'yes' : 'no'; };
        const list = Object.keys(NUMBERS).concat(RAW_KEYS).map((k) => {
            if (RAWS[k]) { const s = RAWS[k], r = this.raw[k]; return { key: k, name: s.name, answers: r && r.n ? 'yes' : has(s.i) === 'yes' ? 'no value yet' : has(s.i), raw: r && r.n ? r.v : '--', value: k === 'stab' && this.dsc.last ? 'changed to ' + this.dsc.last : k !== 'wheels' ? 'scale not known' : this.slip.v === null || t - this.slip.t > 2000 ? '--' : 'rear ' + (this.slip.v >= 0 ? '+' : '') + Math.round(this.slip.v * 100) + ' %', age: r && r.n ? t - r.t : null, rate: r ? rate(r) : 0 }; }
            const s = NUMBERS[k], r = this.raw[k], v = this._get(k, t);
            return { key: k, name: s.name, answers: r && r.n ? 'yes' : has(s.i) === 'yes' ? 'no value yet' : has(s.i), raw: r && r.v !== null && r.v !== undefined ? String(r.v) : '--', value: k === 'inject' ? (this.store.flow.lph(t) === null ? 'step not learned' : U.text('gal/h', this.store.flow.lph(t) * GAL) + ' ' + U.name('gal/h')) : s.raw ? 'scale not known' : v === null ? '--' : s.words ? s.words[v] : (KIND[k] || /^[pt][FR][LR]$/.test(k) ? U.text(s.u, v, U.metric ? undefined : s.d) : v.toFixed(s.d)) + ' ' + U.name(s.u), age: r && r.n ? t - r.t : null, rate: r ? rate(r) : 0 };
        });
        list.splice(list.findIndex((s) => s.key === 'stab') + 1, 0, ...this._changes(t));
        return list;
    }
    gears() {
        const t = steady(), { READ, NAMES } = require('./gear');
        const used = this.gear.now((k) => this._gearValue(k, t), this.gearbox());
        return {
            used,
            list: SOURCES.slice(0, 4).concat('engine', SOURCES.slice(4)).map((k) => {
                if (k === 'engine') {
                    const x = this._gearValue(k, t), b = this.boost, j = b.job('gear'), q = j.raw ? j : b.job('inner');
                    return { key: k, name: NAMES[k], raw: x ? RAW[k](x) : '--', means: x ? READ[k](x).text || '--' : '--', age: q.raw ? t - q.t : null, used: used.from === k, rate: x ? 1000 / 220 : 0, answers: x ? 'yes' : j.refused ? 'refused' : b.on ? 'no answer yet' : 'off' };
                }
                const r = this.raw[k], live = this._gearValue(k, t), s = this.subs[GEARS[k].i];
                return { key: k, name: NAMES[k], raw: live && r ? r.v : '--', means: live ? READ[k](live).text || '?' : '--', age: r && r.n ? t - r.t : null, used: used.from === k,
                    rate: r ? r.at.filter((x) => t - x < 3000).length / 3 : 0, answers: r && r.n ? 'yes' : !s ? 'waiting' : s.error ? 'not there' : s.available ? 'no value yet' : 'no' };
            }),
        };
    }
}

module.exports = { Feed, NUMBERS, GEARS, RAWS, SLIP };
