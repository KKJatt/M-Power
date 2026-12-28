'use strict';
/**
 * car.js - the two services of the car this tool uses, and nothing else:
 * MDrive 0xB51F (the M Mode button: command id 4, ROAD or SPORT) and VehicleCondition 0x1531 (read only).
 * How to reach them on iDrive 8 was learned from Boostedda13/PP-ID8-APPS (M Mode) and IterioDev/car-apps.
 */
const { pressArguments, reader, leaves, numberAt } = require('./wire');

const DRIVE = 'de.bmw.infotainment.misc.MDrive', CONDITION = 'de.bmw.infrastructure.VehicleCondition';
const SERVICES = {
    [DRIVE]: { id: 0xb51f, events: { statusMDriveThree: 0x8005, controlDisplayMSystems: 0x8007, statusMConfigurationMDrive: 0x8018, statusMDriveTwo: 0x8001 } },
    [CONDITION]: { id: 0x1531, events: { vehicleConditionNoCrc: 0x8002 } },
};
const BUTTON_ID = 4, PRESS_MS = 500, CALL_MS = 450, HUNG_MS = 1500, BASELINE_MS = 2000, ASK_AGAIN_MS = 5000;
const MODES = { 1: 'road', 2: 'sport', 3: 'track' };
const STATES = [1, 2, 3, 5, 7, 8, 10, 12];
const SETUP_MS = 8000, RETRY_MS = 10000, RETRY_MAX_MS = 60000, RELEASE_MAX_MS = 4000;
const OK_CODES = ['', '0', 'ok', 'eok', 'noerror', 'success', 'errorcodeok', 'errorcodenone', 'true'];

const idOf = (x) => Number(x && typeof x === 'object' ? (x.id === undefined ? x.methodId : x.id) : x);
const safeName = (n) => /^[a-zA-Z][a-zA-Z0-9_]*$/.test(n) && ['constructor', 'prototype'].indexOf(n.toLowerCase()) < 0;
const fresh = (fn) => new Promise((resolve, reject) => setImmediate(() => { try { Promise.resolve(fn()).then(resolve, reject); } catch (e) { reject(e); } }));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** A call that never answers is given up after ms, with error.stuck set. */
const within = (p, ms) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Object.assign(new Error('no answer'), { stuck: true })), ms);
    p.then((v) => { clearTimeout(timer); resolve(v); }, (e) => { clearTimeout(timer); reject(e); });
});
/** An answer that carries an error code instead of rejecting. */
function refused(result) {
    let code = result;
    if (result && typeof result === 'object') code = ['errorCode', 'returnCode', 'result', 'error'].map((k) => result[k]).filter((v) => v !== undefined)[0];
    if (code === undefined || code === null || typeof code === 'object') return null;
    return OK_CODES.indexOf(String(code).toLowerCase().replace(/[^a-z0-9]/g, '')) < 0 ? String(code) : null;
}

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
    const raws = {}, readers = {}, ends = {};
    let command = null, stopped = false, pressing = false, stuck = false, modeFrom = null, since = 0, askAt = 0, retryAt = 0, setting = false, retryWait = RETRY_MS;
    let releaseAt = 0, releaseWait = 1000, lane = Promise.resolve();
    let commandName = null, layout = null, reason = 'reading the car\'s list', haveMode = false, haveState = false;

    /** One native call at a time, each from a fresh tick and none waited for longer than ms. */
    function native(fn, ms) {
        const run = lane.then(() => within(fresh(fn), ms));
        lane = run.catch(() => {});
        return run;
    }
    const online = (name) => !!(ends[name] && ends[name].online);
    const followsMode = () => !!(ends[DRIVE] && (ends[DRIVE].subscribed.statusMDriveThree || ends[DRIVE].subscribed.controlDisplayMSystems));
    function blocked() {
        if (stuck) return 'the car stopped answering';
        if (!command) return reason || layout || 'no command';
        if (!online(DRIVE)) return 'the car\'s M Drive service is not answering';
        if (!followsMode()) return 'the car\'s M Mode is not being followed';
        if (!online(CONDITION)) return 'the car\'s state is not answering';
        return null;
    }

    function receive(name, value, baseline) {
        const r = readers[name];
        if (stopped || !r) return;
        raws[name] = r.hex(value);
        if (name === 'vehicleConditionNoCrc') {
            const n = r.at(value, 5), q = r.qualifier ? r.qualifier(value) : null;
            haveState = STATES.indexOf(n) >= 0 && (q === null || r.valid.indexOf(q) >= 0);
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
        native(() => end.proxy.getValue(field, CALL_MS), SETUP_MS).then((v) => { if (raws[field] === before) receive(field, v, true); }, () => {});
    }

    /** The vehicle state's "is this value good" field, when the car's layout has one. */
    function qualified(r, schema) {
        const leaf = leaves(schema, true).filter((l) => l.path[l.path.length - 1] === 'qualifierStatusConditionVehicle')[0];
        if (!leaf) return;
        r.qualifier = (v) => numberAt(leaf, v);
        const names = leaf.field.e || {};
        r.valid = ['SIGNALWERT_GUELTIG', 'VALID'].filter((k) => k in names).map((k) => names[k]);
        if (!r.valid.length) r.qualifier = null;
    }

    async function follow(end) {
        for (const f of end.fields) {
            if (end.subscribed[f]) continue;
            try {
                await native(() => end.proxy.subscribe({ name: f, onReceive: (v) => receive(f, v, false) }), SETUP_MS);
                end.subscribed[f] = true;
                ask(end, f);
            } catch (e) { o.log('subscribe ' + f + ': ' + e.message); }
        }
    }

    async function attach(name) {
        const p = plan(o.database, name);
        if (p.reason) throw new Error(p.reason);
        const config = (await o.generate(o.database, { [name]: p.rule }))[name];
        if (!config || Number(config.serviceId) !== SERVICES[name].id || (config.version && Number(config.version.major) !== 1)) throw new Error('no configuration for ' + name);
        const end = { proxy: await native(() => o.native.buildProxy(config, p.instance), SETUP_MS), online: false, getters: {}, fields: [], subscribed: {} };
        const drop = () => { if (typeof end.proxy.shutdown === 'function') native(() => end.proxy.shutdown(), SETUP_MS).catch(() => {}); };
        try { await native(() => end.proxy.init(), SETUP_MS); } catch (e) { drop(); throw e; }
        Object.keys(SERVICES[name].events).forEach((f) => {
            const info = (config.fields || {})[f];
            if (!info || !p.rule.attributes[f]) return;
            try { readers[f] = reader(info.schema); } catch (e) { o.log(f + ': ' + e.message); return; }
            // VehicleCondition: byte 5 must be the field it is said to be
            if (f === 'vehicleConditionNoCrc') {
                if (readers[f].name(5) !== 'statusConditionVehicle') { delete readers[f]; return; }
                qualified(readers[f], info.schema);
            }
            end.getters[f] = p.rule.attributes[f].indexOf('r') >= 0;
            end.fields.push(f);
        });
        if (name === DRIVE) {
            commandName = p.command && p.command.name;
            reason = p.commandReason;
            if (p.command) {
                const item = ((p.command.setter ? config.fields : config.methods) || {})[p.command.name];
                try {
                    if (!item || idOf(p.command.setter ? item.setter : item) !== BUTTON_ID) throw new Error('the command in the configuration is not id 4');
                    const args = pressArguments(item.schema);
                    const fn = p.command.setter ? 'setValue' : 'callMethod';
                    if (typeof end.proxy[fn] !== 'function') throw new Error('the car cannot be asked (' + fn + ')');
                    command = { args, call: (a) => end.proxy[fn](p.command.name, a, CALL_MS) };
                    layout = 'OK';
                } catch (e) { layout = e.message; reason = null; }
            }
            // without the mode there is nothing to go by
            if (!end.fields.some((f) => f === 'statusMDriveThree' || f === 'controlDisplayMSystems')) { command = null; reason = 'the car does not tell its M Mode'; }
        } else if (!end.fields.length) { drop(); throw new Error('the car\'s state has another layout'); }
        const available = (yes) => {
            if (typeof yes !== 'boolean' || yes === end.online || stopped) return;
            end.online = yes;
            if (yes) { since = o.now(); end.fields.forEach((f) => ask(end, f)); return; }
            if (name === DRIVE) { modeFrom = null; haveMode = false; o.lost('drive'); } else { haveState = false; o.lost('condition'); }
        };
        ends[name] = end;
        try {
            await native(() => end.proxy.subscribeToAvailability(available), SETUP_MS);
            since = o.now();
            await follow(end);
            if (typeof end.proxy.isAvailable === 'function') available(await native(() => end.proxy.isAvailable(), SETUP_MS).catch(() => undefined));
        } catch (e) { delete ends[name]; drop(); throw e; }
    }

    /** What could not be set up is tried again: the car's messaging may not be ready at boot. */
    async function setUp() {
        if (setting || stopped) return;
        setting = true;
        for (const name of [CONDITION, DRIVE]) {
            try { if (!ends[name]) await attach(name); else await follow(ends[name]); }
            catch (e) { reason = e.message; o.log(name + ': ' + e.message); }
        }
        setting = false;
    }

    /** One call of the button, failing also when the car answers with an error. */
    async function button(args) {
        // (not behind the other calls: the release does not wait for a getter)
        const no = refused(await within(fresh(() => command.call(args)), HUNG_MS));
        if (no) throw new Error('refused: ' + no);
    }
    /** Let the button go. Tried three times; what is still pressed stays noted and is tried again, ever less often. */
    async function release() {
        for (let i = 0; i < 3; i++) {
            try { await button(command.args.release); o.release.set(false); releaseWait = 1000; return true; }
            catch (e) { o.log('release: ' + e.message); if (e.stuck) stuck = true; await sleep(200); }
        }
        releaseAt = o.now() + releaseWait;
        releaseWait = Math.min(RELEASE_MAX_MS, releaseWait * 2);
        return false;
    }
    /** A button left pressed needs only M Drive to be let go. */
    async function letGo() {
        if (!o.release.due() || !command || !online(DRIVE) || pressing) return;
        pressing = true;
        await release();
        pressing = false;
        // a call that hangs is only cured by a fresh process, which lets go again if this one could not
        if (stuck) o.stuck();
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
            let failed = null, answered = false;
            const call = within(fresh(() => command.call(command.args[mode])), HUNG_MS)
                .then((r) => { const no = refused(r); if (no) failed = new Error('refused: ' + no); }, (e) => { failed = e; })
                .then(() => { answered = true; });
            await sleep(Math.max(0, PRESS_MS - (o.now() - at)));
            const late = !answered;
            // not waited for past this: a press that hangs must not hold the button down
            await release();                      // always, also when the press timed out
            await call;
            if (failed && failed.stuck) stuck = true;
            // a late press may still have reached the car after the release: let go once more
            if (late || (failed && failed.stuck)) {
                o.release.set(true);              // noted again: if this one hangs, the fresh process sends it
                await release();
            }
            if (failed) throw new Error('the press was not answered: ' + failed.message);
        } finally {
            pressing = false;
            if (stuck) o.stuck();
        }
    }

    return {
        start: setUp,
        press: push,
        blocked,
        /** asks for the mode again (a new drive: what was last read may be the last drive's) */
        reread() { const end = ends[DRIVE]; if (end) end.fields.forEach((f) => { delete raws[f]; ask(end, f); }); },
        /** what could not be read yet is asked for again; a button left pressed is let go */
        tick() {
            if (stopped) return;
            if (o.now() >= releaseAt) letGo();
            if (o.now() >= retryAt) {
                retryAt = o.now() + (o.release.due() ? RETRY_MS : retryWait);
                if ((!ends[DRIVE] || !ends[CONDITION]) && !o.release.due()) retryWait = Math.min(RETRY_MAX_MS, retryWait * 2);
                setUp();
            }
            if (o.now() < askAt) return;
            askAt = o.now() + ASK_AGAIN_MS;
            const c = ends[CONDITION], d = ends[DRIVE];
            if (c && !haveState) c.fields.forEach((f) => ask(c, f));
            if (d && !haveMode) d.fields.forEach((f) => ask(d, f));
        },
        letGo,
        busy: () => pressing,
        stuck: () => stuck,
        stop() { stopped = true; },
        /** the bytes last read from each mode and M1 / M2 signal, as BMW's layout orders them */
        raw: () => Object.keys(raws).filter((f) => f !== 'vehicleConditionNoCrc').sort()
            .map((f) => SERVICES[DRIVE].events[f].toString(16) + ': ' + raws[f]).join('  |  '),
        view: () => ({ answering: online(DRIVE) && online(CONDITION), command: commandName, layout: layout || reason || '--', found: !!command }),
    };
}

module.exports = { createCar, plan, DRIVE, CONDITION };
