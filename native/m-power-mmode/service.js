'use strict';
/**
 * service.js - the tool's working process (main.js starts it and restarts it). It joins car.js and logic.js and
 * answers M Power on a socket in /run that only M Power's user may open: status, on / off, SPORT, ROAD. Nothing else.
 */
const fs = require('fs');
const net = require('net');
const path = require('path');
const { createCar } = require('./car');
const { createLogic } = require('./logic');
const { generator } = require('./firmware');

const VERSION = '1.0.0';
const GONE_MS = 60000, TICK_MS = 250, BEAT_MS = 2000, OWNER_MS = 5000, SLEPT_S = 10, AFTER_MS = 1500;
const DEFAULTS = {
    database: '/etc/oap/someip/someip-interfaces.json',
    native: '/usr/lib/someip.node',
    data: '/var/opt/m-power-mmode',
    runtime: '/run/m-power-mmode',
    state: '/run/m-power-mmode.state.json',
    registry: '/var/opt/public/oap/oap_12201/data/apps/m_power.json',
    uptime: '/proc/uptime',
};

const monotonic = () => { const t = process.hrtime(); return t[0] * 1000 + t[1] / 1e6; };
const readJson = (file) => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } };
function writeJson(file, value) {
    try { fs.writeFileSync(file + '.tmp', JSON.stringify(value)); fs.renameSync(file + '.tmp', file); } catch (e) { console.warn('save', file, e.message); }
}

/** M Power's user, from the head unit's list of installed apps; null when it is not installed. */
function appUid(file) {
    const entry = readJson(file), uid = entry && entry.userId;
    return Number.isInteger(uid) && uid >= 12202 && uid < 65534 && (!entry.appId || entry.appId === 'm_power') ? uid : null;
}

/** One line from M Power -> the answer. Only the four requests, exactly. */
function request(line, logic, status) {
    let m;
    try { m = JSON.parse(line); } catch (e) { return null; }
    const keys = m && typeof m === 'object' ? Object.keys(m).sort().join() : '';
    if (keys === 'op' && (m.op === 'sport' || m.op === 'road')) logic.press(m.op);
    else if (keys === 'on,op' && m.op === 'set' && typeof m.on === 'boolean') logic.set(m.on);
    else if (!(keys === 'op' && m.op === 'status')) return null;
    return status();
}

async function run(options) {
    const c = Object.assign({}, DEFAULTS, options);
    try { fs.mkdirSync(c.data); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    try { fs.mkdirSync(c.runtime, 0o711); } catch (e) { if (e.code !== 'EEXIST') throw e; }
    const userFile = path.join(c.data, 'user.json'), settingsFile = path.join(c.data, 'settings.json'), changesFile = path.join(c.data, 'changes.json');
    const run0 = readJson(c.state) || {};
    const state = { drive: run0.drive || null, release: run0.release === true };
    const settings = readJson(settingsFile) || {};
    let uid = null, car = null, logic = null, closing = false;
    let saved = '', savedChanges = '';

    const putState = () => writeJson(c.state, state);
    function save(x) {
        state.drive = x.drive; putState();
        if (saved !== String(x.enabled)) { saved = String(x.enabled); writeJson(settingsFile, { enabled: x.enabled }); }
        const list = JSON.stringify(x.changes);
        if (list !== savedChanges) { savedChanges = list; writeJson(changesFile, x.changes); }
    }
    logic = createLogic({
        saved: { enabled: settings.enabled === true, drive: state.drive, changes: readJson(changesFile) || [] },
        now: monotonic, wall: Date.now, save,
        send: (mode) => car.press(mode),
        reread: () => { if (car) car.reread(); },
        blocked: () => (uid === null ? 'M Power is not installed' : car ? car.blocked() : 'starting'),
        raw: () => (car ? car.raw() : ''),
        after: (change) => setTimeout(() => { change.after = car ? car.raw() : ''; }, AFTER_MS).unref(),
    });
    const status = () => Object.assign({ version: VERSION, car: car ? Object.assign(car.view(), { raw: car.raw() }) : null }, logic.view());

    // the socket is there before the car is read, so M Power can say what is going on
    const socket = path.join(c.runtime, 'ctl.sock');
    try { fs.unlinkSync(socket); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    const clients = new Set();
    const server = net.createServer((client) => {
        if (uid === null || clients.size >= 4) { client.destroy(); return; }
        clients.add(client);
        let text = '';
        client.setEncoding('utf8');
        client.setTimeout(5000, () => client.destroy());
        client.on('error', () => client.destroy());
        client.on('close', () => clients.delete(client));
        client.on('data', (more) => {
            text += more;
            const end = text.indexOf('\n');
            if (end < 0) { if (text.length > 256) client.destroy(); return; }
            const reply = end > 256 ? null : request(text.slice(0, end), logic, status);
            text = '';
            if (reply) client.end(JSON.stringify(reply) + '\n'); else client.destroy();
        });
    });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(socket, resolve); });
    fs.chmodSync(socket, 0o600);
    let gone = null;
    function owner() {
        const next = appUid(c.registry);
        // uninstalled for a while: off, so a reinstall (the user number may be used again) starts off
        if (next !== null || uid === null && !fs.existsSync(userFile)) gone = null;
        else if (!fs.existsSync(c.registry)) {
            gone = gone === null ? monotonic() : gone;
            if (monotonic() - gone >= (c.goneMs || GONE_MS) && logic) logic.set(false);
        }
        if (next === uid) return;
        try { fs.chownSync(socket, next === null ? process.getuid() : next, process.getgid()); uid = next; }
        catch (e) { console.warn('socket owner:', e.message); return; }
        if (next === null) return;
        const known = readJson(userFile);
        if (known !== null && known !== next) { console.log('M Power was installed anew: the setting is off'); logic.set(false); }
        writeJson(userFile, next);
    }
    owner();

    const timers = [setInterval(owner, c.ownerMs || OWNER_MS)];
    const database = readJson(c.database);
    if (!database) console.warn('the car\'s list of interfaces cannot be read');
    car = createCar({
        database: database || {}, generate: c.generate || generator(), native: typeof c.native === 'string' ? require(c.native) : c.native,
        now: monotonic, log: (line) => console.log(line),
        condition: (n) => logic.condition(n), mode: (m) => logic.mode(m), setup: (a, b, d) => logic.setup(a, b, d), lost: (which) => logic.lost(which),
        stuck: () => { console.warn('a call to the car did not come back: starting afresh'); close(c.onSlept); },
        release: { due: () => state.release, set: (due) => { state.release = due; putState(); } },
    });

    // asleep = the time since boot moved on while the process's own clock stood still
    const upNow = () => Number(String(fs.readFileSync(c.uptime, 'utf8')).split(' ')[0]);
    let up = upNow(), mono = monotonic();
    timers.push(setInterval(() => {
        const u = upNow(), m = monotonic();
        const slept = (u - up) - (m - mono) / 1000 > SLEPT_S;
        up = u; mono = m;
        if (slept) { console.log('the head unit slept: starting afresh'); logic.slept(); close(c.onSlept); return; }
        car.tick();
        logic.tick();
    }, c.tickMs || TICK_MS));
    if (process.send) process.send('alive', () => {});
    if (process.send) timers.push(setInterval(() => { if (process.connected) process.send('alive', () => {}); }, BEAT_MS));

    async function close(then) {
        if (closing) return;
        closing = true;
        timers.forEach(clearInterval);
        // a press on its way is let go before the process ends
        for (let i = 0; i < 40 && car.busy(); i++) await new Promise((r) => setTimeout(r, 100));
        if (!car.stuck()) await car.letGo();      // (hung: the fresh process does it)
        car.stop();
        clients.forEach((x) => x.destroy());
        server.close();
        if (then) then();
    }
    car.start().catch((e) => console.warn(e.message));
    return { close, logic, car, status, socket };
}

if (require.main === module) {
    const exit = () => process.exit(0);
    process.env.VSOMEIP_APPLICATION_NAME = process.env.VSOMEIP_APPLICATION_NAME || 'm-power-mmode-' + process.pid;
    run({ onSlept: exit }).then((s) => {
        // (on, not once: a second signal must not kill the process while the button is still down)
        process.on('SIGTERM', () => s.close(exit));
        process.on('SIGINT', () => s.close(exit));
        process.once('disconnect', () => s.close(exit));
    }).catch((e) => { console.error(e.message); process.exit(1); });
}

module.exports = { run, request, appUid, VERSION };
