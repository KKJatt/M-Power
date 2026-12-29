'use strict';
/** fakemdrive.js - a head unit's MDrive and VehicleCondition services for the Stay in M Sport tests. */
const DRIVE = 'de.bmw.infotainment.misc.MDrive', CONDITION = 'de.bmw.infrastructure.VehicleCondition';

const zero = (n) => ({ n, t: 'UInt8' });
const pressSchema = () => ({ t: 'Struct', e: [{ n: 'target', t: 'Enum', w: 1, e: { TASTE: 3 } }]
    .concat(Array.from({ length: 12 }, (_, i) => zero('reserve' + i)), { n: 'mode', t: 'Enum', w: 1, e: { KEINE: 0, ROAD: 1, SPORT: 2, TRACK: 3 } }) });
const bytes = (names) => ({ t: 'Struct', e: names.map(zero) });

class FakeHeadUnit {
    constructor(o) {
        this.o = o || {};
        this.presses = []; this.times = []; this.used = []; this.subs = {}; this.available = {}; this.refused = 0; this.errors = this.o.errorRelease || 0;
        this.values = { statusMDriveThree: { head: 0, mode: 1 }, statusMConfigurationMDrive: { setup: 0 },
            vehicleConditionNoCrc: { a: 0, b: 0, c: 0, d: 0, e: 0, statusConditionVehicle: 10 } };
        this.generate = async (database, rules) => {
            const out = {};
            Object.keys(rules).forEach((name) => {
                const e = database.interfaces[name], fields = {};
                Object.keys(e.fields).forEach((f) => { fields[f] = Object.assign({}, e.fields[f], { schema: this.schema(f) }); });
                const methods = {};
                Object.keys(e.methods || {}).forEach((m) => { methods[m] = { id: this.o.methodId || e.methods[m].id, schema: this.schema(m) }; });
                out[name] = { name, serviceId: e.serviceId, version: e.version, fields, methods };
            });
            return out;
        };
    }
    schema(f) {
        if (f === 'mDriveThree') { const s = pressSchema(); if (this.o.short) s.e.pop(); return s; }
        if (f === 'vehicleConditionNoCrc') return bytes(['a', 'b', 'c', 'd', 'e', 'statusConditionVehicle']);
        if (f === 'statusMDriveThree') return bytes(['head', 'mode']);
        return bytes(['setup']);
    }
    database() {
        const field = (event, getter) => ({ notifier: { id: event }, getter: { id: getter } });
        return {
            interfaces: {
                [DRIVE]: { serviceId: 0xb51f, version: { major: 1 }, methods: {}, fields: {
                    mDriveThree: { setter: { id: 4 } }, statusMDriveThree: field(0x8005, 5), statusMConfigurationMDrive: field(0x8018, 6),
                    // other settings of this service, which nothing may touch
                    dscSetting: { setter: { id: 7 } } } },
                [CONDITION]: { serviceId: 0x1531, version: { major: 1 }, fields: { vehicleConditionNoCrc: field(0x8002, 2) } },
            },
            instanceIDs: { [DRIVE]: { 1: 1 }, [CONDITION]: { 1: 1 } },
        };
    }
    notify(f, v) { this.values[f] = v; if (this.subs[f]) this.subs[f](v); }
    native() {
        const hu = this;
        const write = (name, value) => {
            const mode = { KEINE: 0, ROAD: 1, SPORT: 2 }[value.mode];
            hu.used.push(name); hu.presses.push(mode); hu.times.push(Date.now());
            if (hu.o.hang && mode) return new Promise(() => {});
            if (hu.o.hangRelease && !mode) return new Promise(() => {});
            if (hu.o.late && mode) return new Promise((r) => setTimeout(r, hu.o.late));
            if (hu.o.timeout && mode) return new Promise((r, reject) => setTimeout(() => reject(new Error('timeout')), 450));
            if (!mode && hu.errors > 0) { hu.errors--; return Promise.resolve({ errorCode: 'E_TIMEOUT' }); }
            if (mode && !hu.o.deaf) setTimeout(() => hu.notify('statusMDriveThree', { head: 0, mode }), 30);
            return Promise.resolve();
        };
        return { buildProxy: async (config) => ({
            init: async () => { if (hu.refused < (hu.o.refuseInit || 0)) { hu.refused++; throw new Error('not ready'); } }, shutdown: async () => {},
            subscribeToAvailability: (fn) => { hu.available[config.name] = fn; if (!(hu.o.noState && config.name === CONDITION)) setTimeout(() => fn(true), 5); },
            subscribe: async ({ name, onReceive }) => {
                hu.subs[name] = onReceive;
                // a field sends what it holds when it is subscribed
                if (name === 'vehicleConditionNoCrc') setTimeout(() => onReceive(hu.values[name]), 10);
            },
            getValue: async (name) => { if (hu.o.noStateGetter && name === 'vehicleConditionNoCrc') throw new Error('no getter'); return hu.values[name]; },
            setValue: write,
            callMethod: write,
        }) };
    }
}
module.exports = { FakeHeadUnit, pressSchema };
