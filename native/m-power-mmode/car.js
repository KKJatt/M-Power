'use strict';
/**
 * car.js - the two services of the car this tool uses, and nothing else:
 * MDrive 0xB51F (the M Mode button: command id 4, ROAD or SPORT) and VehicleCondition 0x1531 (read only).
 * How to reach them on iDrive 8 was learned from Boostedda13/PP-ID8-APPS (M Mode) and IterioDev/car-apps.
 */
const { pressArguments, reader } = require('./wire');

const DRIVE = 'de.bmw.infotainment.misc.MDrive', CONDITION = 'de.bmw.infrastructure.VehicleCondition';
const SERVICES = {
    [DRIVE]: { id: 0xb51f, events: { statusMDriveThree: 0x8005, controlDisplayMSystems: 0x8007, statusMConfigurationMDrive: 0x8018, statusMDriveTwo: 0x8001 } },
    [CONDITION]: { id: 0x1531, events: { vehicleConditionNoCrc: 0x8002 } },
};
const BUTTON_ID = 4, PRESS_MS = 500, CALL_MS = 450, BASELINE_MS = 2000, ASK_AGAIN_MS = 5000;
const MODES = { 1: 'road', 2: 'sport', 3: 'track' };
const STATES = [1, 2, 3, 5, 7, 8, 10, 12];

const idOf = (x) => Number(x && typeof x === 'object' ? (x.id === undefined ? x.methodId : x.id) : x);
const safeName = (n) => /^[a-zA-Z][a-zA-Z0-9_]*$/.test(n) && ['constructor', 'prototype'].indexOf(n.toLowerCase()) < 0;
const fresh = (fn) => new Promise((resolve, reject) => setImmediate(() => { try { Promise.resolve(fn()).then(resolve, reject); } catch (e) { reject(e); } }));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** What to ask the generator for, from the car's own list: { instance, rule, command } or { reason }. */
function plan(database, name) {
    const want = SERVICES[name], entry = database.interfaces && database.interfaces[name];
    if (!entry) return { reason: 'the car\'s list has no ' + name.split('.').pop() };
    if (Number(entry.serviceId) !== want.id || !entry.version || Number(entry.version.major) !== 1) return { reason: 'another version of ' + name.split('.').pop() };
    const ids = (database.instanceIDs || {})[name] || {};
    const instance = Object.keys(ids).filter((k) => idOf(ids[k]) === 1)[0];
    if (!instance) return { reason: 'no instance 1 of ' + name.split('.').pop() };
    const attributes = {}, methods = [];
    Object.keys(want.events).forEach((f) => {
        const x = (entry.fields || {})[f];
        if (x && idOf(x.notifier || x.event) === want.events[f]) attributes[f] = idOf(x.getter) > 0 ? 'rs' : 's';
    });
    let command = null, commandReason = null;
    if (name === DRIVE) {
        const found = [];
        Object.keys(entry.fields || {}).forEach((f) => { if (safeName(f) && entry.fields[f] && idOf(entry.fields[f].setter) === BUTTON_ID) found.push({ name: f, setter: true }); });
        Object.keys(entry.methods || {}).forEach((m) => { if (safeName(m) && idOf(entry.methods[m]) === BUTTON_ID) found.push({ name: m, setter: false }); });
        if (found.length !== 1) commandReason = found.length ? 'more than one command with id 4' : 'no command with id 4';
        else {
            command = found[0];
            if (command.setter) attributes[command.name] = (attributes[command.name] || '') + 'w';
            else methods.push(command.name);
        }
    }
    return { instance, rule: { instances: [instance], attributes, methods }, command, commandReason };
}

/**
 * o: database, generate(database, rules) -> configs, native (someip.node), now(), condition(n), mode(m),
 * setup(source, value, baseline), lost(), release: { due(), set(bool) }, log
 */
function createCar(o) {
    const raws = {}, readers = {};
    let drive = null, condition = null, command = null, stopped = false, pressing = false, modeFrom = null, since = 0, askAt = 0;
    let commandName = null, layout = null, reason = 'reading the car\'s list', haveMode = false, haveState = false;

    const known = () => !!(drive && drive.online && condition && condition.online);
    function blocked() {
        if (!command) return reason || layout || 'no command';
        if (!drive || !drive.online) return 'the car\'s M Drive service is not answering';
        if (!condition || !condition.online) return 'the car\'s state is not answering';
        return null;
    }

    function receive(name, value, baseline) {
        const r = readers[name];
        if (stopped || !r) return;
        raws[name] = r.hex(value);
        if (name === 'vehicleConditionNoCrc') {
            const n = r.at(value, 5);
            haveState = STATES.indexOf(n) >= 0;
            o.condition(haveState ? n : undefined);
            return;
        }
        const early = baseline || o.now() - since < BASELINE_MS;
        let mode;
        if (name === 'statusMDriveThree') {
            mode = MODES[r.at(value, 1)];
            if (mode) modeFrom = name;
        } else if (name === 'controlDisplayMSystems') {
            const code = r.at(value, 5), m = r.at(value, 1);
            if (code !== null) o.setup('panel', code, early);
            if (modeFrom !== 'statusMDriveThree' && m >= 1 && m <= 6) mode = MODES[Math.ceil(m / 2)];
        } else if (name === 'statusMConfigurationMDrive') {
            const s = r.at(value, 0);
            if (s !== null) o.setup('state', s, early);
        } else if (name === 'statusMDriveTwo') {
            o.setup('pulse', [r.at(value, 0), r.at(value, 1)], early);
        }
        if (mode) { haveMode = true; o.mode(mode); }
    }

    function ask(end, field) {
        if (!end.getters[field] || !end.online) return;
        const before = raws[field];
        // (an answer that a newer notification has overtaken is dropped)
        fresh(() => end.proxy.getValue(field, CALL_MS)).then((v) => { if (raws[field] === before) receive(field, v, true); }, () => {});
    }

    async function attach(name) {
        const p = plan(o.database, name);
        if (p.reason) throw new Error(p.reason);
        const config = (await o.generate(o.database, { [name]: p.rule }))[name];
        if (!config || Number(config.serviceId) !== SERVICES[name].id) throw new Error('no configuration for ' + name);
        const end = { proxy: await fresh(() => o.native.buildProxy(config, p.instance)), online: false, getters: {}, fields: [] };
        await fresh(() => end.proxy.init());
        Object.keys(SERVICES[name].events).forEach((f) => {
            const info = (config.fields || {})[f];
            if (!info || !p.rule.attributes[f]) return;
            try { readers[f] = reader(info.schema); } catch (e) { o.log(f + ': ' + e.message); return; }
            // VehicleCondition: byte 5 must be the field it is said to be
            if (f === 'vehicleConditionNoCrc' && readers[f].name(5) !== 'statusConditionVehicle') { delete readers[f]; return; }
            end.getters[f] = p.rule.attributes[f].indexOf('r') >= 0;
            end.fields.push(f);
        });
        if (name === DRIVE) {
            commandName = p.command && p.command.name;
            reason = p.commandReason;
            if (p.command) {
                const item = ((p.command.setter ? config.fields : config.methods) || {})[p.command.name];
                try {
                    if (!item || (p.command.setter && idOf(item.setter) !== BUTTON_ID)) throw new Error('the command is not in the configuration');
                    const args = pressArguments(item.schema);
                    const fn = p.command.setter ? 'setValue' : 'callMethod';
                    if (typeof end.proxy[fn] !== 'function') throw new Error('the car cannot be asked (' + fn + ')');
                    command = { args, call: (a) => end.proxy[fn](p.command.name, a, CALL_MS) };
                    layout = 'OK';
                } catch (e) { layout = e.message; reason = null; }
            }
            // without the mode there is nothing to go by
            if (!end.fields.some((f) => f === 'statusMDriveThree' || f === 'controlDisplayMSystems')) { command = null; reason = 'the car does not tell its M Mode'; }
        } else if (!end.fields.length) throw new Error('the car\'s state has another layout');
        const online = (yes) => {
            if (typeof yes !== 'boolean' || yes === end.online || stopped) return;
            end.online = yes;
            if (yes) { since = o.now(); end.fields.forEach((f) => ask(end, f)); } else { modeFrom = null; haveMode = haveState = false; o.lost(); }
        };
        if (name === DRIVE) drive = end; else condition = end;
        await fresh(() => end.proxy.subscribeToAvailability(online));
        since = o.now();
        for (const f of end.fields) {
            try { await fresh(() => end.proxy.subscribe({ name: f, onReceive: (v) => receive(f, v, false) })); }
            catch (e) { o.log('subscribe ' + f + ': ' + e.message); }
        }
        if (typeof end.proxy.isAvailable === 'function') online(await fresh(() => end.proxy.isAvailable()).catch(() => undefined));
    }

    /** Let the button go. Tried three times; what is still pressed stays noted and is tried again. */
    async function release() {
        for (let i = 0; i < 3; i++) {
            try { await fresh(() => command.call(command.args.release)); o.release.set(false); return; }
            catch (e) { o.log('release: ' + e.message); await sleep(200); }
        }
    }

    async function push(mode) {
        const why = blocked();
        if (why) throw new Error(why);
        if (mode !== 'road' && mode !== 'sport') throw new Error('only ROAD and SPORT');
        if (pressing || o.release.due()) throw new Error('busy');
        pressing = true;
        try {
            o.release.set(true);                  // noted first: a restart in the middle still lets go
            const at = o.now();
            let failed = null;
            try { await fresh(() => command.call(command.args[mode])); } catch (e) { failed = e; }
            await sleep(Math.max(0, PRESS_MS - (o.now() - at)));
            await release();                      // always, also when the press timed out
            if (failed) throw new Error('the press was not answered: ' + failed.message);
        } finally { pressing = false; }
    }

    return {
        async start() {
            for (const name of [CONDITION, DRIVE]) {
                try { await attach(name); } catch (e) { reason = e.message; o.log(name + ': ' + e.message); }
            }
        },
        press: push,
        blocked,
        /** what could not be read yet is asked for again; a button left pressed is let go */
        tick() {
            if (stopped) return;
            if (o.release.due() && command && known() && !pressing) { pressing = true; release().then(() => { pressing = false; }); }
            if (o.now() < askAt) return;
            askAt = o.now() + ASK_AGAIN_MS;
            if (condition && !haveState) condition.fields.forEach((f) => ask(condition, f));
            if (drive && !haveMode) drive.fields.forEach((f) => ask(drive, f));
        },
        busy: () => pressing,
        stop() { stopped = true; },
        /** the bytes last read from each mode and M1 / M2 signal, as BMW's layout orders them */
        raw: () => Object.keys(raws).filter((f) => f !== 'vehicleConditionNoCrc').sort()
            .map((f) => SERVICES[DRIVE].events[f].toString(16) + ': ' + raws[f]).join('  |  '),
        view: () => ({ answering: known(), command: commandName, layout: layout || reason || '--', found: !!command }),
    };
}

module.exports = { createCar, plan, DRIVE, CONDITION };
