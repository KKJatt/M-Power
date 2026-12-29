'use strict';
/**
 * fakecar.js - a car for the tests: the signals M Power reads, answered as a head unit does, and an engine computer
 * for the boost requests. Values are the raw numbers a car sends.
 *
 *   const car = new FakeCar({ manual: true });
 *   hu.ctx.signals = car.signals();      // the kit's signals.js interface
 *   car.set({ mph: 50, oilF: 200, ... }) or car.raw(iface, field, value)
 *   car.missing = ['...iface']           an interface the car does not have
 *   car.silent = ['...iface.field']      a field that never answers
 *   car.set({ shown: 56, slip: 0.2, wheel: 900 })   the cluster's own speed (else none is sent), the rear wheels faster by a fifth
 *   car.ecu.dids = { 0x5881: [3], 0x564F: [5], 0x5656: [0, 9] }, car.ecu.flow (liters an hour, PID 5E)
 *   car.engine = { 0x4300: [16, 0], ... } more identifiers (ENGINE below has a warm S58's), car.ecu.more = { 0x0C: [..] } more PIDs
 *   car.set({ using: 12 }) liters an hour: the fuel counter runs (0.0036 l/h a step a second)
 *   car.ecu.units = { 0x12: [['120308', 9]] } control units and the faults they have stored, car.ecu.shy = [0x30] those that answer only when asked alone
 *   car.ecu.aim: the target in PID 70 (kPa; null: not told), car.ecu.many: the most identifiers it takes in one request
 *   car.set({ dsc: [1, 4] }) what traction control and DSC say of themselves; car.o.part: the display data's getter answers without speed and gear
 *   car.ecu = { delay: 20, mode: 'ok' | 'none' | 'refuse' | 'errors' | 'skip', pids: [0x70, 0x33] }
 */
const I = {
    V2: 'de.bmw.infotainment.vehicle.Vehicle2', CDS: 'de.bmw.infotainment.vehicle.CDS', FES: 'de.bmw.infotainment.drivingexcitement.FES',
    KOMBI: 'de.bmw.infotainment.KombiIF', INFO: 'de.bmw.infrastructure.VehicleInformation', PT: 'de.bmw.powertrain.Powertrain',
    DDS: 'de.bmw.infotainment.displaydataserver.DisplayDataServer', DDS2: 'de.bmw.infotainment.displaydata.DisplayDataServer2',
    CDS2: 'de.bmw.infotainment.vehicle.CDS2', ENV: 'de.bmw.infrastructure.EnvironmentalInformation', TPMS: 'de.bmw.infotainment.vehicle.TPMS', VEH: 'de.bmw.infotainment.vehicle.Vehicle',
    STAB: 'de.bmw.chassis.VehicleStabilizationManagement', RESET: 'de.bmw.infotainment.resetlogic.ResetLogic',
    COND: 'de.bmw.infrastructure.VehicleCondition',
    BDS: 'de.bmw.infrastructure.analytics.BasicDataSet',
    KOMBI2: 'de.bmw.infotainment.KombiInterface_2',
};

class FakeCar {
    constructor(o) {
        this.o = Object.assign({ manual: true }, o);
        this.v = {}; this.subs = {}; this.missing = []; this.silent = []; this.off = false;
        this.asks = {}; this.requests = []; this.open = 0; this.most = 0;
        this.count = 1000; this.using = null;
        this.ecu = { delay: 25, mode: 'ok', pids: [0x70, 0x87, 0x0B, 0x33, 0x04, 0x0F, 0x42], air: 99, kpa: 101 };
        this.set({ mph: 0, rpm: 800, nm: 20, oilF: 200, litres: 40, km: 380, odoKm: 24859, gear: 'N', coolF: 201, outF: 72, gLong: 0, gLat: 0, avg: 19.4, time: 24, tires: [36, 36, 38, 38], tireF: [95, 96, 102, 103] });
        this.raw(I.COND, 'VehicleCondition', { statusConditionVehicle: 10 });
    }
    raw(i, f, value) {
        (this.v[i] = this.v[i] || {})[f] = value;
        (this.subs[i] || []).forEach((s) => { if (this.o.notify !== false && s.h[f] && !this.off && !this._mute(i, f)) s.h[f](value, false); });
    }
    _mute(i, f) { return this.missing.indexOf(i) >= 0 || this.silent.indexOf(i + '.' + f) >= 0; }
    set(x) {
        const s = this.s = Object.assign(this.s || {}, x);
        const put = (keys, i, f, v) => { if (keys.some((k) => x[k] !== undefined)) this.raw(i, f, v); };
        put(['mph'], I.V2, 'statusCarSpeed2', { speedVehicleCentreOfGravity: Math.round(s.mph / 0.621371 * 64) });
        put(['rpm'], I.CDS, 'statusEngineSpeed2', { actualValueRPMEngineCrankshaft: Math.round(s.rpm * 4) });
        put(['nm'], I.FES, 'statusActualValueTorque2', { actualValueTorqueCrankshaft: Math.round((s.nm + 1023.5) * 2) });
        put(['oilF', 'coolF'], I.CDS, 'statusEngineTemperature', { temperatureEngineDrive: Math.round((s.coolF - 32) / 1.8 + 48), temperatureEngineOilDrive: Math.round((s.oilF - 32) / 1.8 + 48) });
        put(['litres', 'km', 'odoKm'], I.KOMBI, 'statusRangeTankStatus', { fluidLevelFuelTank: s.litres, range: s.km, mileageKilometre: s.odoKm });
        // a US car: psi, F and mpg
        if (!this.v[I.VEH] && !this.o.unitless) this.raw(I.VEH, 'statusNewCurrentUnitsStatusExt', { unitOfMeasurementAirPressure: this.o.bar ? 'BAR' : 'PSI', unitOfMeasurementTemperature: this.o.bar ? 'C' : 'F' });
        if (x.using !== undefined) { this._count(); this.using = x.using; this.countT = Date.now(); this._count(); }
        put(['batt'], I.CDS, 'statusBattery2', { conditionBatteryChargingCondition: s.batt });
        put(['dip'], I.V2, 'statusOilDipstick2', { fluidLevelEngineOilRelative: s.dip });
        put(['outF'], I.ENV, 'ExteriorTemperature', { temperatureExterior: Math.round(((s.outF - 32) / 1.8 + 40) * 2) });
        put(['gLong'], I.CDS2, 'statusLongitudinalAccelerationMassCenter', { longitudinalAccelerationCentreOfGravity: Math.round((s.gLong * 9.80665 + (this.o.tilt || 0) + 65) / 0.002) });
        put(['gLat'], I.CDS2, 'statusLateralAccelerationMassCenter', { lateralAccelerationCentreOfGravity: Math.round((s.gLat * 9.80665 + 65) / 0.002) });
        put(['avg'], I.KOMBI, 'statusBordcomputerAverage', this.o.bar ? { consumptionAverage1BC1: Math.round(2352.146 / s.avg), statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_L_S_100KM' } : { consumptionAverage1BC1: Math.round(s.avg * 10), statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_MPG_US' });
        put(['time'], I.KOMBI, 'statusBordcomputerTravelData', { rideDurationHours: Math.floor(s.time / 60), rideDurationMinutes: s.time % 60 });
        const four = (pre, f) => { const o = {}; ['FL', 'FR', 'RL', 'RR'].forEach((c, i) => { o[pre + c + 'H'] = f(i); }); return o; };
        put(['tires'], I.TPMS, 'statusTyrePressure', four('actualValuePressureTyre', (i) => (s.tires[i] === null ? 65535 : Math.round(s.tires[i] * 10 / (this.o.bar ? 14.50377 : 1)))));
        put(['tireF'], I.TPMS, 'statusTyreTemperature', four('actualValueTemperatureTyre', (i) => Math.round((this.o.bar ? (s.tireF[i] - 32) / 1.8 : s.tireF[i]) + 40)));
        if (x.psi !== undefined) { this.ecu.kpa = this.ecu.air + x.psi / 0.1450377; this.raw(I.FES, 'statusSwitchDriveDynamicSport2', { displayBoostPressure: Math.max(0, Math.round(x.psi * 10)) }); }
        put(['slip', 'wheel'], I.PT, 'ActualValueRPMWheel', { actualValueRPMWheelFLH: s.wheel || 900, actualValueRPMwheelFRH: s.wheel || 900, actualValueRPMWheelRLH: Math.round((s.wheel || 900) * (1 + (s.slip || 0))), actualValueRPMWheelRRH: s.wheel || 900 });
        if (x.dsc) this.raw(I.STAB, 'StabilizationManagement', { qualifierFunctionABS: 1, qualifierFunctionASC: x.dsc[0], qualifierFunctionFDR: x.dsc[1] });
        if (x.gear !== undefined) this._gear(String(x.gear));
        if (x.shown !== undefined) this.raw(I.DDS, 'functionalLibraryData', { speed: { kmH: Math.round(x.shown / 0.621371 * 100) / 100 } });
    }
    /** The fuel counter as it stands now */
    _count() {
        if (this.using === null || this.using === undefined) return;
        const t = Date.now(); this.count = (this.count + this.using / 0.0036 * (t - this.countT) / 1000) % 65535; this.countT = t;
        (this.v[I.CDS2] = this.v[I.CDS2] || {}).statusInjectionVolume = { injectionVolumeFuelEngine: Math.floor(this.count) };
    }
    _gear(g) {
        const n = Number(g) || 0;
        if (this.o.manual) {
            if (!this.o.gearless) this.raw(I.DDS, 'functionalLibraryData', { currentGear: g === 'N' || g === 'R' ? 3 : 99 + n });
            this.raw(I.INFO, 'DataPowerTrain2', { statusGearSelectionDrive: g === 'R' ? 'R' : 'INITIALISIERUNG' });
            this.raw(I.PT, 'dataDisplayGearboxSecure', { dummy1: this.o.gearless ? 15 : n || 15, dummy4: g === 'R' ? 2 : 7 });
            if (!this.o.gearless) this.raw(I.DDS2, 'functionalLibraryData', { gear: n ? 99 + n : g === 'R' ? 2 : 3 });
        } else {
            this.raw(I.INFO, 'statusGearboxDrive', { statusActualGearDrive: g === 'R' ? 'R' : n ? 'G' + n : 'N_OR_P', statusActualStageDrive: n ? 'D' : g });
            this.raw(I.INFO, 'DataPowerTrain2', { statusGearSelectionDrive: n ? '_' + n : g });
            this.raw(I.DDS2, 'functionalLibraryData', { gear: n ? 19 + n : 0 });
        }
    }
    /** the kit's signals.js, answered by this car */
    signals() {
        const car = this;
        return {
            watch: async (i, inst, h) => {
                const res = { iface: i, available: false, error: null, fails: {}, can: (f) => !car.missing.includes(i) && !(car.o.noGetter || []).includes(i + '.' + f), shutdown: () => Promise.resolve() };
                if (car.missing.includes(i)) { res.error = 'no SOME/IP config for ' + i; res.poll = () => {}; return res; }
                const timers = {};
                res.poll = (map) => Object.keys(h).forEach((f) => {
                    const ms = (map && map[f]) || 0;
                    if (timers[f] && timers[f].ms === ms) return;
                    if (timers[f]) clearInterval(timers[f].t);
                    delete timers[f];
                    if (!ms || !res.can(f)) return;
                    const ask = () => { if (f === 'statusInjectionVolume') car._count(); if (car.off || car._mute(i, f) || !car.v[i] || !car.v[i][f]) return; car.asks[i + '.' + f] = (car.asks[i + '.' + f] || 0) + 1; h[f](car.o.part && i === I.DDS ? { rpm: 1 } : car.v[i][f], true); };
                    timers[f] = { ms, t: setInterval(ask, ms) };
                    setTimeout(ask, 1);
                });
                res.available = !!car.v[i];
                (car.subs[i] = car.subs[i] || []).push({ h, res });
                setTimeout(() => Object.keys(h).forEach((f) => { if (!car.off && !car._mute(i, f) && car.v[i] && car.v[i][f]) h[f](car.v[i][f], false); }), 1);
                return res;
            },
            proxy: async (i) => { if (car.missing.includes(i)) throw new Error('no ' + i); return { i }; },
            on: async (p, name, fn) => { car.listeners = (car.listeners || []).concat(fn); car.reply = (m) => car.listeners.forEach((f) => f(m)); },      // (every listener gets every frame, as in the car)
            onAvailable: async (p, fn) => fn(true),
            call: async (p, method, q) => car._request(q),
            set: () => { throw new Error('M Power wrote to the car'); },
            hasNative: () => true, loadConfig: () => ({}),
        };
    }
    _request(q) {
        const e = this.ecu, data = Array.prototype.slice.call(q.udsData || []), pid = data[0], n = this.requests.length;
        this.requests.push({ t: Date.now(), target: q.targetAddress, sid: q.serviceID, data });
        this.open++; this.most = Math.max(this.most, this.open);
        const done = (uds) => { this.open--; if (uds && this.reply) this.reply({ udsResponse: [0x00, 0x00, 0x00, 0, 0, 0, q.targetAddress, 0, 0].concat(uds), errorCode: 'NO_ERROR' }); };
        const word = (kpa) => { const x = Math.max(0, Math.min(65535, Math.round(kpa * 32))); return [x >> 8, x & 255]; };
        // fault memory (19 02 0C): car.ecu.units = { 0x12: [['120308', 0x09]], ... } the control units there and what each has stored
        if (q.serviceID === 0x19) {
            const units = e.units || {}, one = (a) => this.reply && this.reply({ udsResponse: [0, 0, 0, 0, 0, 0, a, 0, 0].concat(units[a] === 'refuse' ? [0x7F, 0x19, 0x31] : [0x59, 0x02, 0xFF].concat(...units[a].map((d) => [0, 2, 4].map((k) => parseInt(d[0].substr(k, 2), 16)).concat(d[1])))), errorCode: 'NO_ERROR' });
            const who = q.targetAddress === 0xDF ? Object.keys(units).map(Number).filter((a) => (e.shy || []).indexOf(a) < 0) : units[q.targetAddress] ? [q.targetAddress] : [];
            who.forEach((a, i) => setTimeout(() => one(a), 30 + i * (e.gap || 10)));
            setTimeout(() => { this.open--; }, 30 + who.length * (e.gap || 10));
            return Promise.resolve({ result: 'NO_ERROR' });
        }
        let uds = null, mode = e.mode;
        if (mode === 'errors') mode = n % 3 === 1 ? 'refuse' : n % 3 === 2 ? 'none' : 'ok';
        if (mode === 'skip') mode = n % 2 ? 'none' : 'ok';
        const did = q.serviceID === 0x22 ? data[0] * 256 + data[1] : 0;
        if (q.targetAddress === 0x18 && did) uds = mode === 'none' ? null : mode === 'ok' && e.egs && e.egs[did] ? [0x62].concat(data, e.egs[did]) : [0x7F, 0x22, 0x31];
        else if (did && data.length > 2) {
            // several identifiers: as many as it takes (car.ecu.many, 0: it never answers these), each with its own data
            const ids = data.filter((b, k) => k % 2 === 0).map((b, k) => b * 256 + data[2 * k + 1]), most = e.many === undefined ? 8 : e.many;
            uds = mode === 'none' || most === 0 ? null : mode === 'ok' && ids.length <= most && ids.every((x) => e.dids && e.dids[x]) ? [0x62].concat(...ids.map((x) => [x >> 8, x & 255].concat(e.dids[x]))) : [0x7F, 0x22, 0x13];
        } else if (did) uds = mode === 'none' ? null : mode === 'ok' && e.dids && e.dids[did] ? [0x62].concat(data, e.dids[did]) : [0x7F, 0x22, 0x31];
        else if (q.serviceID === 0x09) uds = mode === 'none' ? null : mode === 'ok' && e.info && e.info[pid] ? [0x49, pid].concat(e.info[pid]) : [0x7F, 0x09, 0x12];
        else if (mode === 'ok' && pid === 0x5E && e.flow !== undefined) uds = [0x41, pid, Math.round(e.flow * 20) >> 8, Math.round(e.flow * 20) & 255];
        else if (mode === 'refuse' || (mode === 'ok' && e.pids.indexOf(pid) < 0 && !(e.more && e.more[pid]))) uds = [0x7F, 0x01, 0x12];
        else if (mode === 'ok' && e.more && e.more[pid]) uds = [0x41, pid].concat(e.more[pid]);
        else if (mode === 'ok') {
            if (pid === 0x70) uds = [0x41, pid, e.aim === null ? 0x02 : 0x03].concat(word(e.aim === undefined ? e.kpa + 40 : e.aim === null ? 0 : e.aim), word(e.kpa), [0, 0, 0, 0, 0]);
            else if (pid === 0x87) uds = [0x41, pid, 0x01].concat(word(e.kpa), [0, 0]);
            else if (pid === 0x0B) uds = [0x41, pid, Math.min(255, Math.round(e.kpa))];
            else if (pid === 0x33) uds = [0x41, pid, Math.round(e.air)];
            else if (pid === 0x04) uds = [0x41, pid, e.load === undefined ? 77 : Math.round(e.load * 2.55)];
            else if (pid === 0x0F) uds = [0x41, pid, 71];
            else if (pid === 0x42) uds = [0x41, pid, 0x37, 0x14];
        }
        const ms = typeof e.delay === 'function' ? e.delay() : e.delay;
        if (uds) setTimeout(() => done(uds), ms); else setTimeout(() => done(null), 900);
        return Promise.resolve({ result: 'NO_ERROR' });
    }
}
FakeCar.I = I;

/** What a warm engine computer answers to the identifiers of engine.js: car.ecu = { dids: Object.assign({}, ENGINE) } */
const word = (v) => { const x = Math.round(v) & 65535; return [x >> 8, x & 255]; }, C = (c) => word((c + 273.14) * 10), B = (c) => [Math.round((c + 48) / 0.75)];
const ENGINE = {
    0x4807: word(5400), 0x5814: word(8192 * 0.42), 0x4600: word(128 * 55), 0x5891: word(840), 0x583D: word(4120), 0x4300: C(94), 0x5890: B(75), 0x4402: word(191), 0x4425: word(1040),
    0x580F: B(31.5), 0x59D4: word((38 + 273.15) / 0.0234375), 0x5817: C(22), 0x4AD5: B(33), 0x5821: B(51), 0x5896: C(540), 0x579B: C(505),
    0x4201: word(1013.25 / 0.0390625), 0x4436: word(5150), 0x5811: [66], 0x411A: word(71 * 512).concat(word(66 * 512), [0, 5, 70, 0], [0], word(0)), 0x4404: word(512), 0x4AAA: word(8192 * 0.38 * 0.01 / 0.01),
    0x583B: [41], 0x5949: [42], 0x594A: [40], 0x58EF: word(20 / 0.0005), 0x5837: word(20.1 / 0.0005), 0x58F3: word(5000), 0x5656: word(9), 0x5776: [36],
    0x4AB0: word(2000 / 0.0390625), 0x4A2D: word(1950 / 0.078125), 0x5511: word(6200), 0x5813: [160], 0x5927: [64], 0x4AAB: word(30000), 0x59FA: [16], 0x554C: [254], 0x554A: word(-5), 0x4A36: [0],
    0x4A49: word(121), 0x4A4A: word(118), 0x4A4C: word(124), 0x4A4D: word(119), 0x4A4E: word(122), 0x4A4F: word(-15), 0x4B23: word(0), 0x4B24: word(0), 0x4B25: word(3), 0x4B30: word(0), 0x4B31: word(0), 0x4B32: word(0),
    0x4A30: word(10), 0x4A31: word(-14), 0x4A32: word(20), 0x4A33: word(6), 0x4A34: word(-9), 0x4A35: word(3), 0x452E: word(1183), 0x452B: word(1180), 0x452C: word(1062), 0x452A: word(1060), 0x4602: word(6120), 0x4603: word(6150),
    0x5889: word(0.92 * 4096), 0x5816: word(0.91 * 4096), 0x5853: word(14120), 0x5852: word(10200), 0x5854: B(27), 0x56F0: [88], 0x59AA: [96], 0x4604: word(400), 0x4163: [0, 0, 0, 0].concat(word(344), [0, 0, 97, 27]), 0x5444: word(140),
};
module.exports = { FakeCar, I, ENGINE };
