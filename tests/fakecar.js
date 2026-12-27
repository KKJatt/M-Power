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
 *   car.ecu = { delay: 20, mode: 'ok' | 'none' | 'refuse' | 'errors' | 'skip', pids: [0x70, 0x33] }
 */
const I = {
    V2: 'de.bmw.infotainment.vehicle.Vehicle2', CDS: 'de.bmw.infotainment.vehicle.CDS', FES: 'de.bmw.infotainment.drivingexcitement.FES',
    KOMBI: 'de.bmw.infotainment.KombiIF', INFO: 'de.bmw.infrastructure.VehicleInformation', PT: 'de.bmw.powertrain.Powertrain',
    DDS: 'de.bmw.infotainment.displaydataserver.DisplayDataServer', DDS2: 'de.bmw.infotainment.displaydata.DisplayDataServer2',
    CDS2: 'de.bmw.infotainment.vehicle.CDS2', ENV: 'de.bmw.infrastructure.EnvironmentalInformation', TPMS: 'de.bmw.infotainment.vehicle.TPMS', VEH: 'de.bmw.infotainment.vehicle.Vehicle',
    STAB: 'de.bmw.chassis.VehicleStabilizationManagement', RESET: 'de.bmw.infotainment.resetlogic.ResetLogic',
    COND: 'de.bmw.infrastructure.VehicleCondition',
};

class FakeCar {
    constructor(o) {
        this.o = Object.assign({ manual: true }, o);
        this.v = {}; this.subs = {}; this.missing = []; this.silent = []; this.off = false;
        this.asks = {}; this.requests = []; this.open = 0; this.most = 0;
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
        if (x.gear !== undefined) this._gear(String(x.gear));
        if (x.shown !== undefined) this.raw(I.DDS, 'functionalLibraryData', { speed: { kmH: Math.round(x.shown / 0.621371 * 100) / 100 } });
    }
    _gear(g) {
        const n = Number(g) || 0;
        if (this.o.manual) {
            if (!this.o.gearless) this.raw(I.DDS, 'functionalLibraryData', { currentGear: g === 'N' || g === 'R' ? 3 : 99 + n });
            this.raw(I.INFO, 'DataPowerTrain2', { statusGearSelectionDrive: g === 'R' ? 'R' : 'INITIALISIERUNG' });
            this.raw(I.PT, 'dataDisplayGearboxSecure', { dummy1: this.o.gearless ? 15 : n || 15, dummy4: g === 'R' ? 2 : 7 });
            this.raw(I.DDS2, 'functionalLibraryData', { gear: n ? 19 + n : 3 });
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
                    const ask = () => { if (car.off || car._mute(i, f) || !car.v[i] || !car.v[i][f]) return; car.asks[i + '.' + f] = (car.asks[i + '.' + f] || 0) + 1; h[f](car.v[i][f], true); };
                    timers[f] = { ms, t: setInterval(ask, ms) };
                    setTimeout(ask, 1);
                });
                res.available = !!car.v[i];
                (car.subs[i] = car.subs[i] || []).push({ h, res });
                setTimeout(() => Object.keys(h).forEach((f) => { if (!car.off && !car._mute(i, f) && car.v[i] && car.v[i][f]) h[f](car.v[i][f], false); }), 1);
                return res;
            },
            proxy: async (i) => { if (car.missing.includes(i)) throw new Error('no ' + i); return { i }; },
            on: async (p, name, fn) => { car.reply = fn; },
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
        let uds = null, mode = e.mode;
        if (mode === 'errors') mode = n % 3 === 1 ? 'refuse' : n % 3 === 2 ? 'none' : 'ok';
        if (mode === 'skip') mode = n % 2 ? 'none' : 'ok';
        const did = q.serviceID === 0x22 ? data[0] * 256 + data[1] : 0;
        if (did) uds = mode === 'none' ? null : mode === 'ok' && e.dids && e.dids[did] ? [0x62].concat(data, e.dids[did]) : [0x7F, 0x22, 0x31];
        else if (mode === 'ok' && pid === 0x5E && e.flow !== undefined) uds = [0x41, pid, Math.round(e.flow * 20) >> 8, Math.round(e.flow * 20) & 255];
        else if (mode === 'refuse' || (mode === 'ok' && e.pids.indexOf(pid) < 0)) uds = [0x7F, 0x01, 0x12];
        else if (mode === 'ok') {
            if (pid === 0x70) uds = [0x41, pid, 0x03].concat(word(e.kpa + 40), word(e.kpa), [0, 0, 0, 0, 0]);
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
module.exports = { FakeCar, I };
